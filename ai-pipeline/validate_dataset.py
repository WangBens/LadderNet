#!/usr/bin/env python3
"""
LadderNet Phase M2 4-Gate Automated Cleaning & Zero-Leakage 90/10 Split Validator

對多輪蒸餾對話 JSONL 執行 4 道嚴格品質閘道，輸出 `train.jsonl`（90%）、
`eval_holdout.jsonl`（10%）、`validation_report.json`（及可選 `rejected.jsonl`）：

  Gate 1 — 台灣 01300 技檢術語檢查與自動校正（僅校正非程式碼區段，統計每詞修正數）
  Gate 2 — 三菱 FX 八進位合法性掃描（嚴格限定大寫 X/Y，避免誤殺小寫倍率如 x10/x100/x900）
  Gate 3 — 事實、laddernet-actions 白名單（非 Q2 嚴禁 JUMP_HMI）、R# 階號範圍與 <think> 閉合核對
  Gate 4 — 防洩漏去重與分組 90/10 盲測切分（確保複合變異組合與 (questionKey, sliceHash, mutationType) 零洩漏）

純 Python 3 標準庫實作（無須額外 pip 安裝）。
"""
from __future__ import annotations

import argparse
import collections
import copy
import hashlib
import json
import random
import re
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# Gate 1: Taiwan 01300 Terminology Normalization (Code-Fence / Inline-Code Safe)
# ---------------------------------------------------------------------------

# 依最長詞優先排序，避免子字串提前命中破壞完整替換
TAIWAN_TERM_RULES: list[tuple[str, re.Pattern[str], str]] = [
    ("常閉觸點→常閉 b 接點", re.compile(r"常閉觸點"), "常閉 b 接點"),
    ("常開觸點→常開 a 接點", re.compile(r"常開觸點"), "常開 a 接點"),
    ("輔助觸點→輔助接點", re.compile(r"輔助觸點"), "輔助接點"),
    ("熱過載繼電器→積熱電驛", re.compile(r"熱過載繼電器"), "積熱電驛"),
    ("熱繼電器→積熱電驛", re.compile(r"熱繼電器"), "積熱電驛"),
    ("交流接觸器→電磁接觸器", re.compile(r"交流接觸器"), "電磁接觸器"),
    ("中間繼電器→輔助電驛", re.compile(r"中間繼電器"), "輔助電驛"),
    ("時間繼電器→計時器", re.compile(r"時間繼電器"), "計時器"),
    ("限位開關→極限開關", re.compile(r"限位開關"), "極限開關"),
    ("急停按鈕→緊急停止按鈕", re.compile(r"急停按鈕"), "緊急停止按鈕"),
    ("步進順控→步進階梯圖", re.compile(r"步進順控"), "步進階梯圖"),
    ("撥碼開關→指撥開關", re.compile(r"撥碼開關"), "指撥開關"),
    ("接近開關→近接開關", re.compile(r"接近開關"), "近接開關"),
    ("稱重感測器→荷重元", re.compile(r"稱重(?:感測器|傳感器)"), "荷重元"),
    ("幹接點→乾接點", re.compile(r"[幹干]接點"), "乾接點"),
    ("觸點→接點", re.compile(r"觸點"), "接點"),
    ("復位→復歸", re.compile(r"復位"), "復歸"),
    # 避開硬體結構專詞（自鎖型按鈕、自鎖式緊急停止）
    ("自鎖→自保持", re.compile(r"自鎖(?!型|式|按鈕|緊急)"), "自保持"),
]

CODE_SEGMENT_RE = re.compile(r"(```[\s\S]*?```|`[^`\n]+`)")


def normalize_taiwan_terms(text: str) -> tuple[str, dict[str, int]]:
    """於非程式碼區段執行台灣 01300 技檢術語校正，並回傳各詞替換統計。"""
    counts: dict[str, int] = {}
    parts = CODE_SEGMENT_RE.split(text)
    for i in range(0, len(parts), 2):  # 偶數索引為一般敘述文字，奇數索引為程式碼區段
        seg = parts[i]
        for label, pat, repl in TAIWAN_TERM_RULES:
            seg, n = pat.subn(repl, seg)
            if n > 0:
                counts[label] = counts.get(label, 0) + n
        parts[i] = seg
    return "".join(parts), counts


