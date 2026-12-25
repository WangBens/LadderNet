# Antigravity 開發紅線與工程紀律（AGENT_RULES）

本文件為本專案最高優先權之開發規範。任何程式碼實作、重構與測試皆須嚴格遵守以下紅線。

## 1. 開發階段紀律（嚴禁越級開發）
- **Phase 1 嚴禁撰寫任何 UI**：在 `packages/core-wiring` 與 `packages/core-plc` 的所有 Vitest 單元測試與跨層整合測試全部綠燈通過前，禁止建立 `apps/web`、React 元件、CSS 或任何瀏覽器 DOM 依賴。
- **純淨核心原則**：`packages/core-*` 必須能在 Node.js（無瀏覽器環境）與 Browser 雙環境直接執行，禁止在核心套件中引用 `window`、`document`、`localStorage` 或 React API。
- **測試驅動驗收**：每完成一個模組或指令群組，必須立即執行 `vitest run` 確認 100% 通過，不得跳過測試直接進下一階段。

## 2. 工業控制領域鐵則（防幻覺紅線）
1. **三菱 FX 八進位定址鐵則**：
   - 輸入 `X` 與輸出 `Y` **嚴格採八進位**（`X0–X7`, `X10–X17`, `X20–X27`, `X30–X37`，`Y` 同理）。
   - **絕對禁止出現 `X8`, `X9`, `Y8`, `Y9` 等非法八進位編號**。Netlist 驗證器、AST 編譯器與虛擬機皆須強制校驗，遇非法位址必須拋出明確錯誤。
   - 內部元件 `M`, `T`, `C`, `S`, `D` 採十進位；十進位常數在文字 DSL 中以 `K` 開頭（如 `K50`）。
2. **三層解耦不可破壞**：
   - **實體面板層（Plant / Testbench）** 只認實體器具名稱（如 `PB1`, `PB2`, `EMS`, `MC1`, `PL1`, `BZ`），嚴禁在 Testbench 或物理模型中寫死 `X0`、`Y0`。
   - **動態接線層（Wiring）** 透過 Graphology 計算實體開關與電源迴路，將結果映射為 `X` 狀態，並將 `Y` 狀態映射為實體負載狀態。
   - **PLC 邏輯層（VM）** 只讀寫自身記憶體（`X/Y/M/T/C/S`），不感知外部實體元件種類。
3. **禁止自由畫線階梯圖**：
   - 階梯圖資料結構強制採用結構化樹狀 AST（`SERIES` / `PARALLEL` 巢狀節點），從結構層面杜絕懸空接點、孤立線圈與訊號回頭線。
4. **確定性模擬與時間推進**：
   - 虛擬機單步掃描函式必須接收外部傳入的 `dtMs: number`（Delta Time），**禁止在 VM 內部直接呼叫 `Date.now()`、`performance.now()` 或 `setInterval`**。
   - Headless 批改模式強制鎖定固定步長 `dtMs = 20`，確保每次測試結果完全可重現。
5. **經典階梯圖快捷鍵基準（Phase 2 前端適用）**：
   - 嚴格採用 `SPEC.md` 定義之 GX Works2 傳統階梯圖快捷鍵（方向鍵、`F5`、`F6`、`F7`、`F8`、`Shift+F5`、`Shift+F6`、`Delete`、`Ctrl+Z`），不可混用結構化工程的自由劃線模式（如 `Ctrl+B`、`Ctrl+L`）。

## 3. Monorepo 目錄結構規範
```text
plc-01300-platform/
├── docs/
│   ├── SPEC.md
│   ├── AGENT_RULES.md
│   └── ISA_AND_CONTRACTS.md
├── packages/
│   ├── core-wiring/          # [Phase 1] Netlist 型別、Graphology 電路求解、Sink/Source 與短路偵測
│   ├── core-plc/             # [Phase 1] LadderAST、AST->PLC-DSL 編譯器、堆疊式三階段掃描 VM
│   ├── core-plant/           # [Phase 2] 共用物理元件與閉迴路回饋模型
│   ├── core-grader/          # [Phase 2] Headless Testbench 引擎與雙軌評分器
│   └── core-slicer/          # [Phase 3] 反向靜態程式切片器
├── data/
│   └── questions/            # [Phase 2+] 工乙 01300 第 1~6 題設定與 Testbench JSON
└── apps/
    └── web/                  # [Phase 2] React + TypeScript + Vite 前端
```

## 4. 程式碼品質與交付標準
- 全面開啟 TypeScript `strict: true`，禁止使用 `any`。
- 所有跨層資料契約（`Netlist`、`LadderProgram`、`PlcInstruction`、`Testbench`、`FailureReportItem`）一律以 `docs/ISA_AND_CONTRACTS.md` 定義為唯一標準，並須保持純 JSON 可序列化。
- 每個 Phase 開始寫程式前，先提出簡明實作計畫（Implementation Plan），再執行實作與測試。