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
   - **動態接線層（Wiring）** 透過 Graphology 獨立求解 DC 24V 與 AC 220V 雙電源域（嚴格隔離 `PLC_AC_L`/`N`/`G` 阻抗與 `SR` 各乾接點、偵測交直流短路／混接與串聯中段線色誤用），將結果映射為 `X` 狀態，並將 `Y` 狀態映射為實體負載狀態。
   - **PLC 邏輯層（VM）** 只讀寫自身記憶體（`X/Y/M/T/C/S`），不感知外部實體元件種類。
3. **雙層結構化階梯圖規範（GX Works2 2D 柵格 ＋ 嚴格 AST 防線 ＋ F4 自動壓縮）**：
   - 前端提供 GX Works2 風格 2D 柵格拉線畫布（`LadderGridProgram`，含 `cells`、`hWires`、`vWires` 及步進 `[STL S0–S599]` / `[RET]`），任何編輯結果進入 `PlcVM` 前，**必須經由 `F4` 轉換（`gridToAst()`）通過嚴格串並聯圖論驗證並轉譯為標準樹狀 AST（`SERIES` / `PARALLEL`）**。
   - 遇懸空接點、斷路、孤立線圈、死胡同線尾、完全孤立的封閉導線框、短接接點、回頭線環路、非串並聯橋接或缺少 `RET`（`MISSING_RET`），一律於 `F4` 轉換階段攔截並回傳結構化 `GridCompileError[]`；僅允許位於有效 `LEFT_RAIL -> Output` 連通分量內的同電位冗餘空導線繞路於 `F4` 轉換時自動化簡壓縮為最省空間排版（並納入 `zundo` 50 步復原歷程）。
   - 三關卡切換保護：處於關卡 3 `RUN` 狀態切回關卡 1 或 2 時須自動 `STOP` 模擬；切入關卡 3 或啟動模擬／交卷前須自動複驗外部接線與階梯圖 `F4` 轉換。
4. **確定性模擬與時間推進**：
   - 虛擬機單步掃描函式必須接收外部傳入的 `dtMs: number`（Delta Time），**禁止在 VM 內部直接呼叫 `Date.now()`、`performance.now()` 或 `setInterval`**。
   - Headless 批改模式強制鎖定固定步長 `dtMs = 20`，確保每次測試結果完全可重現。
5. **經典階梯圖快捷鍵、無縫工作表與指令直打基準（Phase 2 / 2.5 / 2.6 / 2.7 / 2.8.5 前端適用）**：
   - 嚴格採用 `SPEC.md` 定義之 GX Works2 傳統階梯圖快捷鍵：方向鍵移游標（跨 Rung 移動）、`F4`（轉換編譯）、`F5`（常開）、`F6`（常閉）、`Shift+F5`/`Shift+F6`（並聯常開／常閉）、`F7`（輸出線圈）、`F8`（應用指令）、`F9`（畫橫線）、`Shift+F9`（游標左側畫縱線）、`Ctrl+方向鍵`（**拉線／收線雙向 Toggle**：有線即收回、無線即畫出；`col === 0` 左母線忽略且收線不新增空列）、`Ctrl+F9`（刪橫線）、`Ctrl+F10`（刪左側縱線）、`Backspace`（退格刪除前一格並左移游標，於非輸入框須 `e.preventDefault()`）、`Delete`（刪除游標格；若游標格已空且 `col > 0` 則連貫退刪前一格）、`Ctrl+Z`/`Ctrl+Y`。
   - **鍵盤指令直打與省略指令名簡寫模式（Phase 2.6 / 2.8.5）**：焦點於編輯器內且無 `Ctrl`/`Alt`/`Meta` 修飾鍵時，直接輸入英文字母 `A–Z` 立即於游標格正下方開啟統一浮動指令條與即時預覽／自動補全下拉選單；支援完整指令（含 `OUT T0 K50`、`OUT C0 K3`、`STL S0`、`RET`）與**軟元件簡寫**（單一 `x0`/`t0`/`c0`/`m0`/`m8013`/`s0` → 常開接點、單一 `y0` → 輸出線圈 `OUT Y0`、兩詞元 `t0 k50`/`c0 k3` → 計時／計數線圈）。輸入「軟元件字首＋數字」時須自動隱藏關鍵字補全避免誤搶 `Enter`；`Tab` 固定補全建議項，`Enter` 須防中文輸入法（IME `isComposing`）誤觸；非法八進位（如 `x8`/`y9`/`y18`）保留原輸入並反白出錯詞元。
   - **無縫 12 欄多格畫布、專屬 `Ctrl+F` 搜尋與關卡 3 停機直編（Phase 2.10）**：階梯圖渲染為 12 欄（含 `1..12` 欄號列與 `[END ]` 列）無卡片縫隙之 GX Works2 工作表，2–3 詞元指令跨欄顯示並禁止於佔用格內重疊放置接點；`Ctrl/Cmd + F` 須 `e.preventDefault()` 攔截瀏覽器搜尋並啟用頁內搜尋列；關卡 3 於 `STOP` 解鎖直編且與關卡 2 雙向同步，`RUN` 中鎖定編輯顯示即時電力流。
   - 不可混用結構化工程自動劃線（如 `Ctrl+B`、`Ctrl+L`），亦**禁止使用 `Alt+方向鍵`**（避免誤觸瀏覽器上一頁／下一頁）。對 `F4`–`F10`（含 `Shift`/`Ctrl`）、`Ctrl+方向鍵` 與 `Backspace` 須全面呼叫 `e.preventDefault()`，並於工具列提供對應可點擊按鈕。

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
- 所有跨層資料契約（`Netlist`、`LadderProgram`、`PlcInstruction`、`Testbench`、`FailureReportItem`、`DebugSlice`）一律以 `docs/ISA_AND_CONTRACTS.md` 定義為唯一標準，並須保持純 JSON 可序列化。
- 嚴禁將任何 LLM API Key、Token 或超大型合成資料檔（`ai-pipeline/output/*.jsonl`）寫入程式碼或提交至 Git 儲存庫；前端 BYOK 金鑰僅可儲存於使用者本機瀏覽器 `localStorage`。
- 每個 Phase 開始寫程式前，先提出簡明實作計畫（Implementation Plan），再執行實作與測試。