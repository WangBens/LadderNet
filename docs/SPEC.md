# 台灣工業配線乙級（01300）PLC 模擬與 AI 除錯平台 — 系統架構與標準規格書

| 項目 | 規格內容 |
| :--- | :--- |
| **文件版本** | v1.0（MVP 基準架構規格） |
| **專案定位** | 瀏覽器端全棧工業控制練習平台（支援自由 I/O 接線、結構化階梯圖編寫、即時物理動畫模擬、黑箱自動批改與跨層 AI 除錯教學） |
| **目標題庫** | 勞動部勞動力發展署 01300 工業配線乙級技術士術科（2019 年修訂版 6 題） |
| **鎖定指令體系** | 三菱電機（Mitsubishi）FX 系列 PLC 邏輯與八進位定址（X0–X37、Y0–Y37） |
| **核心技術特色** | 實體面板／動態接線／PLC 虛擬機三層解耦、自訂迷你語言（PLC-DSL）與堆疊式虛擬機、確定性批改結合 AI 跨層除錯 |

> **契約權威性說明**：本文件定義系統總體架構與功能範疇；所有 TypeScript 介面型別、電路求解細則與指令堆疊語意，一律以 `docs/ISA_AND_CONTRACTS.md` 為準，開發紅線以 `docs/AGENT_RULES.md` 為準。

---

## 1. 專案背景、目標與範疇界定

### 1.1 解決痛點
台灣準備工業配線乙級的考生（高職電機／控制科學生與自學者）長期受限於實體器具盤、PLC 主機與實習場地限制，且既有練習軟體多將「外部接線」與「內部程式」分離，缺乏現代化、可於瀏覽器即時驗證「接線＋程式＋動作」的互動式教學環境。

### 1.2 核心設計目標
1. **允許自由接線與多元解法**：不綁定固定 I/O 編號或單一標準程式碼，支援使用者自行規劃外部按鈕常開／常閉（NO/NC）接法與程式寫法。
2. **確定性執行與精準驗收**：掃描邏輯、電路連通與自動批改完全由確定性程式碼執行，避免語言模型直接推演狀態機產生邏輯幻覺。
3. **跨層 AI 助教除錯**：AI 同時讀取「外部接線網表（Netlist）」、「內部指令表（PLC-DSL）」與「自動批改失敗日誌」，精準定位跨層錯誤（如外部接 NC 但程式誤用常閉接點），並以台灣技檢術語提供引導式修改建議。

### 1.3 專案範疇（Scope & Boundaries）

| 類別 | MVP v1.0 納入範圍 | 後續版本擴充預留（v2.0+） |
| :--- | :--- | :--- |
| **PLC 語法** | 基本接點、線圈、SET/RST、計時器 T、計數器 C、脈波 PLS/PLF、延伸指令（MPS/MRD/MPP、LDP/LDF/ANDP/ANDF/ORP/ORF、INV、ALTP、ZRST）與**三菱 FX 步進階梯圖（`STL S0–S599` / `RET`）**（詳見 `ISA_AND_CONTRACTS.md`） | 台達／歐姆龍十進位定址對照層、比較與數值資料暫存器（`D`）運算 |
| **電路模擬** | DC 24V 控制迴路連通性（24V+、0V、S/S、COM、NO/NC、Sink/Source 極性與短路偵測） | 三相 220V 主線路與類比電壓／電流物理模擬（參考 Falstad CircuitJS1） |
| **題庫範圍** | 工乙 2019 年修訂版完整 6 題之動作規範、器具配置與異常測試情境 | 工業配線丙級、機電整合或自訂題目編輯器 |

---

## 2. 系統總體架構

系統採用**單一資料來源（Single Source of Truth）與三層解耦架構**，將「使用者操作」、「確定性模擬引擎」與「AI 語意診斷」明確分離。

### 2.1 三層解耦架構（Decoupled Simulation Layers）
1. **實體面板層（Physical Plant Layer）**：代表考場上的實體按鈕（PB1、PB2、EMS）、極限開關（LS1、LS2）、積熱電驛（TH1–TH3）、電磁接觸器（MC1–MC3）與指示燈（PL1–PL5、BZ）。自動批改引擎與機台動畫只與這一層互動，不直接存取 PLC 內部的 X/Y 編號。
2. **動態接線層（Dynamic Netlist Layer）**：記錄使用者在接線盤上拉出的所有導線，形成一張無向連通圖（Graph）。當實體按鈕被觸發時，此層即時計算電源迴路並更新對應的 PLC 輸入點（X）；當 PLC 輸出點（Y）導通時，此層計算輸出迴路以驅動對應的實體負載。
3. **PLC 邏輯層（DSL & Stack-based VM Layer）**：將階梯圖編輯器的邏輯樹（AST）編譯為自訂迷你語言（PLC-DSL）指令陣列，由虛擬機嚴格依照三階段掃描週期執行。

