#!/usr/bin/env python3
"""
LadderNet Phase M2 End-to-End Pipeline & Colab Notebook Automated Test Suite

純 Python 3 標準庫 `unittest`（同時 100% 相容 `pytest`），覆蓋：
  1. generate_dataset.py：--per-question 10 跨 Q1–Q6 全部 6 題 >= 60 筆錯題、0 CLI 錯誤、Token <= 2200、含 STATE-DIFF 與 Q6 PNP/NPN
  2. distill_dialogues.py：--provider mock 5 類黃金配比、多輪 STATE-DIFF、思考鏈比例與 --resume 斷點續跑冪等性
  3. validate_dataset.py：四道清洗閘道（台灣 01300 術語校正、大寫 X/Y 八進位嚴查且不誤殺小寫 x10/x100/x900、
     laddernet-actions 白名單＋非 Q2 禁 JUMP_HMI＋R# 越界＋<think> 閉合、去重與零洩漏 90/10 切分）
  4. golden_seeds.jsonl：6 筆黃金種子全數通過 Gates 1–3
  5. eval_benchmark.py：--mock 雙模型盲測評比與 Markdown/JSON 報告產出
  6. train_laddernet_colab.ipynb：nbformat JSON 結構、必備超參數、Cell 5 遮罩自檢（labels != -100 + assert）與全部程式碼格 AST 零語法錯誤
"""
from __future__ import annotations

import ast
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
AI_PIPELINE_DIR = REPO_ROOT / "ai-pipeline"
sys.path.insert(0, str(AI_PIPELINE_DIR))

import validate_dataset as vd  # noqa: E402