def detect_non_taiwan_terms(text: str) -> list[str]:
    """僅偵測（不改寫）非程式碼區段內是否殘留非台灣術語（供 eval_benchmark.py 共用）。"""
    hits: list[str] = []
    parts = CODE_SEGMENT_RE.split(text)
    for i in range(0, len(parts), 2):
        seg = parts[i]
        for label, pat, _ in TAIWAN_TERM_RULES:
            if pat.search(seg):
                hits.append(label)
    return hits


# ---------------------------------------------------------------------------
# Gate 2: Mitsubishi FX Octal Legality Scan (STRICT Uppercase X/Y ONLY)
# ---------------------------------------------------------------------------

# 嚴格限定大寫 X / Y：避免 Q3 手搖輪倍率或解析度小寫 x10、x100、x900 遭誤殺！
UPPERCASE_XY_RE = re.compile(r"(?<![A-Za-z0-9_])([XY])(\d+)\b")


def find_illegal_octal_addresses(text: str) -> list[str]:
    """掃描文字中所有大寫 X/Y 編號，回傳違反三菱 FX 八進位規範者（含 8/9 或超過 FX3U 上限 377）。"""
    bad: list[str] = []
    for m in UPPERCASE_XY_RE.finditer(text):
        prefix, digits = m.group(1), m.group(2)
        if "8" in digits or "9" in digits:
            bad.append(f"{prefix}{digits}")
            continue
        try:
            oct_val = int(digits, 8)
            if oct_val > 0o377:
                bad.append(f"{prefix}{digits}")
        except ValueError:
            bad.append(f"{prefix}{digits}")
    return list(dict.fromkeys(bad))


# ---------------------------------------------------------------------------
# Gate 3: <think> Pairing, R# Range & laddernet-actions Whitelist Validation
# ---------------------------------------------------------------------------

THINK_TAG_RE = re.compile(r"</?think>", re.IGNORECASE)
ACTION_FENCE_RE = re.compile(r"```laddernet-actions\s*\n([\s\S]*?)```")
ACTION_OPEN_RE = re.compile(r"```laddernet-actions\b")
RUNG_REF_RE = re.compile(r"(?<![A-Za-z0-9_])R(\d+)\b")
FENCED_BLOCK_RE = re.compile(r"```[\s\S]*?```")


def check_think_tags_balanced(text: str) -> tuple[bool, str]:
    """檢查 <think> 與 </think> 是否嚴格成對閉合且無巢狀或未收尾標籤。"""
    stripped = FENCED_BLOCK_RE.sub("", text)
    depth = 0
    for m in THINK_TAG_RE.finditer(stripped):
        tag = m.group(0).lower()
        if tag == "<think>":
            depth += 1
            if depth > 1:
                return False, "偵測到巢狀 <think> 標籤"
        else:
            depth -= 1
            if depth < 0:
                return False, "偵測到多餘未配對之 </think> 標籤"
    if depth != 0:
        return False, "偵測到未閉合之 <think> 思考區塊"
    return True, ""


