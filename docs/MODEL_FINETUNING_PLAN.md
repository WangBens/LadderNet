# LadderNet 專屬 01300 AI 助教微調與三機部署架構規劃（MODEL_FINETUNING_PLAN）

> 本文件記錄 LadderNet 專屬工業配線乙級（01300）AI 助教自 Phase M1（前端與核心上下文基礎建設）至 Phase M2（資料蒸餾、LoRA 微調與私有部署）之完整技術藍圖與環境安全隔離紅線。

---

## 1. 環境安全隔離架構（GitHub Pages 公開版 vs 個人自架專屬 AI 版）

LadderNet 透過單一建置期環境變數 **`VITE_TUTOR_API_URL`**（選配 `VITE_TUTOR_MODEL`）嚴格切分兩種執行模式：

| 建置目標 | `VITE_TUTOR_API_URL` | 前端行為 | 網路連線與隱私邊界 |
| :--- | :--- | :--- | :--- |
| **GitHub Pages 公開版**（`https://wangbens.github.io/LadderNet/`） | **未設定（空值）** | 隱藏頂部「AI 助教」抽屜鈕；批改失敗項的「跨層除錯（離線）」以 `core-slicer` 純瀏覽器檢視呈現關鍵切片、外部接線對照與確定性靜態提示 | **0 遠端 AI 請求**；絕不連線個人 Ubuntu / Mac mini AI 伺服器，不顯示自架狀態，建置產物不含任何私有 IP／Tailscale 網域 |
| **Mac mini 本機測試版** | `/api/tutor/chat`（透過 Vite dev proxy 轉發至 `http://127.0.0.1:8080/v1/chat/completions`） | 啟用右側滑出式多輪 `TutorDrawer`（免填 API Key），支援 SSE 串流、`<think>` 摺疊與 5 種跨關卡跳轉高亮 | 僅限本機 loopback（`127.0.0.1`），設定存於受 `.gitignore` 保護的 `.env.local` |
| **Ubuntu 自架正式版** | `/api/tutor/chat`（同源 BFF 反向代理） | 與本機版一致，免填 API Key，直連同源 BFF 代理 | 瀏覽器僅連線 Ubuntu BFF，由 BFF 負責驗證、速率限制、稽核日誌，並透過私有通道（Tailscale / WireGuard）轉送至 Mac mini MLX 推論節點 |

> **儲存庫防洩漏紀律**：`.gitignore` 強制忽略 `.env`、`.env.*`、`.env.local`、`.env.*.local` 與 `docs/LOCAL_INFRA.local.md`。任何私有主機位址、憑證或 Tailscale 域名皆嚴禁提交至 GitHub。

---

## 2. 三機分工架構（Colab 訓練 ＋ 16GB Mac mini MLX 推論 ＋ Ubuntu BFF）

```mermaid
flowchart LR
    subgraph Train["機器 1：Google Colab（GPU 訓練節點 · Phase M2）"]
        Pipe["ai-pipeline（Q1–Q6 錯題變異 + core-slicer 5 層快照）"] --> Distill["教師模型蒸餾 + 八進位／白名單規則過濾"]
        Distill --> LoRA["Qwen3.5-9B QLoRA / LoRA SFT 微調"]
        LoRA --> Quant["匯出合併權重 → MLX 4-bit 量化"]
    end

    subgraph Mac["機器 2：16GB Apple Silicon Mac mini（私有推論引擎）"]
        MLX["mlx_lm.server（Qwen3.5-9B 4-bit, 127.0.0.1:8080）"]
    end

    subgraph Ubuntu["機器 3：Ubuntu Server（對外自架 BFF ＋ 靜態站）"]
        Web["LadderNet 自架前端（VITE_TUTOR_API_URL=/api/tutor/chat）"] --> BFF["Ubuntu BFF（Auth / Rate Limit / SSE Proxy）"]
        BFF -- "Tailscale / WireGuard 私有加密通道" --> MLX
    end

    Quant -. "同步 4-bit 模型權重" .-> MLX
```

### 各節點規格與職責
1. **Google Colab（訓練節點）**：
   - 基座模型：**`Qwen3.5-9B`**（兼具強繁體中文推理、`<think>` 邏輯推演與結構化 JSON 指令遵循能力）。
   - 訓練策略：以 Unsloth / PEFT 執行 LoRA / QLoRA SFT；採用 `packages/core-slicer` 的 `buildTutorContext()` 產出與前端推論 100% 相同格式的 5 層壓縮上下文作為訓練輸入，確保訓練與推論零分佈偏移（Zero Train-Serve Skew）。
2. **16GB Apple Silicon Mac mini（私有推論節點）**：
   - 以 Apple **MLX**（`mlx-lm`）載入 **4-bit 量化 `Qwen3.5-9B`**（權重約 5.2–5.8 GB，保留充裕記憶體給 8K–16K KV Cache 與 macOS 系統穩定運行）。
   - 僅監聽 `127.0.0.1:8080`（或僅對 Tailscale 介面開放），絕不直接暴露於公網。
