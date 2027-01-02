# LadderNet Phase M2 全 6 題微調語料管線與 Colab 訓練資產（`ai-pipeline/`）

本目錄提供與 Phase M1 前端 100% 同源（**Zero Train-Serve Skew**）的 **Q1–Q6 全系列專屬 AI 助教訓練與評測管線**，全程以純 Node.js 核心套件 ＋ 純 Python 3 標準庫（零額外 pip 安裝）實作：

1. **Headless 評測、5 層快照與 `[STATE-DIFF]` 橋接**（`evaluate.mjs` / `cli/evaluate.mjs`）：覆蓋 Q1–Q6（含 Q2 `hmiConfig` 與 Q6 `PNP`/`NPN` 雙極性），直接呼叫 `@laddernet/core-slicer` 之 `buildTutorContext()` 與 `computeTutorStateDiff()`，輸出與前端 `apps/web/src/utils/tutorWhitelist.ts` 100% 同源之 `TutorActionWhitelist`。
2. **全 6 題確定性錯題、防幻覺與自由模擬事實生成器**（`generate_dataset.py`）：注入 Q1–Q6 高頻考場錯因、修正前後雙快照配對（`FIXED` / `PARTIAL`）、防幻覺邊界與 `FREE_SIM` 即時物理量快照。
3. **多後端多輪教學對話蒸餾**（`distill_dialogues.py` ＋ `seeds/golden_seeds.jsonl`）：依 5 類黃金配比（35% 跨層診斷＋跳轉按鈕 / 30% 蘇格拉底 3–5 輪＋`[STATE-DIFF]` / 15% 01300 官方規格百科 / 10% 防幻覺拒答 / 10% 通用繁中邏輯保底），可插拔 `--provider gemini`、`--provider openai`（相容 Mac mini 本機 `http://127.0.0.1:8080/v1` `mlx_lm.server` 零元生成）與 `--provider mock`，支援 `--limit` 與 `--resume` 斷點續跑。
4. **四道自動清洗與 90/10 零洩漏盲測切分閘道**（`validate_dataset.py`）：
   - Gate 1：台灣 01300 技檢術語檢查與自動校正（保護程式碼區塊與硬體專詞）
   - Gate 2：三菱 FX 八進位合法性嚴查（嚴格限定大寫 `X`/`Y`，避免誤殺小寫 `x10`/`x100`/`x900`）
   - Gate 3：`laddernet-actions` 白名單核對（非 Q2 嚴禁 `JUMP_HMI`）、`R#` 階號範圍與 `<think>` 成對閉合檢查
   - Gate 4：依 `(questionKey, sliceHash, mutationType)` 去重並執行複合變異群組隔離之 90/10 切分（`leakageCheckPassed: true`）
5. **Google AI Pro Colab 訓練 Notebook 與同場盲測評比**（`train_laddernet_colab.ipynb` ＋ `eval_benchmark.py`）：鎖定 `Qwen/Qwen3.5-9B`、`r=32`、`lora_alpha=64`、`max_seq_length=6144`、`train_on_responses_only`（含訓練前第 0 筆遮罩自檢）、Google Drive 斷點續訓，以及原版 vs 微調版自動化門檻評比（按鈕合法率 ≥ 98%、術語與八進位合規率 ≥ 99%）。

> **儲存庫清潔與安全紅線**：所有大型語料與中繼報表一律寫入 `.gitignore` 保護的 `ai-pipeline/output/`；API 金鑰僅由環境變數或未追蹤的 `.env.local` 提供，絕不提交至 Git。Git 僅收錄程式碼、黃金種子 `seeds/golden_seeds.jsonl` 與 18 筆精選跨 6 題樣本 `samples/sample_raw_facts.jsonl`。

---

## 一、端到端執行流程