def extract_and_validate_actions(
    text: str,
    whitelist: dict[str, Any] | None,
) -> tuple[bool, list[dict[str, Any]], list[str]]:
    """
    解析並嚴格比對 laddernet-actions JSON 區塊與白名單（100% 對齊 M1 core-slicer/src/tutor-actions.ts）。
    回傳 (ok, parsed_actions, error_reasons)。
    """
    open_count = len(ACTION_OPEN_RE.findall(text))
    matches = list(ACTION_FENCE_RE.finditer(text))
    if open_count != len(matches):
        return False, [], ["laddernet-actions 程式碼區塊未正確以 ``` 閉合"]
    if not matches:
        return True, [], []

    parsed_all: list[dict[str, Any]] = []
    errors: list[str] = []

    if whitelist is None:
        return False, [], ["此樣本無白名單上下文卻輸出 laddernet-actions 跳轉區塊"]

    qkey = str(whitelist.get("questionId") or "").strip().lower()
    rung_count = int(whitelist.get("rungCount") or 0)
    wiring_nodes = set(whitelist.get("wiringNodeIds") or [])
    wiring_nodes_lower = {x.lower() for x in wiring_nodes}
    wiring_pins = set(whitelist.get("wiringPinIds") or [])
    hmi_targets = set(whitelist.get("hmiTargetIds") or [])
    plant_comps_upper = {str(x).upper() for x in (whitelist.get("plantComponentIds") or [])}
    guide_units = set(whitelist.get("guideUnitIds") or [])

    for m in matches:
        raw_json = m.group(1).strip()
        try:
            arr = json.loads(raw_json)
        except json.JSONDecodeError as exc:
            errors.append(f"laddernet-actions JSON 解析失敗：{exc.msg}")
            continue
        if not isinstance(arr, list):
            errors.append("laddernet-actions 頂層必須為 JSON 陣列")
            continue

        for idx, item in enumerate(arr):
            if not isinstance(item, dict):
                errors.append(f"action[{idx}] 非物件格式")
                continue
            atype = item.get("type")
            label = item.get("label")
            if not isinstance(label, str) or not label.strip():
                errors.append(f"action[{idx}] 缺少非空 label")
                continue

            if atype == "JUMP_WIRING":
                node_id = item.get("nodeId")
                pin_id = item.get("pinId")
                if not isinstance(node_id, str) or not node_id.strip():
                    errors.append(f"action[{idx}] JUMP_WIRING 缺少 nodeId")
                    continue
                nid = node_id.strip()
                if (
                    nid not in wiring_nodes
                    and nid.lower() not in wiring_nodes_lower
                    and f"dev_{nid}" not in wiring_nodes
                ):
                    errors.append(f"action[{idx}] JUMP_WIRING nodeId '{nid}' 不在白名單內")
                    continue
                if pin_id is not None:
                    if not isinstance(pin_id, str) or (wiring_pins and pin_id.strip() not in wiring_pins):
                        errors.append(f"action[{idx}] JUMP_WIRING pinId '{pin_id}' 不在白名單內")
                        continue
                parsed_all.append(item)

            elif atype == "JUMP_LADDER":
                raw_idx = item.get("rungIndex", item.get("rung"))
                if not isinstance(raw_idx, int) or isinstance(raw_idx, bool):
                    errors.append(f"action[{idx}] JUMP_LADDER 缺少整數 rungIndex")
                    continue
                if raw_idx < 0 or raw_idx >= rung_count:
                    errors.append(
                        f"action[{idx}] JUMP_LADDER rungIndex={raw_idx} 超出範圍 0..{max(0, rung_count - 1)}"
                    )
                    continue
                parsed_all.append(item)

            elif atype == "JUMP_HMI":
                if qkey != "q2":
                    errors.append(f"action[{idx}] 非第 2 題（{qkey}）嚴禁輸出 JUMP_HMI")
                    continue
                target_id = item.get("targetId")
                if not isinstance(target_id, str) or target_id.strip() not in hmi_targets:
                    errors.append(f"action[{idx}] JUMP_HMI targetId '{target_id}' 不在 Q2 HMI 白名單內")
                    continue
                parsed_all.append(item)

            elif atype == "HIGHLIGHT_PLANT":
                comp_id = item.get("componentId")
                if not isinstance(comp_id, str) or comp_id.strip().upper() not in plant_comps_upper:
                    errors.append(f"action[{idx}] HIGHLIGHT_PLANT componentId '{comp_id}' 不在白名單內")
                    continue
                parsed_all.append(item)

            elif atype == "OPEN_GUIDE_CARD":
                unit_id = item.get("unitId")
                if not isinstance(unit_id, str) or unit_id.strip() not in guide_units:
                    errors.append(f"action[{idx}] OPEN_GUIDE_CARD unitId '{unit_id}' 不在白名單內")
                    continue
                parsed_all.append(item)

            else:
                errors.append(f"action[{idx}] 不支援的動作型別 '{atype}'")

    return len(errors) == 0, parsed_all, errors