### 2.2 核心資料流（End-to-End Data Flow）
1. **編輯階段**：使用者於前端完成「I/O 拉線（產出 Netlist JSON）」與「階梯圖撰寫（產出 Ladder AST JSON）」。
2. **編譯階段**：編譯器將 Ladder AST 轉譯為標準化 PLC-DSL 指令清單（供虛擬機執行，同時作為 AI 可讀的文字輸入）。
3. **即時模擬階段**：瀏覽器迴圈驅動「實體輸入 → Netlist 導通計算 → PLC VM 掃描 → Netlist 負載計算 → SVG 機台動畫 → 機構定位回饋至感測器／極限開關」，形成閉迴路。
4. **自動批改階段**：按下檢查後，無頭（Headless）測試引擎載入該題 Testbench JSON，以虛擬時間加速執行所有正常與異常操作序列，產出結構化錯誤日誌（Failure Report）。
5. **AI 除錯階段**：程式切片器（Slicer）依據失敗日誌萃取相關階梯圖行數與接線對照，連同題目規範送往 AI 模型推論，回傳白話教學與修復方向。

---

## 3. 核心功能模組詳細規格

### 3.1 模組一：三關卡全連通與標準電氣符號直連配線系統（Netlist Wiring Engine，Phase 2.7 / 2.8 / 2.9 / 2.10）
- **三關卡全連通推進流程**：頂部提供 **`關卡 1：外部接線` → `關卡 2：撰寫階梯圖` → `關卡 3：機台模擬與自動批改`** 三階段 Stepper。預設從關卡 1 出發且鎖定關卡 2／3：通過 `validateWiringStage()`（10/10 含單一 AC 電源、外掛 PSU、`SR` 24VDC 極性、`Y/COM` 交直流域與線色審核）解鎖關卡 2；於全高專注編程區按下 `F4` 轉換成功（0 錯誤且程式非空，自動緊縮至最省空間排版）解鎖關卡 3；關卡 3 第 2 頁籤支援 `RUN` 監控與 `STOP` 停機直編（與關卡 2 雙向同步）。
- **四大固定主體常駐 ＋ 教科書級 `FX3G/3U MR (C0–C5)` 與全直式現場電氣符號（React Flow `connectionMode="loose"`）**：
  - 空白考場左側直接呈現附圖級盤內主體：**單一控制電源 `AC 220V (R1/T1)`**、直立藍框 **`DC 24V POWER`（左側 `L/N/G/24V/0V` 5 顆螺絲端子）**、**`Safety Relay TYPE XPS-AF`**（含上方紅色虛線「辦理單位已配妥」`CB1/CB2/EMO` 雙通道與 `20–23→S11–S22`、右側 `A1/A2`、下方 `13/14 [EMO IN]`、`23/24 [MC OUT]` 與短接 `S33–S39`），以及中央 **`FX 3G/3U MR PLC`**（上排 `+24V/0V/S/S/X0–X22`、下排深灰區隔 6 組輸出共用端 `C0 (Y0)`、`C1 (Y1)`、`C2 (Y2–Y3)`、`C3 (Y4–Y7)`、`C4 (Y10–Y13)`、`C5 (Y14–Y17)`）；
  - 支援**雙獨立直流域共存**：外掛 `DC 24V POWER` 專供 `XPS-AF (A1/A2)`，PLC `S/S + X` 可採課本隔離寫法（PLC 內部 `+24V/0V`）或全走外掛 PSU，兩直流域彼此隔離不可混接（嚴格偵測 `DC_SOURCE_CONFLICT` 與跨電源假導通）；同時支援直接從 `XPS-AF` 本體 `13/14`、`23/24` 拉線或放置直式遠端接點符號 `SR 13-14`/`SR 23-24`，與 `COS` 單腳／雙腳、`SR 23-24` 串接 `T1` 共同回線或 `R1` COM 側皆可過關。
