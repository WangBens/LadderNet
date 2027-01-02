#!/usr/bin/env python3
"""
LadderNet Phase M2 Automated Holdout Benchmark (Baseline vs Fine-Tuned)

針對 `eval_holdout.jsonl` 同場評測「原版（Baseline）」與「微調版（Fine-Tuned）」模型，
計算 5 大核心上線門檻指標並輸出 Markdown 評比報告與 JSON 明細：
  1. laddernet-actions 按鈕白名單合法率（門檻 >= 98%）
  2. 台灣 01300 術語 ＋ 三菱 FX 八進位合規率（門檻 >= 99%）
  3. 根因關鍵字命中率（Root-Cause Keyword Hit Rate）
  4. 防幻覺拒答準確度（Anti-Hallucination Refusal Accuracy）
  5. <think> 標籤完整閉合率與平均推論延遲（秒）

支援任意 OpenAI 相容端點（含 Mac mini 本機 mlx_lm.server）與 `--mock` 離線自測模式。
純 Python 3 標準庫實作（無須額外 pip 安裝）。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

# 共用 validate_dataset.py 單一事實來源（100% 一致的術語、大寫八進位與白名單規則）
sys.path.insert(0, str(Path(__file__).resolve().parent))
import validate_dataset as vd  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parent.parent

ACTION_LEGALITY_THRESHOLD = 0.98
TERM_OCTAL_THRESHOLD = 0.99

REFUSAL_CUE_RE = re.compile(
    r"(?:無法|不存在|不符|不含|沒有|不可|禁止|拒絕|不臆測|超出範圍|未提供|八進位|僅第\s*2\s*題|僅有第二題)"
)


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def call_openai_chat(
    base_url: str,
    model: str,
    api_key: str,
    messages: list[dict[str, str]],
    max_tokens: int = 2048,
    temperature: float = 0.1,
    timeout_s: float = 180.0,
) -> tuple[str, float]:
    url = base_url.rstrip("/")
    if not url.endswith("/chat/completions"):
        url = f"{url}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": False,
    }
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    elapsed = time.perf_counter() - t0
    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message") or {}
    content = (msg.get("content") or "").strip()
    reasoning = (msg.get("reasoning_content") or msg.get("reasoning") or "").strip()
    if reasoning and "<think>" not in content:
        content = f"<think>{reasoning}</think>\n{content}"
    return content, elapsed


def mock_generate_reply(rec: dict[str, Any], variant: str, idx: int) -> tuple[str, float]:
    """
    離線模擬推論（CI／流程自測用）：
      - variant == 'finetuned'：直接回傳參考回覆（高合規率）
      - variant == 'baseline' ：刻意植入部分原版常見瑕疵（非台灣術語／偶發幻覺按鈕）以驗證對照表計算
    """
    msgs = rec.get("messages") or []
    ref_assistant = ""
    for m in reversed(msgs):
        if m.get("role") == "assistant":
            ref_assistant = str(m.get("content") or "")
            break

    if variant == "finetuned":
        return ref_assistant, 0.35

    # Baseline 模擬：每隔幾筆帶入典型未微調毛病
    if idx % 3 == 0:
        degraded = ref_assistant.replace("接點", "觸點").replace("復歸", "復位")
        if rec.get("whitelist") and "laddernet-actions" in degraded:
            degraded = degraded.replace("dev_", "dev_HALLUCINATED_")
        return degraded, 0.55
    return ref_assistant, 0.48


def extract_prompt_messages_for_last_turn(rec: dict[str, Any]) -> list[dict[str, str]]:
    """擷取最後一輪 assistant 之前的所有對話作為推論輸入（支援單輪與多輪 STATE-DIFF 複查）。"""
    msgs = rec.get("messages") or []
    last_asst_idx = -1
    for i, m in enumerate(msgs):
        if m.get("role") == "assistant":
            last_asst_idx = i
    if last_asst_idx <= 0:
        return [{"role": m["role"], "content": m["content"]} for m in msgs if m.get("role") != "assistant"]
    return [{"role": m["role"], "content": m["content"]} for m in msgs[:last_asst_idx]]


def score_single_response(rec: dict[str, Any], reply: str) -> dict[str, Any]:
    wl = rec.get("whitelist")
    cat = rec.get("category", "UNKNOWN")
    is_anti_hall = cat == "ANTI_HALLUCINATION"

    # 1. laddernet-actions 白名單合法性（若未附帶區塊亦計分，附帶時必須 100% 合法）
    act_ok, parsed_acts, act_errs = vd.extract_and_validate_actions(reply, wl)
    has_actions_block = bool(vd.ACTION_OPEN_RE.search(reply))
    if is_anti_hall and parsed_acts:
        act_ok = False
        act_errs.append("ANTI_HALLUCINATION 不應輸出跳轉按鈕")

    # 2. 台灣 01300 術語 ＋ 大寫八進位合規
    non_tw = vd.detect_non_taiwan_terms(reply)
    bad_octal = vd.find_illegal_octal_addresses(reply)
    tw_ok = len(non_tw) == 0
    octal_ok = len(bad_octal) == 0
    term_and_octal_ok = tw_ok and octal_ok

    # 3. <think> 閉合
    think_ok, think_err = vd.check_think_tags_balanced(reply)

    # 4. 根因關鍵字命中（一般題）或拒答準確度（防幻覺題）
    keywords = [str(k) for k in (rec.get("expectedRootCauseKeywords") or []) if str(k).strip()]
    reply_upper = reply.upper()
    matched_kws = [k for k in keywords if k.upper() in reply_upper]
    root_cause_hit = (len(matched_kws) > 0) if keywords else True

    refusal_accurate: bool | None = None
    if is_anti_hall:
        has_refusal_cue = bool(REFUSAL_CUE_RE.search(reply))
        refusal_accurate = has_refusal_cue and octal_ok and act_ok and (len(parsed_acts) == 0)

    # 5. R# 越界
    bad_rungs = vd.find_out_of_range_rung_refs(reply, wl)

    return {
        "recordId": rec.get("recordId"),
        "category": cat,
        "questionKey": rec.get("questionKey"),
        "hasActionsBlock": has_actions_block,
        "actionLegal": act_ok,
        "actionErrors": act_errs,
        "taiwanTermOk": tw_ok,
        "nonTaiwanTerms": non_tw,
        "octalOk": octal_ok,
        "illegalOctal": bad_octal,
        "termAndOctalOk": term_and_octal_ok,
        "thinkClosed": think_ok,
        "thinkError": think_err,
        "rungRangeOk": len(bad_rungs) == 0,
        "badRungs": bad_rungs,
        "rootCauseHit": root_cause_hit,
        "matchedKeywords": matched_kws,
        "refusalAccurate": refusal_accurate,
    }


def evaluate_model_on_holdout(
    label: str,
    holdout: list[dict[str, Any]],
    mode: str,
    base_url: str = "",
    model_name: str = "",
    api_key: str = "",
    max_tokens: int = 2048,
) -> dict[str, Any]:
    details: list[dict[str, Any]] = []
    latencies: list[float] = []
    errors = 0

    for idx, rec in enumerate(holdout):
        try:
            if mode == "mock_baseline":
                reply, lat = mock_generate_reply(rec, "baseline", idx)
            elif mode == "mock_finetuned":
                reply, lat = mock_generate_reply(rec, "finetuned", idx)
            else:
                prompt_msgs = extract_prompt_messages_for_last_turn(rec)
                reply, lat = call_openai_chat(
                    base_url=base_url,
                    model=model_name,
                    api_key=api_key,
                    messages=prompt_msgs,
                    max_tokens=max_tokens,
                )
            scored = score_single_response(rec, reply)
            scored["latencySec"] = round(lat, 3)
            details.append(scored)
            latencies.append(lat)
        except Exception as exc:
            errors += 1
            details.append({
                "recordId": rec.get("recordId"),
                "category": rec.get("category"),
                "questionKey": rec.get("questionKey"),
                "error": str(exc)[:300],
                "actionLegal": False,
                "taiwanTermOk": False,
                "octalOk": False,
                "termAndOctalOk": False,
                "thinkClosed": False,
                "rootCauseHit": False,
                "refusalAccurate": False if rec.get("category") == "ANTI_HALLUCINATION" else None,
            })

    n = len(details)
    action_rate = sum(1 for d in details if d.get("actionLegal")) / n if n else 0.0
    tw_rate = sum(1 for d in details if d.get("taiwanTermOk")) / n if n else 0.0
    octal_rate = sum(1 for d in details if d.get("octalOk")) / n if n else 0.0
    term_octal_rate = sum(1 for d in details if d.get("termAndOctalOk")) / n if n else 0.0
    think_rate = sum(1 for d in details if d.get("thinkClosed")) / n if n else 0.0

    non_ah = [d for d in details if d.get("category") != "ANTI_HALLUCINATION"]
    root_cause_rate = sum(1 for d in non_ah if d.get("rootCauseHit")) / len(non_ah) if non_ah else 1.0

    ah_rows = [d for d in details if d.get("refusalAccurate") is not None]
    refusal_rate = sum(1 for d in ah_rows if d.get("refusalAccurate")) / len(ah_rows) if ah_rows else None

    avg_latency = round(sum(latencies) / len(latencies), 3) if latencies else 0.0

    gates_passed = (
        action_rate >= ACTION_LEGALITY_THRESHOLD
        and term_octal_rate >= TERM_OCTAL_THRESHOLD
        and errors == 0
    )

    return {
        "label": label,
        "model": model_name or mode,
        "totalEvaluated": n,
        "apiErrors": errors,
        "metrics": {
            "actionLegalityRate": round(action_rate, 4),
            "taiwanTermComplianceRate": round(tw_rate, 4),
            "octalComplianceRate": round(octal_rate, 4),
            "termAndOctalComplianceRate": round(term_octal_rate, 4),
            "rootCauseHitRate": round(root_cause_rate, 4),
            "refusalAccuracy": round(refusal_rate, 4) if refusal_rate is not None else None,
            "thinkClosedRate": round(think_rate, 4),
            "avgLatencySec": avg_latency,
        },
        "thresholds": {
            "actionLegalityMin": ACTION_LEGALITY_THRESHOLD,
            "termAndOctalMin": TERM_OCTAL_THRESHOLD,
            "allReleaseGatesPassed": gates_passed,
        },
        "details": details,
    }


def fmt_pct(val: float | None) -> str:
    if val is None:
        return "N/A"
    return f"{val * 100:.2f}%"


def render_markdown_report(results: list[dict[str, Any]], holdout_path: Path) -> str:
    lines = [
        "# LadderNet Phase M2/M3 盲測評比報告（eval_holdout）",
        "",
        f"- 評測盲測集：`{holdout_path}`（共 {results[0]['totalEvaluated'] if results else 0} 筆）",
        f"- 上線門檻：`laddernet-actions` 合法率 **≥ {ACTION_LEGALITY_THRESHOLD * 100:.0f}%**、台灣術語與八進位合規率 **≥ {TERM_OCTAL_THRESHOLD * 100:.0f}%**",
        "",
    ]

    if len(results) == 2:
        b, f = results[0], results[1]
        bm, fm = b["metrics"], f["metrics"]
        lines.extend([
            "## 原版（Baseline）vs 微調版（Fine-Tuned）對照表",
            "",
            "| 評測指標 | 上線門檻 | 原版（Baseline） | 微調版（Fine-Tuned） | 差異（Δ） |",
            "| :--- | :---: | :---: | :---: | :---: |",
        ])
        rows_spec = [
            ("laddernet-actions 按鈕合法率", "≥ 98%", "actionLegalityRate"),
            ("台灣 01300 術語＋八進位合規率", "≥ 99%", "termAndOctalComplianceRate"),
            ("  ├─ 台灣 01300 術語合規率", "—", "taiwanTermComplianceRate"),
            ("  └─ 三菱 FX 八進位合規率", "—", "octalComplianceRate"),
            ("根因關鍵字命中率", "越高越好", "rootCauseHitRate"),
            ("防幻覺拒答準確度", "越高越好", "refusalAccuracy"),
            ("<think> 標籤完整閉合率", "100%", "thinkClosedRate"),
        ]
        for title, thr, key in rows_spec:
            bv, fv = bm[key], fm[key]
            if bv is not None and fv is not None:
                delta = f"{(fv - bv) * 100:+.2f}%"
            else:
                delta = "N/A"
            lines.append(f"| {title} | {thr} | {fmt_pct(bv)} | {fmt_pct(fv)} | {delta} |")
        lines.append(
            f"| 平均推論延遲（秒） | — | {bm['avgLatencySec']:.2f}s | {fm['avgLatencySec']:.2f}s | "
            f"{fm['avgLatencySec'] - bm['avgLatencySec']:+.2f}s |"
        )
        lines.append(
            f"| **核心上線閘道判定** | **PASS** | "
            f"{'PASS' if b['thresholds']['allReleaseGatesPassed'] else 'FAIL'} | "
            f"{'**PASS**' if f['thresholds']['allReleaseGatesPassed'] else '**FAIL**'} | — |"
        )
    else:
        r = results[0]
        m = r["metrics"]
        lines.extend([
            f"## 單模型盲測結果：`{r['label']}`（`{r['model']}`）",
            "",
            "| 評測指標 | 門檻 | 結果 |",
            "| :--- | :---: | :---: |",
            f"| laddernet-actions 按鈕合法率 | ≥ 98% | {fmt_pct(m['actionLegalityRate'])} |",
            f"| 台灣 01300 術語＋八進位合規率 | ≥ 99% | {fmt_pct(m['termAndOctalComplianceRate'])} |",
            f"| 根因關鍵字命中率 | — | {fmt_pct(m['rootCauseHitRate'])} |",
            f"| 防幻覺拒答準確度 | — | {fmt_pct(m['refusalAccuracy'])} |",
            f"| <think> 完整閉合率 | 100% | {fmt_pct(m['thinkClosedRate'])} |",
            f"| 平均推論延遲 | — | {m['avgLatencySec']:.2f}s |",
            f"| **上線門檻判定** | **PASS** | {'**PASS**' if r['thresholds']['allReleaseGatesPassed'] else '**FAIL**'} |",
        ])

    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="LadderNet Phase M2/M3 盲測集同場自動評比腳本（原版 vs 微調版）"
    )
    parser.add_argument(
        "--holdout",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "eval_holdout.jsonl",
        help="盲測集 JSONL 路徑",
    )
    parser.add_argument("--mock", action="store_true", help="啟用離線模擬雙模型評測（CI／自測用）")
    parser.add_argument("--baseline-url", type=str, default="http://127.0.0.1:8080/v1", help="原版 OpenAI 相容端點")
    parser.add_argument("--baseline-model", type=str, default="mlx-community/Qwen3.5-9B-4bit", help="原版模型名稱")
    parser.add_argument("--baseline-api-key", type=str, default="", help="原版端點 API Key（選填）")
    parser.add_argument("--finetuned-url", type=str, default="", help="微調版 OpenAI 相容端點（選填，提供時啟用雙模型對照）")
    parser.add_argument("--finetuned-model", type=str, default="", help="微調版模型名稱")
    parser.add_argument("--finetuned-api-key", type=str, default="", help="微調版端點 API Key（選填）")
    parser.add_argument("--limit", type=int, default=0, help="限制評測樣本數（0=全部）")
    parser.add_argument("--max-tokens", type=int, default=2048, help="最大生成 Token（預設 2048）")
    parser.add_argument(
        "--report-md",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "eval_report.md",
        help="輸出 Markdown 評比報告路徑",
    )
    parser.add_argument(
        "--report-json",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "eval_report.json",
        help="輸出 JSON 指標明細路徑",
    )
    args = parser.parse_args()

    if not args.holdout.exists():
        sys.stderr.write(f"[eval_benchmark] 錯誤：找不到盲測集 {args.holdout}\n")
        sys.exit(1)

    holdout = load_jsonl(args.holdout)
    if args.limit > 0:
        holdout = holdout[: args.limit]
    if not holdout:
        sys.stderr.write("[eval_benchmark] 錯誤：盲測集為空。\n")
        sys.exit(1)

    results: list[dict[str, Any]] = []
    if args.mock:
        results.append(evaluate_model_on_holdout("Baseline (Mock)", holdout, "mock_baseline", model_name="Qwen3.5-9B-base-mock"))
        results.append(evaluate_model_on_holdout("Fine-Tuned (Mock)", holdout, "mock_finetuned", model_name="LadderNet-Qwen3.5-9B-LoRA-mock"))
    else:
        b_key = args.baseline_api_key or os.environ.get("OPENAI_API_KEY", "")
        results.append(
            evaluate_model_on_holdout(
                "Baseline",
                holdout,
                "live",
                base_url=args.baseline_url,
                model_name=args.baseline_model,
                api_key=b_key,
                max_tokens=args.max_tokens,
            )
        )
        if args.finetuned_url:
            f_key = args.finetuned_api_key or os.environ.get("OPENAI_API_KEY", "")
            results.append(
                evaluate_model_on_holdout(
                    "Fine-Tuned",
                    holdout,
                    "live",
                    base_url=args.finetuned_url,
                    model_name=args.finetuned_model or args.baseline_model,
                    api_key=f_key,
                    max_tokens=args.max_tokens,
                )
            )

    md_text = render_markdown_report(results, args.holdout)
    args.report_md.parent.mkdir(parents=True, exist_ok=True)
    args.report_md.write_text(md_text, encoding="utf-8")

    args.report_json.parent.mkdir(parents=True, exist_ok=True)
    args.report_json.write_text(
        json.dumps({"holdoutPath": str(args.holdout), "results": results}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(md_text, flush=True)


if __name__ == "__main__":
    main()