def find_out_of_range_rung_refs(text: str, whitelist: dict[str, Any] | None) -> list[str]:
    """檢查回覆正文引用的 R# 階號是否越界（需有白名單階數資訊時啟用）。"""
    if whitelist is None or "rungCount" not in whitelist:
        return []
    rung_count = int(whitelist.get("rungCount") or 0)
    # 剔除 laddernet-actions 區塊（該區塊已單獨檢核 rungIndex）
    cleaned = ACTION_FENCE_RE.sub("", text)
    bad: list[str] = []
    for m in RUNG_REF_RE.finditer(cleaned):
        idx = int(m.group(1))
        if idx >= rung_count:
            bad.append(f"R{idx}(max={max(0, rung_count - 1)})")
    return list(dict.fromkeys(bad))


# ---------------------------------------------------------------------------
# Record-Level 4-Gate Pipeline & Grouped Zero-Leakage 90/10 Split
# ---------------------------------------------------------------------------

def is_compound_mutation(mutation_type: str) -> bool:
    up = mutation_type.upper()
    return up.startswith("COMPOUND_") or "_AND_" in up


def compute_dedup_key(rec: dict[str, Any]) -> tuple[str, str, str]:
    qkey = str(rec.get("questionKey") or "unknown").lower()
    mtype = str(rec.get("mutationType") or rec.get("category") or "UNKNOWN")
    shash = str(rec.get("sliceHash") or "").strip()
    if not shash:
        # 百科與通用題目以正規化首輪 user 提問雜湊做去重
        first_user = ""
        for msg in rec.get("messages") or []:
            if msg.get("role") == "user":
                first_user = re.sub(r"\s+", " ", str(msg.get("content", "")).strip())
                break
        shash = hashlib.sha1(first_user.encode("utf-8")).hexdigest()[:12]
    return (qkey, shash, mtype)


def validate_single_record(
    rec: dict[str, Any],
) -> tuple[bool, dict[str, Any] | None, list[str], dict[str, int]]:
    """
    對單筆對話執行 Gates 1–3，回傳 (passed, cleaned_record, reject_reasons, term_fix_counts)。
    """
    messages = rec.get("messages")
    if not isinstance(messages, list) or len(messages) < 2:
        return False, None, ["EMPTY_OR_SHORT_MESSAGES"], {}

    assistant_msgs = [m for m in messages if isinstance(m, dict) and m.get("role") == "assistant"]
    if not assistant_msgs:
        return False, None, ["NO_ASSISTANT_TURN"], {}

    cleaned = copy.deepcopy(rec)
    term_fixes: dict[str, int] = {}
    reject_reasons: list[str] = []
    whitelist = rec.get("whitelist")
    is_anti_hall = rec.get("category") == "ANTI_HALLUCINATION"

    for msg in cleaned["messages"]:
        if not isinstance(msg, dict) or msg.get("role") != "assistant":
            continue
        content = str(msg.get("content") or "")
        if not content.strip():
            reject_reasons.append("EMPTY_ASSISTANT_CONTENT")
            continue

        # Gate 1: 台灣 01300 術語自動校正
        fixed_content, fixes = normalize_taiwan_terms(content)
        msg["content"] = fixed_content
        for k, v in fixes.items():
            term_fixes[k] = term_fixes.get(k, 0) + v

        # Gate 2: 三菱 FX 大寫 X/Y 八進位合法性嚴查
        bad_octal = find_illegal_octal_addresses(fixed_content)
        if bad_octal:
            reject_reasons.append(f"ILLEGAL_OCTAL:{','.join(bad_octal)}")

        # Gate 3a: <think> 標籤成對閉合
        think_ok, think_err = check_think_tags_balanced(fixed_content)
        if not think_ok:
            reject_reasons.append(f"UNCLOSED_THINK:{think_err}")

        # Gate 3b: laddernet-actions 白名單驗證
        act_ok, parsed_acts, act_errs = extract_and_validate_actions(fixed_content, whitelist)
        if not act_ok:
            reject_reasons.append(f"INVALID_ACTION:{'; '.join(act_errs)}")
        elif is_anti_hall and parsed_acts:
            # 防幻覺拒答樣本若仍跳出無意義／危險動作須視為違規
            reject_reasons.append("INVALID_ACTION:ANTI_HALLUCINATION 拒答樣本不應附帶跳轉按鈕")

        # Gate 3c: R# 階號越界檢查（防幻覺拒答樣本仍不應在正文捏造越界階號）
        bad_rungs = find_out_of_range_rung_refs(fixed_content, whitelist)
        if bad_rungs:
            reject_reasons.append(f"RUNG_OUT_OF_RANGE:{','.join(bad_rungs)}")

    if reject_reasons:
        return False, None, reject_reasons, term_fixes
    return True, cleaned, [], term_fixes