- **交直流雙電源域與題目級 `QuestionWiringPowerSpec` 電路演算法（Graphology）**：
  - **異常防護偵測**：獨立求解 AC 220V、外掛 PSU DC 24V 與 PLC 內部 DC 24V 電源域；偵測 `SHORT_CIRCUIT`、`AC_SHORT_CIRCUIT`、`AC_DC_MIXED`、`DC_SOURCE_CONFLICT`（PLC 內部與外掛 PSU 並聯衝突）、`MISSING_PLC_AC_POWER`、`MISSING_PSU_AC_POWER`、`MISSING_SR_DC_POWER`（含反接極性偵測）與 `WIRE_COLOR_MISMATCH`，並依各題負載額定電源檢核 `Y/COM` 不可混接 AC 與 DC。
- **Netlist 匯出格式範例（對齊 `ISA_AND_CONTRACTS.md`）**：
```json
{
  "nodes": [
    { "id": "pwr_24v", "type": "POWER_POS" },
    { "id": "pwr_0v", "type": "POWER_GND" },
    { "id": "pb2_nc_a", "type": "CONTACT_PIN", "componentId": "PB2", "contactType": "NC", "pin": "A" },
    { "id": "pb2_nc_b", "type": "CONTACT_PIN", "componentId": "PB2", "contactType": "NC", "pin": "B" },
    { "id": "plc_ss", "type": "PLC_SS" },
    { "id": "plc_x1", "type": "PLC_IN", "address": "X1" }
  ],
  "edges": [
    { "id": "e1", "from": "pwr_24v", "to": "plc_ss" },
    { "id": "e2", "from": "plc_x1", "to": "pb2_nc_a" },
    { "id": "e3", "from": "pb2_nc_b", "to": "pwr_0v" }
  ]
}
```

### 3.2 模組二：GX Works2 風格 12 欄多格無縫階梯圖編輯器（Dual-Layer Structured Grid Editor，Phase 2.10）
- **雙層結構化規則（12 欄多格分詞渲染 ＋ 無縫畫布與多色 `STL` 邊框 ＋ 專屬 `Ctrl+F` 搜尋 ＋ F4 自動緊縮重排）**：前端採用 **12 欄**（頂部欄號 `1..12`，超寬自動擴欄）× 動態列數之 **GX Works2 無縫一整片點狀柵格工作表**，並依 GX Works2 真實方式以空白分詞每詞佔 1 格渲染應用指令（2 格：`[SET][S0]`、`[RST][M10]`、`[STL][S0]`；3 格：`[OUT][T0][K50]`、`[OUT][C0][K3]`、`[ZRST][M0][M20]`；底部呈現 `[END ]` 列，禁止於佔用格內誤放接點）；關卡 2 與關卡 3 共用同一編輯器（關卡 3 於 `STOP` 解鎖直編、`RUN` 鎖定監控電力流），並內建攔截瀏覽器預設之專屬 `Ctrl/Cmd + F` 搜尋列（支援軟元件、指令名與註解高亮跳轉）。
- **四種編輯與拉線方式**：
  1. **鍵盤指令直打（含省略指令名簡寫）＋ 即時預覽與自動補全（GX Works2 簡單工程手感）**：方向鍵移至任意游標格直接鍵入英文字母 `A–Z`，支援完整指令（`ld x0`、`or y0`、`ani x1`、`out y0`、`out t0 k10`、`out c0 k3`、`set m10`、`rst c0`、`zrst m0 m20`、`stl s0`、`ret`）與**免前綴簡寫**（單一 `x0`/`t0`/`c0`/`m0`/`m8013`/`s0` → 常開接點；單一 `y0` → 輸出線圈 `OUT Y0`；兩詞元 `t0 k50`/`c0 k3` → 計時／計數線圈；輸入「軟元件字首＋數字」時自動隱藏關鍵字補全避免誤搶 `Enter`，並於輸入框下方顯示即時預覽提示；非法八進位如 `x8`/`y9`/`y18` 仍保留原輸入並反白錯誤詞元提示修正）。
  2. **點放自動連線 ＋ 拖曳並聯分支**：選取符號點擊空白格自動補齊橫線；於既有接點或導線按住滑鼠往右下拖曳，即時預覽並建立縱線與並聯分支。
  3. **劃線筆與橡皮擦（滑鼠＋鍵盤）**：提供滑鼠 `Wire` 劃線筆與 `Erase` 橡皮擦工具模式，並支援鍵盤 `F9` / `Shift+F9` / `Ctrl+方向鍵` 連續畫線，以及 `Ctrl+F9` / `Ctrl+F10` / `Delete` 刪線。
  4. **傳統快捷鍵完整支援（嚴格 `e.preventDefault()` 防呆，禁用 `Alt+方向鍵`）**：