```bash
# 0. 先建置核心套件（確保 packages/*/dist 與 data/questions/dist 最新）
pnpm -r build

# 1. 產生 Q1–Q6 確定性原始事實（含雙快照 STATE-DIFF、防幻覺與自由模擬）
#    正式大規模建議 --per-question 25~60；快速驗證可用 --per-question 12
python3 ai-pipeline/generate_dataset.py \
  --questions q1,q2,q3,q4,q5,q6 \
  --per-question 12 \
  --seed 42 \
  --workers 4

# 2a. 多輪對話蒸餾（範例 A：使用 Gemini API，先試跑 20 筆抽檢，之後加上 --resume 接續全量）
export GEMINI_API_KEY="your-key"
python3 ai-pipeline/distill_dialogues.py \
  --provider gemini \
  --model gemini-2.5-flash \
  --limit 20 \
  --concurrency 2 \
  --rpm 30

# 2b. 多輪對話蒸餾（範例 B：使用本機 Mac mini mlx_lm.server 零元生成）
python3 ai-pipeline/distill_dialogues.py \
  --provider openai \
  --base-url http://127.0.0.1:8080/v1 \
  --model mlx-community/Qwen3.5-9B-4bit \
  --concurrency 1 \
  --limit 20 \
  --resume

# 2c. 離線流程自測（零 API 費用）
python3 ai-pipeline/distill_dialogues.py --provider mock --limit 60 --seed 42

# 3. 執行 4 道自動清洗與 90/10 零洩漏盲測切分
python3 ai-pipeline/validate_dataset.py

# 4. 上傳 ai-pipeline/output/{train.jsonl,eval_holdout.jsonl} 至 Google Drive
#    並於 Google AI Pro Colab 開啟 ai-pipeline/train_laddernet_colab.ipynb（先跑 SMOKE_TEST=True 再轉正式訓練）

# 5. Mac mini MLX 4-bit 量化後，執行原版 vs 微調版同場盲測評比
python3 ai-pipeline/eval_benchmark.py \
  --holdout ai-pipeline/output/eval_holdout.jsonl \
  --baseline-url http://127.0.0.1:8081/v1 \
  --baseline-model mlx-community/Qwen3.5-9B-4bit \
  --finetuned-url http://127.0.0.1:8080/v1 \
  --finetuned-model ~/models/laddernet-qwen3.5-9b-4bit
```

單筆／批次 Headless 評測介面（相容兩條路徑）：

```bash
node ai-pipeline/evaluate.mjs --input path/to/case.json
node ai-pipeline/cli/evaluate.mjs --batch < cases.ndjson
```

---

## 二、自動化回歸測試

```bash
# Python Phase M2 管線與 Colab Notebook AST 測試（標準庫 unittest，同時相容 pytest）
python3 -m unittest discover -s ai-pipeline/tests -v

# Node Headless evaluate.mjs 全 6 題整合測試（已納入 pnpm test）
pnpm test
```

---

## 三、目錄檔案總覽

| 檔案 | 說明 |
| :--- | :--- |
| `evaluate.mjs` / `cli/evaluate.mjs` | 全 6 題（Q1–Q6）無頭批改、M1 5 層壓縮快照、`[STATE-DIFF]` 與 `TutorActionWhitelist` CLI |
| `generate_dataset.py` | Q1–Q6 高頻考場錯因變異、修正前後雙快照、防幻覺與 `FREE_SIM` 事實生成器 |
| `seeds/golden_seeds.jsonl` | 6 筆跨 5 類繁體中文 01300 Few-shot 黃金錨點範例 |
| `distill_dialogues.py` | 多後端（Gemini / OpenAI / Mac mini MLX / Mock）5 類配比多輪對話蒸餾腳本 |
| `validate_dataset.py` | 4 道自動清洗閘道與防洩漏 90/10 切分器（產出 `train.jsonl`、`eval_holdout.jsonl`、`validation_report.json`） |
| `train_laddernet_colab.ipynb` | Google AI Pro Colab 訓練 Notebook（A100 BF16 LoRA / L4 QLoRA / T4 Smoke Test ＋ 遮罩自檢 ＋ Drive 續訓） |
| `eval_benchmark.py` | `eval_holdout.jsonl` 原版 vs 微調版多指標自動化評比引擎 |
| `samples/sample_raw_facts.jsonl` | 18 筆精選跨 Q1–Q6 確定性事實樣本（每題含錯題雙快照＋防幻覺＋自由模擬） |
| `tests/test_pipeline.py` | Phase M2 端到端資料生成、蒸餾、4 道清洗閘道、盲測評比與 Notebook AST 測試 |