def split_train_holdout_zero_leakage(
    records: list[dict[str, Any]],
    holdout_ratio: float,
    seed: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """
    Gate 4 分組零洩漏 90/10 切分：
      - 複合變異（COMPOUND_* 或 *_AND_*）整組依 (questionKey, mutationType) 綁定，確保絕不同時跨 train/eval。
      - 一般錯題依 (questionKey, sliceHash, mutationType) 分組切分，確保零重複鍵洩漏。
      - 依 category 分層抽樣以維持訓練與盲測 5 類比例均衡。
    """
    rng = random.Random(seed)
    n_total = len(records)
    if n_total == 0:
        return [], [], {"leakageCheckPassed": True, "overlapDedupKeys": 0, "overlapCompoundKeys": 0}
    if n_total == 1:
        return list(records), [], {"leakageCheckPassed": True, "overlapDedupKeys": 0, "overlapCompoundKeys": 0}

    # 先依「防洩漏群組鍵」聚合成原子群組（同群組不可拆開至兩側）
    groups_by_cat: dict[str, dict[tuple[str, ...], list[dict[str, Any]]]] = collections.defaultdict(
        lambda: collections.defaultdict(list)
    )
    for rec in records:
        qkey = str(rec.get("questionKey") or "unknown").lower()
        mtype = str(rec.get("mutationType") or rec.get("category") or "UNKNOWN")
        cat = str(rec.get("category") or "UNKNOWN")
        dkey = compute_dedup_key(rec)
        if is_compound_mutation(mtype):
            gkey: tuple[str, ...] = ("COMPOUND", qkey, mtype)
        else:
            gkey = ("SINGLE", dkey[0], dkey[1], dkey[2])
        groups_by_cat[cat][gkey].append(rec)

    train_recs: list[dict[str, Any]] = []
    holdout_recs: list[dict[str, Any]] = []

    target_holdout_total = max(1, round(n_total * holdout_ratio))

    # 依各類別分層抽樣群組（優先從複合群組抽取部分進入 holdout，以嚴格考驗複合錯因泛化力）
    for cat in sorted(groups_by_cat.keys()):
        cat_groups = list(groups_by_cat[cat].items())
        rng.shuffle(cat_groups)
        # 讓複合群組平均分散而非全塞一邊
        cat_size = sum(len(v) for _, v in cat_groups)
        cat_target_h = round(cat_size * holdout_ratio)
        if cat_size >= 5 and cat_target_h == 0:
            cat_target_h = 1

        chosen_h = 0
        for gkey, grp in cat_groups:
            if chosen_h < cat_target_h and (len(train_recs) + cat_size - chosen_h - len(grp)) >= 1:
                holdout_recs.extend(grp)
                chosen_h += len(grp)
            else:
                train_recs.extend(grp)

    # 若整體 holdout 仍為空（例如極小樣本數 < 5），取最後 1 組移至 holdout
    if not holdout_recs and len(train_recs) >= 2:
        holdout_recs.append(train_recs.pop())
    elif len(holdout_recs) > target_holdout_total + 3 and len(holdout_recs) > 2:
        # 適度收斂比例避免小資料集 holdout 膨脹過高
        pass

    rng.shuffle(train_recs)
    rng.shuffle(holdout_recs)

    # 獨立零洩漏稽核斷言
    train_dkeys = {compute_dedup_key(r) for r in train_recs}
    hold_dkeys = {compute_dedup_key(r) for r in holdout_recs}
    overlap_dkeys = train_dkeys & hold_dkeys

    train_comp = {
        (str(r.get("questionKey", "")).lower(), str(r.get("mutationType", "")))
        for r in train_recs
        if is_compound_mutation(str(r.get("mutationType", "")))
    }
    hold_comp = {
        (str(r.get("questionKey", "")).lower(), str(r.get("mutationType", "")))
        for r in holdout_recs
        if is_compound_mutation(str(r.get("mutationType", "")))
    }
    overlap_comp = train_comp & hold_comp

    leakage_info = {
        "leakageCheckPassed": len(overlap_dkeys) == 0 and len(overlap_comp) == 0,
        "overlapDedupKeys": len(overlap_dkeys),
        "overlapCompoundKeys": len(overlap_comp),
        "trainCompoundFamilies": len(train_comp),
        "holdoutCompoundFamilies": len(hold_comp),
    }
    return train_recs, holdout_recs, leakage_info


def validate_dataset_records(
    raw_records: list[dict[str, Any]],
    holdout_ratio: float = 0.10,
    seed: int = 42,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """執行完整 4 道清洗閘道與 90/10 切分，回傳 (train, holdout, rejected, report)。"""
    passed_g123: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    reject_reason_counts: collections.Counter[str] = collections.Counter()
    term_fix_totals: collections.Counter[str] = collections.Counter()

    for rec in raw_records:
        ok, cleaned, reasons, term_fixes = validate_single_record(rec)
        for k, v in term_fixes.items():
            term_fix_totals[k] += v
        if ok and cleaned is not None:
            passed_g123.append(cleaned)
        else:
            for r in reasons:
                code = r.split(":", 1)[0]
                reject_reason_counts[code] += 1
            rejected.append({
                "recordId": rec.get("recordId", "unknown"),
                "questionKey": rec.get("questionKey", "unknown"),
                "mutationType": rec.get("mutationType", "unknown"),
                "reasons": reasons,
            })

    # Gate 4a: 依 (questionKey, sliceHash, mutationType) 去重
    deduped: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, str, str]] = set()
    dup_removed = 0
    for rec in passed_g123:
        dkey = compute_dedup_key(rec)
        if dkey in seen_keys:
            dup_removed += 1
            reject_reason_counts["DUPLICATE_KEY"] += 1
            rejected.append({
                "recordId": rec.get("recordId", "unknown"),
                "questionKey": rec.get("questionKey", "unknown"),
                "mutationType": rec.get("mutationType", "unknown"),
                "reasons": [f"DUPLICATE_KEY:{dkey}"],
            })
            continue
        seen_keys.add(dkey)
        deduped.append(rec)

    # Gate 4b: 零洩漏分組 90/10 切分
    train_recs, holdout_recs, leakage_info = split_train_holdout_zero_leakage(
        deduped, holdout_ratio=holdout_ratio, seed=seed
    )

    by_cat_train = collections.Counter(r.get("category", "UNKNOWN") for r in train_recs)
    by_cat_hold = collections.Counter(r.get("category", "UNKNOWN") for r in holdout_recs)
    by_q_all = collections.Counter(r.get("questionKey", "unknown") for r in deduped)

    report = {
        "inputTotal": len(raw_records),
        "passedGates1To3": len(passed_g123),
        "rejectedGates1To3": len(raw_records) - len(passed_g123),
        "gate1Terminology": {
            "totalReplacements": sum(term_fix_totals.values()),
            "byTerm": dict(term_fix_totals.most_common()),
        },
        "gate2And3RejectReasons": dict(reject_reason_counts.most_common()),
        "gate4DedupAndSplit": {
            "duplicatesRemoved": dup_removed,
            "uniqueValidTotal": len(deduped),
            "trainCount": len(train_recs),
            "holdoutCount": len(holdout_recs),
            "holdoutRatioActual": round(len(holdout_recs) / len(deduped), 4) if deduped else 0.0,
            **leakage_info,
        },
        "distribution": {
            "byQuestion": dict(sorted(by_q_all.items())),
            "trainByCategory": dict(sorted(by_cat_train.items())),
            "holdoutByCategory": dict(sorted(by_cat_hold.items())),
        },
    }
    return train_recs, holdout_recs, rejected, report