| 快捷鍵 | 功能說明 | 快捷鍵 | 功能說明 |
| :--- | :--- | :--- | :--- |
| `A–Z` 直接輸入 | 於游標正下方開啟 GX Works2 浮動指令條與自動補全 | 方向鍵 | 跨 Rung 移動 2D 柵格選取游標（底部常駐空白編輯階梯） |
| `F4` | 轉換／編譯（`gridToAst`，成功顯示 `Convert OK / 轉換完成` 並消灰底） | `F5` / `F6` | 開啟浮動指令條預填常開（`LD`/`AND`）／常閉（`LDI`/`ANI`） |
| `Shift + F5 / F6` | 開啟浮動指令條預填並聯常開（`OR`）／並聯常閉（`ORI`） | `F7` / `F8` | 預填輸出線圈（`OUT`）／展開全部應用指令清單（`SET/RST/OUT T/OUT C/PLS/PLF/ALTP/ZRST`） |
| `F9` / `Shift + F9` | 插入水平橫線 ／ 於游標左側插入垂直縱線 | `Ctrl + 方向鍵` | **拉線／收線雙向 Toggle**（橫線／左側縱線；有線收回、無線畫出；收線不補空列） |
| `Ctrl + F9 / F10` | 刪除水平橫線 ／ 刪除游標左側垂直縱線 | `Backspace` / `Delete` | 退格刪前一格並左移 ／ 刪當前格（空絡連貫退刪前一格） |
| `Ctrl + Z / Y` | 復原 ／ 重做（Zustand + Immer + zundo 50 步歷程） | | |

- **狀態管理**：使用 Zustand + Immer + zundo 管理不可變狀態樹（Immutable State），提供 Undo/Redo 與 JSON 匯入匯出。
- **AST 資料結構範例（對齊 `ISA_AND_CONTRACTS.md`）**：
```json
{
  "rungIndex": 1,
  "condition": {
    "type": "SERIES",
    "children": [
      {
        "type": "PARALLEL",
        "children": [
          { "type": "CONTACT_NO", "operand": "X0" },
          { "type": "CONTACT_NO", "operand": "Y0" }
        ]
      },
      { "type": "CONTACT_NC", "operand": "X1" }
    ]
  },
  "outputs": [
    {
      "output": { "type": "COIL_OUT", "operand": "Y0" }
    }
  ]
}
```

### 3.3 模組三：自訂迷你語言（PLC-DSL）與堆疊式虛擬機（VM）
AST 經深度優先走訪（DFS）後編譯為線性指令表（PLC-DSL），同時供虛擬機執行與 AI 讀取。
- **核心與延伸指令集**：涵蓋 16 個 MVP 核心指令（`LD/LDI`, `AND/ANI`, `OR/ORI`, `ANB/ORB`, `OUT`, `SET/RST`, `TMR`, `CNT`, `PLS/PLF`, `END`）及編譯器與工乙實戰延伸指令（`MPS/MRD/MPP`, `LDP/LDF/ANDP/ANDF/ORP/ORF`, `INV`, `ALTP`, `ZRST`），完整堆疊語意詳見 `docs/ISA_AND_CONTRACTS.md`。
- **嚴格三階段掃描**：1. 輸入取樣（複製至 `X` 快照並更新 `M8000/M8002/M8003/M8011–M8014`） → 2. 由上而下逐行執行指令（支援雙線圈後蓋前與 `MPS/MRD/MPP` 11 層堆疊） → 3. 輸出刷新（將 `Y` 寫回動態接線層）。
- **高精度時間累計（Delta Time）**：即時模擬模式由外層使用 `performance.now()` 計算幀間時間差 `dtMs` 傳入 VM；Headless 批改模式強制鎖定固定步長 `dtMs = 20` 進行確定性演算。
- **記憶體配置**：`X0–X37`（八進位）、`Y0–Y37`（八進位）、`M0–M1023`（`M500–M1023` 停電保持，含特殊繼電器 `M8000`/`M8002`/`M8003`/`M8011–M8014`/`M8029`/`M8340–M8359`/`M8411`）、`S0–S599`（`S500–S599` 停電保持，支援並行雙步進與 `ZRST S10 S500`）、`T0–T199`（100ms 通用）、`T200–T245`（10ms 通用）、`T246–T249`（1ms 積算）、`T250–T255`（100ms 積算）、`C0–C199`（`C100–C199` 停電保持，達值鎖定、`K0` 同 `K1`、同掃描 `RST`/`ZRST` 封鎖）＋ `C253`（32-bit 停電保持高速計數器）、`D0–D599`（`D200–D511` 停電保持，含特殊暫存器 `D8013–D8019`/`D8340–D8351`/`D8400–D8421`）與 `Z0–Z7`。