3. **Ubuntu BFF（應用代理與安全邊界）**：
   - 提供同源 `/api/tutor/chat` SSE 串流代理，統一管理使用者驗證、每分鐘請求限流（Rate Limit）、最大 Token 上限與錯誤降級；
   - 託管自架版靜態前端（建置時注入 `VITE_TUTOR_API_URL=/api/tutor/chat`），與 GitHub Pages 公開版完全解耦。

---

## 3. M1 → M2 共用資料契約（100% 由 `packages/core-slicer` 單一來源定義）

### 3.1 五層壓縮上下文（`buildTutorContext`，目標 ≤ 2,200 tokens）
- **`[META]`**：題號（`q1`–`q6`）、PLC 機型（`FX3U-32MR` / `FX3U-32MT`）、當前關卡、該題關鍵紅線條文摘要。
- **`[WIRING]`**：由 `solveWiring()` 與 `extractIoMapping()` 壓縮之電源域、S/S 極性（含 Q6 PNP/NPN）、`X/Y` 與實體器具對應、接線錯誤碼（**嚴格剔除 React Flow 座標與 `edge.id`**）。
- **`[PLC]`**：
  - 聚焦批改失敗項時：由 `sliceForFailure()` 輸出關鍵 10–20 階單行 PLC-DSL（附 `R#` 行號）與確定性 `STATIC_HINTS`；
  - 關卡 2／3 自由發問：輸出緊湊單行 `R#` PLC-DSL，超長時依 `M8002`、活躍 STL 狀態與游標 `activeRungIndex` 優先截斷；
  - 關卡 1 接線發問：省略階梯圖節省 Token。
- **`[LIVE]`**：稀疏即時狀態（僅列 ON 的 `X/Y/M/S`、非零 `T/C/D` 含 `C253` 與題目關鍵物理量）。
- **`[GRADE]`**：當前聚焦失敗項或最新整體批改摘要。

### 3.2 多輪增量差異（`computeTutorStateDiff`）
- 第 1 輪附帶完整 5 層壓縮快照；
- 第 2 輪起若學生未改動接線／HMI／階梯圖且批改結果未變，回傳 `null` 不重複傳送快照；若有異動，只附 3–8 行精簡 **`[STATE-DIFF]`**。

### 3.3 `laddernet-actions` 一鍵跳轉協議（三處欄位 100% 對齊）
本協議於 `packages/core-slicer/src/tutor-actions.ts`、`apps/web/src/services/tutorClient.ts` 與本文件維持完全一致之欄位名稱：

| 動作 `type` | 必填欄位 | 選填欄位 | 適用範圍與防幻覺驗證規則 |
| :--- | :--- | :--- | :--- |
| `JUMP_WIRING` | `label`, `nodeId` | `pinId` | 切至關卡 1 並捲動高亮；`nodeId`（與選填 `pinId`）必須存在於當前題目接線白名單 |
| `JUMP_LADDER` | `label`, `rungIndex` | `device` | 切至階梯圖並移轉游標高亮；`rungIndex` 須為合法整數範圍 `0 <= rungIndex < rungCount`（解析器另容錯 `rung` 別名） |
| `JUMP_HMI` | `label`, `targetId` | — | **僅第 2 題（`q2`）允許**，其餘題目一律靜默過濾；`targetId` 須存在於當前 HMI 組態 |
| `HIGHLIGHT_PLANT` | `label`, `componentId` | `hint` | 切至模擬盤並高亮實體器具（如 `PB1`、`TH1`、`CB1`、`PXS1`）；`componentId` 須屬於該題機台白名單 |
| `OPEN_GUIDE_CARD` | `label`, `unitId` | — | 切至關卡 0 動作導覽開啟並高亮對應單元／評分項；`unitId` 須屬於該題導覽白名單 |

---

## 4. Phase M2 語料擴充與驗收指標規劃

1. **全 6 題多輪語料合成**：擴展 `ai-pipeline/generate_dataset.py` 覆蓋 Q1–Q6（含傳統寫法與步進 STL、自由接線重映射、Q2 HMI 錯綁、Q3 伺服／極限、Q4 RS-485／斷電、Q5 互鎖／防夾、Q6 PNP/NPN 與緩啟動／變頻器），產出 3,000–6,000 筆單輪＋多輪（含 `[STATE-DIFF]`）蘇格拉底式教學對話。
2. **自動化防幻覺清洗管線**：
   - 拒絕任何輸出非法八進位位址（`X8`/`X9`/`Y8`/`Y9`）之樣本；
   - 以 `extractTutorActions()` 對每筆樣本執行白名單重放驗證，要求 `droppedCount === 0`；
   - 核對第 1 輪不直接暴雷整份完整階梯答案，且準確引用真實 `R#` 與 `X/Y`。
3. **上線前評測基準**：在 M0 封板之 6 份非課本傳統寫法與故意埋錯測試檔上，達成跨層根因命中率 ≥ 90%、非法八進位幻覺率 0%、無效跳轉按鈕率 0%、16GB Mac mini 首字延遲（TTFT）< 2 秒。