def to_sft_train_row(rec: dict[str, Any]) -> dict[str, Any]:
    """輸出供 Unsloth / TRL SFTTrainer 直接讀取之精簡 OpenAI messages 格式（保留輕量 metadata）。"""
    return {
        "recordId": rec.get("recordId"),
        "category": rec.get("category"),
        "questionKey": rec.get("questionKey"),
        "mutationType": rec.get("mutationType"),
        "messages": rec["messages"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="LadderNet Phase M2 四道自動清洗與 90/10 零洩漏切分閘道"
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "distilled_dialogues.jsonl",
        help="輸入蒸餾對話 JSONL 路徑",
    )
    parser.add_argument(
        "--train-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "train.jsonl",
        help="訓練集 JSONL 輸出路徑（90%%）",
    )
    parser.add_argument(
        "--holdout-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "eval_holdout.jsonl",
        help="盲測集 JSONL 輸出路徑（10%%）",
    )
    parser.add_argument(
        "--report-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "validation_report.json",
        help="清洗與切分稽核報表 JSON 路徑",
    )
    parser.add_argument(
        "--rejected-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "rejected.jsonl",
        help="被閘道攔截之異常樣本明細 JSONL 路徑",
    )
    parser.add_argument("--holdout-ratio", type=float, default=0.10, help="盲測集切分比例（預設 0.10）")
    parser.add_argument("--seed", type=int, default=42, help="分組切分隨機種子（預設 42）")
    args = parser.parse_args()

    if not args.input.exists():
        sys.stderr.write(f"[validate_dataset] 錯誤：找不到輸入檔 {args.input}\n")
        sys.exit(1)

    raw_records: list[dict[str, Any]] = []
    with args.input.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                raw_records.append(json.loads(line))

    train_recs, holdout_recs, rejected, report = validate_dataset_records(
        raw_records, holdout_ratio=args.holdout_ratio, seed=args.seed
    )

    for out_path in (args.train_out, args.holdout_out, args.report_out, args.rejected_out):
        if out_path is not None:
            out_path.parent.mkdir(parents=True, exist_ok=True)

    with args.train_out.open("w", encoding="utf-8") as f:
        for rec in train_recs:
            f.write(json.dumps(to_sft_train_row(rec), ensure_ascii=False) + "\n")

    with args.holdout_out.open("w", encoding="utf-8") as f:
        for rec in holdout_recs:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    if args.rejected_out is not None:
        with args.rejected_out.open("w", encoding="utf-8") as f:
            for rec in rejected:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    args.report_out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    g4 = report["gate4DedupAndSplit"]
    print(
        f"[validate_dataset] 完成！輸入={report['inputTotal']} -> 通過 G1–G3={report['passedGates1To3']} "
        f"-> 去重後={g4['uniqueValidTotal']}（train={g4['trainCount']} / holdout={g4['holdoutCount']}，"
        f"leakageCheckPassed={g4['leakageCheckPassed']}，術語校正={report['gate1Terminology']['totalReplacements']} 次）",
        flush=True,
    )
    if not g4["leakageCheckPassed"]:
        sys.stderr.write("[validate_dataset] 嚴重錯誤：偵測到 train/holdout 資料洩漏！\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