class TestPhaseM2Pipeline(unittest.TestCase):
    def test_gate1_taiwan_terminology_preserves_code_and_hardware_terms(self) -> None:
        raw = (
            "請把熱繼電器的常閉觸點接到輸入端，並用交流接觸器做自鎖；"
            "同時按下自鎖型緊急停止按鈕確認限位開關是否復位。"
            "保留行內程式 `常閉觸點_RAW` 與區塊：\n```plc\nLD X0 ; 觸點測試\n```"
        )
        cleaned, fixes = vd.normalize_taiwan_terms(raw)
        self.assertIn("積熱電驛", cleaned)
        self.assertIn("常閉 b 接點", cleaned)
        self.assertIn("電磁接觸器", cleaned)
        self.assertIn("自保持", cleaned)
        self.assertIn("極限開關", cleaned)
        self.assertIn("復歸", cleaned)
        # 保護硬體結構專詞與程式碼區段不被誤改
        self.assertIn("自鎖型緊急停止按鈕", cleaned)
        self.assertIn("`常閉觸點_RAW`", cleaned)
        self.assertIn("LD X0 ; 觸點測試", cleaned)
        self.assertGreaterEqual(sum(fixes.values()), 6)

    def test_gate2_octal_rejects_uppercase_only_and_allows_lowercase_multipliers(self) -> None:
        # 合法文字：含小寫倍率 x10 / x100 / 1440x900 / 1536x743 / x18 / y9 與合法大寫八進位 X0–X7, X10–X17, Y0–Y17
        safe_text = (
            "第 3 題手搖輪倍率可切為 x1、x10、x100，在 1440x900 與 1536x743 畫面驗證；"
            "合法位址為 X0、X7、X10、X17、X27、Y0、Y7、Y17，小寫代號 x8/x18/y9 不應誤判。"
        )
        self.assertEqual(vd.find_illegal_octal_addresses(safe_text), [])

        # 非法大寫八進位必被攔截
        for bad_addr in ("X8", "X9", "Y8", "Y9", "X18", "Y19", "X28", "Y39"):
            found = vd.find_illegal_octal_addresses(f"請檢查 {bad_addr} 端子與 `LD {bad_addr}`。")
            self.assertIn(bad_addr, found, f"未能攔截非法大寫八進位 {bad_addr}")

    def test_gate3_and_gate4_reject_hallucinations_and_enforce_zero_leakage_split(self) -> None:
        q1_wl = {
            "questionId": "q1",
            "rungCount": 10,
            "wiringNodeIds": ["plc_unit", "dev_TH1", "TH1"],
            "wiringPinIds": ["plc_x11"],
            "hmiTargetIds": [],
            "plantComponentIds": ["PB1", "TH1", "MC1"],
            "guideUnitIds": ["unit-1-power-cos"],
        }
        q2_wl = {
            "questionId": "q2",
            "rungCount": 12,
            "wiringNodeIds": ["plc_unit", "dev_TH1", "TH1"],
            "wiringPinIds": ["plc_x13"],
            "hmiTargetIds": ["PL1", "PB1"],
            "plantComponentIds": ["PB1", "TH1", "MC1"],
            "guideUnitIds": ["q2-unit-1"],
        }

        def make_rec(
            rid: str,
            qkey: str,
            mtype: str,
            shash: str,
            asst: str,
            wl: dict | None,
            cat: str = "CROSS_LAYER_DIAG_ACTION",
        ) -> dict:
            return {
                "recordId": rid,
                "category": cat,
                "questionKey": qkey,
                "mutationType": mtype,
                "sliceHash": shash,
                "whitelist": wl,
                "messages": [
                    {"role": "system", "content": "sys"},
                    {"role": "user", "content": f"問題 {rid}"},
                    {"role": "assistant", "content": asst},
                ],
            }

        valid_q1_act = (
            "<think>核對接線與 R2 階梯條件。</think>請檢查 TH1 接點與 R2。\n\n"
            '```laddernet-actions\n[{"type":"JUMP_WIRING","label":"查TH1","nodeId":"dev_TH1","pinId":"plc_x11"},'
            '{"type":"JUMP_LADDER","label":"查R2","rungIndex":2}]\n```'
        )
        valid_q2_hmi = (
            "請核對第 2 題 HMI PL1 配色。\n\n"
            '```laddernet-actions\n[{"type":"JUMP_HMI","label":"查PL1","targetId":"PL1"}]\n```'
        )

        # 刻意注入各類非法樣本 + 重複樣本 + 複合變異樣本
        records = [
            # 合法樣本（共 12 筆不同鍵，含 2 組複合變異家族）
            make_rec("ok_1", "q1", "Q1_TH_WIRED_NO", "h01", valid_q1_act, q1_wl),
            make_rec("ok_2", "q2", "Q2_HMI_COLOR_INVERTED", "h02", valid_q2_hmi, q2_wl),
            make_rec("ok_3", "q1", "COMPOUND_Q1_TH_AND_EMO", "h03", valid_q1_act, q1_wl),
            make_rec("ok_4", "q1", "COMPOUND_Q1_TH_AND_EMO", "h04", valid_q1_act, q1_wl),
            make_rec("ok_5", "q2", "COMPOUND_Q2_HMI_AND_TH1", "h05", valid_q2_hmi, q2_wl),
            make_rec("ok_6", "q2", "COMPOUND_Q2_HMI_AND_TH1", "h06", valid_q2_hmi, q2_wl),
            make_rec("ok_7", "q1", "Q1_WRONG_TIMER", "h07", "檢查 R3 計時器設定（倍率 x100 正常）。", q1_wl),
            make_rec("ok_8", "q1", "Q1_DOUBLE_COIL", "h08", "檢查 R5 雙線圈與熱繼電器復位。", q1_wl),
            make_rec("ok_9", "q2", "Q2_SAFETY_NO", "h09", "檢查 R4 常閉觸點。", q2_wl),
            make_rec("ok_10", "q1", "Q1_SR_MISSING", "h10", "檢查安全電驛接線。", q1_wl),
            # 1) 重複樣本（與 ok_1 相同 (q1, h01, Q1_TH_WIRED_NO)）
            make_rec("dup_1", "q1", "Q1_TH_WIRED_NO", "h01", valid_q1_act, q1_wl),
            # 2) 非法八進位 X18
            make_rec("bad_octal", "q1", "Q1_OCTAL", "b01", "請把 TH1 改接到 X18。", q1_wl),
            # 3) 幻覺按鈕 nodeId
            make_rec(
                "bad_act_node",
                "q1",
                "Q1_HALLU",
                "b02",
                '檢查。\n```laddernet-actions\n[{"type":"JUMP_WIRING","label":"假元件","nodeId":"dev_FAKE99"}]\n```',
                q1_wl,
            ),
            # 4) 非 Q2 輸出 JUMP_HMI
            make_rec(
                "bad_q1_hmi",
                "q1",
                "Q1_HMI",
                "b03",
                '檢查。\n```laddernet-actions\n[{"type":"JUMP_HMI","label":"Q1假HMI","targetId":"PL1"}]\n```',
                q1_wl,
            ),
            # 5) 越界 R99
            make_rec("bad_rung", "q1", "Q1_RUNG", "b04", "請查看第 R99 階梯的線圈。", q1_wl),
            # 6) 未閉合 <think>
            make_rec("bad_think", "q1", "Q1_THINK", "b05", "<think>分析到一半被截斷沒有閉合標籤", q1_wl),
        ]

        train_recs, holdout_recs, rejected, report = vd.validate_dataset_records(
            records, holdout_ratio=0.20, seed=42
        )

        # 5 筆非法被 Gate 2/3 攔截，1 筆重複被 Gate 4 去除，剩下 10 筆唯一合法
        self.assertEqual(report["passedGates1To3"], 11)
        self.assertEqual(report["rejectedGates1To3"], 5)
        self.assertEqual(report["gate4DedupAndSplit"]["duplicatesRemoved"], 1)
        self.assertEqual(report["gate4DedupAndSplit"]["uniqueValidTotal"], 10)
        self.assertGreaterEqual(len(holdout_recs), 1)
        self.assertGreaterEqual(len(train_recs), 1)
        self.assertEqual(len(train_recs) + len(holdout_recs), 10)

        # 驗證各類非法原因均被精準捕獲
        reasons = report["gate2And3RejectReasons"]
        self.assertEqual(reasons.get("ILLEGAL_OCTAL"), 1)
        self.assertEqual(reasons.get("INVALID_ACTION"), 2)
        self.assertEqual(reasons.get("RUNG_OUT_OF_RANGE"), 1)
        self.assertEqual(reasons.get("UNCLOSED_THINK"), 1)
        self.assertEqual(reasons.get("DUPLICATE_KEY"), 1)

        # 驗證 Gate 1 術語校正生效
        self.assertGreaterEqual(report["gate1Terminology"]["totalReplacements"], 3)

        # 驗證 Gate 4 零洩漏（含複合變異群組隔離）
        self.assertTrue(report["gate4DedupAndSplit"]["leakageCheckPassed"])
        self.assertEqual(report["gate4DedupAndSplit"]["overlapDedupKeys"], 0)
        self.assertEqual(report["gate4DedupAndSplit"]["overlapCompoundKeys"], 0)
        self.assertEqual(len(rejected), 6)

    def test_golden_seeds_pass_gates_1_to_3(self) -> None:
        seeds_path = AI_PIPELINE_DIR / "seeds" / "golden_seeds.jsonl"
        self.assertTrue(seeds_path.exists(), "缺少 ai-pipeline/seeds/golden_seeds.jsonl")
        seeds = [json.loads(line) for line in seeds_path.read_text(encoding="utf-8").splitlines() if line.strip()]
        self.assertGreaterEqual(len(seeds), 5)
        for s in seeds:
            for msg in s["messages"]:
                if msg["role"] == "assistant":
                    self.assertEqual(vd.find_illegal_octal_addresses(msg["content"]), [], f"Seed {s['seedId']} 含非法八進位")
                    ok_think, err_think = vd.check_think_tags_balanced(msg["content"])
                    self.assertTrue(ok_think, f"Seed {s['seedId']} think 錯誤：{err_think}")
                    self.assertEqual(vd.detect_non_taiwan_terms(msg["content"]), [], f"Seed {s['seedId']} 含非台灣術語")

    def test_end_to_end_generate_distill_validate_benchmark(self) -> None:
        with tempfile.TemporaryDirectory(prefix="laddernet_m2_test_") as tmp:
            tmp_dir = Path(tmp)
            raw_path = tmp_dir / "raw_facts.jsonl"
            sample_path = tmp_dir / "sample_raw_facts.jsonl"
            raw_stats_path = tmp_dir / "raw_facts_stats.json"
            distilled_path = tmp_dir / "distilled.jsonl"
            distill_stats_path = tmp_dir / "distill_stats.json"
            train_path = tmp_dir / "train.jsonl"
            holdout_path = tmp_dir / "eval_holdout.jsonl"
            val_report_path = tmp_dir / "validation_report.json"
            rejected_path = tmp_dir / "rejected.jsonl"
            bench_md_path = tmp_dir / "eval_report.md"
            bench_json_path = tmp_dir / "eval_report.json"

            # 1. generate_dataset.py --per-question 10 across Q1–Q6 (>= 60 bug records, 0 errors)
            gen_proc = subprocess.run(
                [
                    sys.executable,
                    str(AI_PIPELINE_DIR / "generate_dataset.py"),
                    "--questions",
                    "q1,q2,q3,q4,q5,q6",
                    "--per-question",
                    "10",
                    "--seed",
                    "42",
                    "--workers",
                    "4",
                    "--output",
                    str(raw_path),
                    "--sample-out",
                    str(sample_path),
                    "--sample-count",
                    "18",
                    "--stats-out",
                    str(raw_stats_path),
                ],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(gen_proc.returncode, 0, f"generate_dataset 失敗：\n{gen_proc.stderr}\n{gen_proc.stdout}")
            raw_stats = json.loads(raw_stats_path.read_text(encoding="utf-8"))
            self.assertEqual(raw_stats["cliErrors"], 0)
            self.assertGreaterEqual(raw_stats["totalRecords"], 60)
            self.assertLessEqual(raw_stats["maxTutorContextTokens"], 2200)
            self.assertGreaterEqual(raw_stats["recordsWithStateDiff"], 60)
            for qk in ("q1", "q2", "q3", "q4", "q5", "q6"):
                self.assertEqual(raw_stats["bugCountsByQuestion"].get(qk), 10, f"{qk} 錯題數未達 10")
            sample_lines = [ln for ln in sample_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
            self.assertEqual(len(sample_lines), 18)

            # 2. distill_dialogues.py --provider mock --limit 40 + --resume 冪等性
            distill_cmd = [
                sys.executable,
                str(AI_PIPELINE_DIR / "distill_dialogues.py"),
                "--provider",
                "mock",
                "--input",
                str(raw_path),
                "--output",
                str(distilled_path),
                "--stats-out",
                str(distill_stats_path),
                "--limit",
                "40",
                "--seed",
                "42",
            ]
            d1 = subprocess.run(distill_cmd, cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
            self.assertEqual(d1.returncode, 0, f"distill_dialogues 失敗：\n{d1.stderr}\n{d1.stdout}")
            d1_stats = json.loads(distill_stats_path.read_text(encoding="utf-8"))
            self.assertEqual(d1_stats["succeeded"], 40)
            self.assertEqual(d1_stats["failed"], 0)
            self.assertEqual(len(d1_stats["byCategory"]), 5)

            d2 = subprocess.run(distill_cmd + ["--resume"], cwd=str(REPO_ROOT), capture_output=True, text=True, check=False)
            self.assertEqual(d2.returncode, 0, f"distill_dialogues --resume 失敗：\n{d2.stderr}")
            d2_stats = json.loads(distill_stats_path.read_text(encoding="utf-8"))
            self.assertEqual(d2_stats["skippedResumed"], 40)
            self.assertEqual(d2_stats["attempted"], 0)

            # 3. validate_dataset.py
            v_proc = subprocess.run(
                [
                    sys.executable,
                    str(AI_PIPELINE_DIR / "validate_dataset.py"),
                    "--input",
                    str(distilled_path),
                    "--train-out",
                    str(train_path),
                    "--holdout-out",
                    str(holdout_path),
                    "--report-out",
                    str(val_report_path),
                    "--rejected-out",
                    str(rejected_path),
                ],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(v_proc.returncode, 0, f"validate_dataset 失敗：\n{v_proc.stderr}")
            val_report = json.loads(val_report_path.read_text(encoding="utf-8"))
            self.assertTrue(val_report["gate4DedupAndSplit"]["leakageCheckPassed"])
            self.assertGreater(val_report["gate4DedupAndSplit"]["trainCount"], 0)
            self.assertGreater(val_report["gate4DedupAndSplit"]["holdoutCount"], 0)

            # 4. eval_benchmark.py --mock
            b_proc = subprocess.run(
                [
                    sys.executable,
                    str(AI_PIPELINE_DIR / "eval_benchmark.py"),
                    "--holdout",
                    str(holdout_path),
                    "--mock",
                    "--report-md",
                    str(bench_md_path),
                    "--report-json",
                    str(bench_json_path),
                ],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(b_proc.returncode, 0, f"eval_benchmark 失敗：\n{b_proc.stderr}")
            bench_json = json.loads(bench_json_path.read_text(encoding="utf-8"))
            self.assertEqual(len(bench_json["results"]), 2)
            ft_res = bench_json["results"][1]
            self.assertTrue(ft_res["thresholds"]["allReleaseGatesPassed"])
            self.assertGreaterEqual(ft_res["metrics"]["actionLegalityRate"], 0.98)
            self.assertGreaterEqual(ft_res["metrics"]["termAndOctalComplianceRate"], 0.99)
            self.assertIn("原版（Baseline）vs 微調版（Fine-Tuned）", bench_md_path.read_text(encoding="utf-8"))

    def test_colab_notebook_json_ast_and_mandatory_mask_self_check(self) -> None:
        nb_path = AI_PIPELINE_DIR / "train_laddernet_colab.ipynb"
        self.assertTrue(nb_path.exists(), "缺少 ai-pipeline/train_laddernet_colab.ipynb")
        nb = json.loads(nb_path.read_text(encoding="utf-8"))
        self.assertEqual(nb.get("nbformat"), 4)
        cells = nb.get("cells") or []
        code_cells = [c for c in cells if c.get("cell_type") == "code"]
        self.assertGreaterEqual(len(code_cells), 6)

        full_code = []
        for idx, cell in enumerate(code_cells):
            src = "".join(cell.get("source") or [])
            full_code.append(src)
            try:
                ast.parse(src)
            except SyntaxError as exc:
                self.fail(f"Notebook code cell #{idx + 1} ({cell.get('id')}) Python 語法錯誤：{exc}")

        joined = "\n".join(full_code)
        # 驗證所有鎖定超參數與關鍵機制
        for required_token in (
            "SMOKE_TEST",
            "Qwen/Qwen3.5-9B",
            "LORA_R = 32",
            "LORA_ALPHA = 64",
            "MAX_SEQ_LENGTH = 6144",
            "EFFECTIVE_BATCH_SIZE = 16",
            "LEARNING_RATE = 1e-4",
            "train_on_responses_only",
            "resume_from_checkpoint",
            "SAVE_TOTAL_LIMIT = 3",
            "merge_and_unload",
            "Apache 2.0",
            "MIT License",
        ):
            self.assertIn(required_token, joined, f"Colab Notebook 缺少必備設定：{required_token}")

        # 驗證使用者鎖定之防呆細節 #1：Cell 5 必含 labels != -100 解碼自檢與 assert
        # 及純 Python Dataset.from_list 讀取與 <= 400 筆自動適配步數邏輯
        cell5_src = "".join(
            "".join(c.get("source") or [])
            for c in code_cells
            if c.get("id") == "cell-05-dataset-and-mask-check"
        )
        self.assertIn("labels", cell5_src)
        self.assertIn("!= -100", cell5_src)
        self.assertIn("tokenizer.decode", cell5_src)
        self.assertIn("assert len(", cell5_src)
        self.assertIn("Dataset.from_list", cell5_src)
        self.assertNotIn("load_dataset(", cell5_src)
        self.assertIn("len(train_ds) <= 400", cell5_src)
        self.assertIn("effective_batch_size = 8", cell5_src)
        self.assertIn("num_train_epochs = 3", cell5_src)
        self.assertIn("save_steps = 25", cell5_src)


if __name__ == "__main__":
    unittest.main()