### 3.4 模組四：考題 1:1 擬真機台操作盤與物理回饋引擎（Phase 2.8.5 升級）
- **考題 1:1 雙區擬真硬體操作盤＋三段輸送帶 SVG**：
  - **控制箱門面操作板（嚴格對齊官方 60mm / 100mm 配置尺寸與台灣半圓底銘牌盾框）**：頂部置中指針式 AC 0–300V 電壓表 `VM` 與四段旋鈕 `VS`；上排 60mm 等距 `PL1–PL5`（同心圓菲涅耳燈罩、支援 1Hz 閃爍與交互閃爍）＋百葉孔蜂鳴器 `BZ`（視覺區分恆響／1Hz 斷續響）；下排 100mm 等距 `COS`（旋轉旋鈕）、`PB1`/`PB2`（黃色金屬外環立體自復押扣，具 `setPointerCapture` 防卡鍵）與 `PB6 (EMO)`（黃底座＋紅凸面旋轉釋放蘑菇頭）。
  - **盤內 DIN 鋁軌器具板**：上軌擬真撥桿斷路器 `NFB`/`CB1`/`CB2` 與安全電驛模組 `SR`（LED 燈號）；下軌垂直組合 `MC1/TH1`～`MC3/TH3`（機械吸合視窗＋紅 `TEST` 跳脫／藍 `RESET` 復歸鈕）。
  - **致動與機構元件**：正逆轉馬達、輸送帶／滑塊（依速度與時間線性位移）、液位槽與近接開關（動態水位）、安全電驛模組、緩啟動器（SMC）與變頻器（INV）。
- **物理閉迴路回饋**：機構元件追蹤物理狀態（例如滑塊位置 `pos` 介於 0 至 100，或水位高度），到達觸發區間時自動變更實體極限開關／近接開關狀態，交由接線層回傳至 PLC 輸入端。

### 3.5 模組五：黑箱時序自動批改引擎（Headless Testbench）
- **批改邏輯**：依據勞動部 01300 官方評分標準（區分 `PRIMARY` 主要功能與 `SECONDARY` 次要功能）與考場異常測試情境，每題定義標準 Testbench JSON，包含正常操作、互鎖衝突、急停中斷、過載跳脫復歸與安全電驛測試。
- **毫秒級加速驗收**：交卷後於背景啟動無頭 VM 實例，以 `dtMs = 20` 連續推進虛擬時間，於數十毫秒內完成數十秒的時序檢核（含指示燈恆亮與 1Hz 閃爍邊緣計數），輸出結構化 `FailureReport`。

