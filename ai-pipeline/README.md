# LadderNet Phase 3 合成錯題資料集管線（`ai-pipeline/`）

本管線透過 **Python 錯誤變異腳本（純標準庫）** ＋ **Node.js Headless 批改與切片 CLI（`--batch` NDJSON 串流）**，對勞動部 01300 工業配線乙級第 1 題的「傳統型」與「步進 `STL`」雙黃金程式及 6 組自由接線變體系統性注入考生常見錯誤，經確定性 11 大項批改引擎與反向程式切片器實測驗證，產出零邏輯幻覺、可直接用於教師模型解析蒸餾與 Phase 4 LoRA 微調的 JSONL 語料。

---

## 一、快速執行指令

```powershell
# 1. 先建置核心套件（確保 @laddernet/core-grader、@laddernet/core-slicer、@laddernet/questions 產出 dist/）
pnpm -r build

# 2. 執行系統性錯題變異管線（預設 --target 550 --seed 42 --workers 4）
python ai-pipeline/generate_dataset.py --target 550 --seed 42 --workers 4
```

單筆 CLI 測試方式：

```powershell
node ai-pipeline/cli/evaluate.mjs --input path/to/case.json --max-stl-hops 2
```

> **儲存庫清潔規範**：大量產出檔預設寫入 `ai-pipeline/output/`（已加入 `.gitignore`，不會提交至 GitHub）；僅保留 15 筆涵蓋雙種子與多錯誤家族之精選樣本於 [`ai-pipeline/samples/sample_mutations.jsonl`](./samples/sample_mutations.jsonl) 供查驗與單元回歸參考。

---

## 二、本機實測 550 筆驗證統計報表（`--seed 42 --workers 4`，對齊課本 `X1–X17`/`Y0–Y15`/`C0–C5` 與 `T250–T254` 積算計時器）

| 指標 | 實測數值 |
| :--- | :--- |
| 總展開候選變異數（2 黃金程式 × 6 自由接線變體 × 12 類錯誤） | **1,410 筆** |
| 本次實跑批改數 / 有效驗證錯題數 | **837 實跑 → 550 筆已驗證（去重 27、略過仍通過 187、CLI 錯誤 0）** |
| 總耗時（4 條並行 Node `--batch` 程序） | **54.74 秒** |
| 雙黃金種子分佈 | **`stl` 並行雙步進型：292 筆（53.1%）** / **`traditional` 傳統型：258 筆（46.9%）** |
| 6 組自由接線變體分佈 | `remap_low_x` (96) / `remap_c4_c5_swap` (95) / `remap_mixed_octal` (94) / `remap_x20_bank` (92) / `default` (88) / `pb1_no_synced` (85) |
| 平均反向切片保留比 | **76.1%**（跨全體含馬達核心錯誤；單一燈號／蜂鳴器如 `PL5`/`BZ` 可壓縮至 4%–17.5%） |

### 錯誤家族分佈（550 筆）

| 變異家族（`mutationType`） | 筆數 | 說明 |
| :--- | ---: | :--- |
| `WRONG_TIMER_COUNTER_PRESET` | 110 | 積算計時器（`T250–T254`）`K` 值少打 0、減半或過長 |
| `FLIP_CONTACT_POLARITY` | 86 | 單一關鍵接點 NO↔NC 寫反 |
| `CROSS_LAYER_NC_DOUBLE_INVERSION` | 67 | 外部開關／TH／COS 改接 NO↔NC 但階梯圖未同步修改（跨層極性反轉） |
| `REMOVE_LATCH_OR_SELF_HOLD` | 64 | 遺漏關鍵自保持或 `SET M0–M10`/`M101–M102`/`S20–S81` |
| `DOUBLE_COIL_OVERRIDE` | 58 | 程式尾端重複 `OUT` 造成後蓋前覆蓋 |
| `COMPLIANCE_WIRING_VIOLATION` | 48 | 違反 §4.1（PL 跳過 MC 輔點直驅）或 §4.4（EMO 直連 PLC） |
| `STL_WRONG_TRANSITION` | 36 | 課本並行雙步進階梯 `SET Sx` 轉移目標錯誤造成跳階 |
| `BREAK_TH1_M2_CLEARING` | 24 | TH1 跳脫誤全停，遺漏 M2/M3 清料流程 |
| `BREAK_TH2_M3_CLEARING` | 18 | TH2 跳脫誤全停，遺漏 M3 5 秒清料 |
| `EMO_WIPE_ACCUM_TIMERS` | 18 | 急停（`!X6` / `STL S81`）時誤 `ZRST T250 T254` 或 `ZRST S21 S33`，破壞項次 伍 剩餘計時延續 |
| `COMPOUND_TWO_BUGS` | 15 | 雙重複合錯誤（跨層接點錯配＋閃爍錯亂／解鎖遺漏＋積算設定偏移） |
| `BREAK_ANTIPHASE_FLASH` | 6 | `M8013` 極性寫反導致 PL1~PL3 與 PL4 同相閃爍 |

---

## 三、JSONL 資料欄位規格（Phase 4 蒸餾與 LoRA 就緒）

每行 JSON 皆包含下列欄位：

- `sampleId`：樣本編號（如 `q1_0001`）
- `questionId`：試題編號（`01300-10802101`）
- `seedType`：`"traditional"` 或 `"stl"`
- `wiringVariant`：6 組自由接線變體名稱（避免模型背誦固定 `X0`/`Y0`）
- `mutationType`：13 種標準錯誤家族代碼
- `mutationGroundTruth`：真實注入之中文錯誤描述（**僅供教師模型蒸餾時作為正確答案核對，不洩漏於 `promptMessages`**）
- `gradeSummary`：批改總結（`primaryFailed` / `secondaryFailed` / `allFailuresCount`）
- `failure`：確定性 `FailureReportItem`
- `slice`：`@laddernet/core-slicer` 輸出之完整 `DebugSlice`（含 `wiringSummaryText`、`dslSliceText`、`staticHints`、`sliceHash`）
- `ragRuleExcerpt`：對應 01300 官方動作規範片段
- `promptMessages`：`[{ role: "system", ... }, { role: "user", ... }]`（推論期與 SFT 訓練期完全一致）

---

## 四、銜接 Phase 4 教師模型蒸餾與 LoRA 微調流程

1. **補齊第 2～6 題種子**：擴展 `generate_dataset.py` 載入第 2～6 題黃金 Netlist 與階梯圖，將語料規模擴增至 2,000–5,000 筆。
2. **教師模型生成高品質解析（Teacher Distillation）**：讀取每筆 JSONL 的 `promptMessages` 並於離線蒸餾提示中附上 `mutationGroundTruth` 作為事實基準，交由高階教師模型產出台灣 01300 技檢術語三段式解答，並以規則腳本過濾含非法八進位（`X8`/`X9`/`Y8`/`Y9`）之回覆。
3. **LoRA 微調與部署**：將 `(promptMessages + assistant_reply)` 匯出為 ChatML JSONL，針對 `Qwen2.5-Coder-7B-Instruct` 或 `Qwen3-8B` 以 **Unsloth（NVIDIA GPU）** 或 **MLX-LM（Apple Silicon）** 執行 LoRA 微調，最終透過 **vLLM** OpenAI 相容端點掛載至前端 BYOK 設定即可無縫使用。