### 3.6 模組六：跨層 AI 除錯助教與模型訓練管線（Phase 3）
1. **反向程式切片（`packages/core-slicer`，零 DOM 依賴）**：依據 `FailureReport` 中出錯的實體元件 → 以 `extractIoMapping(netlist)` 反查對應 PLC 輸出 `Y`（遇 `PL1–PL3` 串接 `MC` 輔點時一併連動納入對應 `MC` 線圈輸出）→ 遞迴擷取直接／間接影響該 `Y` 之階梯圖行數（原生支援 `ZRST` 區間展開與 `STL`/`RET` 步進區間，並以 `maxStlHops` 上限防止循環步進圖膨脹）與相關輸入接線摘要，產出精簡切片與純 TS 64-bit FNV-1a 指紋 `sliceHash`。
2. **前端 BYOK 跨層除錯面板（`apps/web`）**：支援 **OpenAI 相容 API**、**Google Gemini API**（採 `x-goog-api-key` Header）與 **本機 Ollama**，API Key 與設定僅存於瀏覽器 `localStorage`（絕不寫入程式碼或 repo）；透明顯示官方 01300 靜態 RAG 片段、外部接線摘要與精簡 PLC-DSL 切片，支援 `(questionId + failCode + sliceHash)` 本機快取、離線靜態跨層提示降級（含 `NC` 接線配 `ANI` 雙重反轉偵測與 Ollama CORS 排查指引）與一鍵複製完整 Prompt。
3. **合成錯題資料集與 LoRA 微調管線（`ai-pipeline/`）**：以第 1 題「傳統型」與「步進 `STL`」雙黃金程式及自由接線變體為種子 → Python 腳本（支援 `--seed` 可重現）系統性注入 12 大類常見考生錯誤 → 透過 Node Headless CLI（支援 `--batch` NDJSON 串流）產出真實 `FailureReport` ＋ `DebugSlice` ＋ LoRA 就緒之 `promptMessages`，先產出 ≥ 500 筆驗證語料（大型 `.jsonl` 納入 `.gitignore`，僅留精選樣本入庫），供 Phase 4 擴展至全 6 題並以 `MLX-LM` / `Unsloth` 微調。

---

## 4. 技術棧選型總表

| 系統層級 | 選用技術 / 資源 | 核心職責與用途 |
| :--- | :--- | :--- |
| **核心引擎與測試** | TypeScript (strict) + Vitest | 強型別編譯器、雙環境（Node/Browser）虛擬機與自動化單元測試 |
| **前端主框架** | React + TypeScript + Vite | 網頁主體與互動工作區 |
| **狀態管理** | Zustand + Immer + zundo | 管理階梯圖 AST 狀態樹，提供 50 步 Undo/Redo 機制 |
| **外部接線介面** | React Flow (`@xyflow/react`) | 實作端子台與器具自由拉線，輸出標準化 Netlist JSON |
| **電路連通演算** | Graphology | 基於無向圖執行 BFS/DFS，判定電源迴路導通、極性與短路 |
| **動畫與視覺元件** | SVG + GSAP / Framer Motion + Tabler Icons | 共用工業元件庫（燈號、馬達、輸送帶、液位）與編輯器圖示 |
| **AI 微調與推論** | Qwen2.5-Coder-7B / Qwen3、MLX-LM / Unsloth、Ollama / vLLM | 基底模型、LoRA 領域微調與 API 推論部署 |

---

## 5. 分階段開發里程碑（Roadmap）

### Phase 1：底層雙引擎核心驗證（無 UI 階段）
- **目標**：以純 TypeScript 完成 `packages/core-wiring` 與 `packages/core-plc`。
- **驗收標準**：
  1. 通過全部底層單元測試（短路偵測、Sink/Source 極性、八進位校驗、自保持、雙線圈、PLS/PLF、TMR 斷電歸零、CNT 上升沿、M8013 1Hz 方波、MPS/MRD/MPP 多分支輸出）。
  2. 能在純終端機透過修改 Netlist JSON（例如將啟動按鈕從 `X0` 改接 `X5`、停止按鈕由 `NO` 改接 `NC` 並調整程式），驗證同一套實體面板測試腳本仍可正確判定成敗。

### Phase 2：單題完整 MVP 閉環（以工乙第 1 題為基準）
- **目標**：完成 `core-plant`、`core-grader` 與前端網頁整合，打通「拉線 → 寫程式 → 看動畫 → 自動批改」全流程。
- **驗收標準**：React Flow 接線盤短路警示、結構化階梯圖編輯器 8 個核心快捷鍵與 RUN 監控高亮、第 1 題共用 SVG 元件與閉迴路動畫、第 1 題 Headless Testbench 於 1 秒內跑完所有官方測項。

### Phase 3：跨層 AI 除錯整合與資料集建置
- **目標**：實作 `core-slicer` 程式切片器、跨層 AI 除錯介面與 Python 合成錯題變異管線，針對已完成題目產出至少 500 筆經驗證語料。

### Phase 4：全 6 題擴充、模型微調與上線部署
- **目標**：以元件庫補齊工乙第 2～6 題物理模型與官方 Testbench，擴充全題庫訓練集並完成 LoRA 微調、請求佇列、每日配額與切片指紋快取部署。