<div align="center">

<img src="./docs/assets/laddernet-pixel-banner.svg" alt="LadderNet Pixel Banner" width="100%" />

<br />

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-0ea5e9?style=for-the-badge&logo=githubpages&logoColor=white)](https://wangbens.github.io/LadderNet/)
[![CI Status](https://github.com/WangBens/LadderNet/actions/workflows/ci.yml/badge.svg?style=for-the-badge)](https://github.com/WangBens/LadderNet/actions/workflows/ci.yml)
[![Deploy Pages](https://github.com/WangBens/LadderNet/actions/workflows/deploy-pages.yml/badge.svg?style=for-the-badge)](https://github.com/WangBens/LadderNet/actions/workflows/deploy-pages.yml)
[![Tests](https://img.shields.io/badge/Vitest-321%20Passed%20(59%20Suites)-22c55e?style=for-the-badge&logo=vitest&logoColor=white)](#測試與品質保證)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict%20%7C%20Zero%20any-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](#架構設計與核心原則)
[![Zero Backend](https://img.shields.io/badge/Architecture-100%25%20Client--Side-facc15?style=for-the-badge&logo=vite&logoColor=black)](#系統架構)
[![License: MIT](https://img.shields.io/badge/License-MIT-a855f7?style=for-the-badge)](./LICENSE)

<br />

**⚡ 免安裝、免伺服器、開瀏覽器就能練「題庫大廳 → 動作導覽 → 外部接線 → 7 吋 HMI 設計 → 寫階梯圖 → 1:1 擬真電盤模擬 → 官方全項自動批改 → 跨層 AI 除錯」的開源工業控制訓練平台 ⚡**

[🚀 立即線上體驗](https://wangbens.github.io/LadderNet/) · [📐 系統架構](#系統架構) · [🧠 核心演算法全公開](#核心引擎與演算法詳解) · [🤖 AI 切片與錯題管線](#ai-除錯與合成錯題管線-ai-pipeline) · [🛠️ 本機開發指南](#快速開始本機開發)

</div>

---

## 📖 專案簡介與痛點解決

準備台灣勞動部 **「01300 工業配線乙級技術士（第一站：低壓控制與 PLC）」** 時，考生與教學現場長期面臨四個痛點：

1. **硬體與軟體脫節**：在電腦模擬器寫好階梯圖，卻無法驗證外部接線（例如 `PB1` / `TH1–TH3` 接常開或常閉、安全電驛 `XPS-AF` 硬體切斷、`PL1–PL3` 串接 `MC` 輔助接點、交流黃線／直流藍線規範）是否與程式邏輯匹配。
2. **固定 I/O 位址迷思**：真實考場允許考生**自由配置 PLC `X`/`Y` 位址與輸入極性（Sink 漏型 / Source 源型）**，傳統測驗工具常寫死 `X0 = PB1` 導致自由配線無法評分。
3. **黑箱驗收耗時**：以第 1 題「自動啟閉控制（三段輸送帶）」為例，官方評分表橫跨 **壹～拾壹共 11 大項、總計 256.5 秒時序動作**，還包含 **1Hz 閃爍、180° 反相交互閃爍、急停積算計時延續、安全電驛備援性檢查**，人工逐項測試耗時費力。
4. **除錯缺乏跨層視角**：當 `M1` 不轉或 `PL4` 亂閃時，問題可能出在「外部接 NC，程式又寫常閉 `LDI`/`ANI` 造成雙重反轉」，傳統除錯只看程式根本找不出原因。

**LadderNet** 完整開源了一套 **100% 運行於瀏覽器的工業級閉迴路模擬與自動評測架構**，以五個零 DOM 依賴的純 TypeScript 核心引擎，將真實電氣拓樸、三菱 FX3G/FX3U 掃描語意、物理機台模型、確定性黑箱評分與反向靜態程式切片整合在同一個開源 Monorepo 中。

---

## ✨ 題庫大廳與多階段互動學習閉環

網站開機即進入 **「01300 工業配線乙級 · 題庫大廳」**，已 **100% 完整開放第一站低壓全部 6 道檢定試題**：**第 1 題「自動啟閉控制（4 關卡）」**、**第 2 題「兩部抽水機控制（含 7 吋 HMI · 5 關卡）」**、**第 3 題「多段行程教導運轉定位與顯示控制（FX3U-32MT + 士林 SDE-010A2 + 內建雙頁 HMI · 4 關卡）」**、**第 4 題「粉料秤重控制系統（FX3U-32MR 混壓 + 永宏 FBs-1HLC5 CH2 RS-485 + 4 位 BCD 指撥 DSW + 圖 4-7 內建 HMI · 4 關卡）」**、**第 5 題「自動門開閉控制（FX3U-32MR 免外掛 PSU + 2a2b 正反轉外部常閉互鎖 + PL1/PL2 經 MC + 紅外線活體防夾 PH + §6.4/§6.5 · 4 關卡）」** 與 **第 6 題「污水池排放控制（FX3U-32MR + 使用者可選 PNP／NPN 3 線近接 PXS1–6 + 緩啟動器 SMC 3s 旁路 + 變頻器 INV 40%/100% 無壓乾接點 + M8034 停機與並進分歧 · 4 關卡）」**！每題皆按題按關卡 Code Splitting 動態拆包並獨立自動存檔於本機 `localStorage`（`laddernet:workspace:v1:<questionId>`），重整或切題零遺失：

| 關卡 | 功能模組 | 核心能力與亮點 |
| :---: | :--- | :--- |
| **關卡 0** | **🧭 題目動作導覽與工廠實務** | 獨立黃金沙盒（覆蓋 Q1–Q6 全部 6 題），零污染練習進度；支援 **互動步驟教學**（動作前自動暫停、發光框選目標元件、點擊即刻 LIVE 續跑、右側單步對照官方評分表與「工廠為什麼這樣設計？」）與 **自由探索模式**（含官方全項評分總覽、`Space` 定格與 `1x/2x/4x` 倍速）。 |
| **關卡 1** | **🔌 外部接線盤（電氣符號 CAD）** | 擬真 **FX3G/3U MR（`C0–C5`）**、**FX3U-32MT 電晶體汲極（`COM1–COM3`）**、**FX3U-32MR 混壓通訊型（`COM1–COM4` ＋ 右側 CH2 RS-485）** 與 **FX3U-32MR 純繼電器型（免外掛 PSU，Q6 支援 `COM4` 低壓乾接點藍端＋可選 `PNP 源型 / NPN 漏型` 模式切換）**、**`DC 24V POWER`**、**`XPS-AF` 安全電驛（Q1）** / **7 吋 `HMI` 電源座（Q2–Q4）** / **士林 `SDE-010A2` 伺服驅動器（Q3）** / **永宏 `FBs-1HLC5` 秤重模組與 `DSW` 指撥模組（Q4）** / **緩啟動器 `SMC` 與變頻器 `INV`（Q6）**；支援 **AC 220V 黃線 / DC 24V 藍線**、3 線式 `PXS1–PXS6` 近接符號、硬體避讓、`14px` 異電位分軌、`6px` 圓弧跳線、同電位 MST 共用母線與三態外部接線審核（Q1–Q6 9～10 項）。 |
| **關卡 2 (Q2)** | **🖥️ 7 吋全彩 HMI 視覺設計器** | 第 2 題專屬 800×480 等比縮放觸控畫面設計器，支援課本 2-9 描圖參考線、10px 吸附拖曳與縮放、`zundo` 50 步復原、位元指示燈（`PL1–PL6`/`EMS`）、按鈕（`PB1`/`PB2`，嚴格限綁內部 `M` 區）、三段切換開關（`COS1` 支援 **脈衝計數器 `M3+C0`** 與 **3-Bit 直綁** 雙模式）、14 處文字與姓名崗位即時連動及 5 項官方合規審核。 |
| **關卡 2/3** | **🪜 GX Works2 12 欄階梯圖編輯器** | 無縫一整片工作表、**12 欄金屬漸層多詞元指令方塊**（含 4 格比較 `CMP`、5 格定位 `[DDRVA/DDRVI/DZRN]` 與 `[DSW]`、6 格通訊 `[ADPRW]`、`[OUT][M8034]`、`[SET][S0]`、`[STL][S0]`、`[OUT][T250][K50]`、`[ZRST]`）、**8 色循環 `STL` 連續左邊框**、**免指令前綴簡寫直打**（`x1`→常開、`y1`→線圈、`t250 k50`→積算計時器）、**實體軟元件中文註解開關**、`Ctrl+方向鍵` 拉收線、`F4` 自動壓縮、專屬頁內 `Ctrl+F` 搜尋、**跨題階梯圖 `.json` 無損匯出／匯入**與右側即時 I/O（及 HMI／伺服／RS-485／PNP-NPN 近接）對照表。 |
| **關卡 3/4** | **🏭 1:1 擬真電盤模擬、自動批改與 AI 除錯** | 共用擬真工業器具庫（`VS`/`AS`、`NFB`、`MC+TH`、`BZ`、`EMS`、`MPG`、`ThumbwheelSwitch`、`LoadCellVrKnob`）；完整支援 **Q1 三段輸送帶（11 大項）**、**Q2 蓄水池／雙泵／水塔與手撥雙球浮球（9 大項）**、**Q3 滾珠螺桿定位滑台＋圖三經典雙頁 HMI（9 大項 107 點）**、**Q4 粉料秤重＋圖 4-7 內建 HMI＋斷電 3s/10s（5 大項 55 點）**、**Q5 自動門＋門洞直點活體 `PH`＋共用 `TH 9A`（12 大項 101 點）** 與 **Q6 污水池雙泵官方架構放大動畫（上 `M1`＋`緩啟動器`／下 `M2`＋`變頻器`＋`PLC` 控制虛線＋`PXS1–6` 直式水位拉桿）與 1:1 門板（7 大項 69 點）**，全站雙視口單屏免捲動並附 **BYOK 跨層 AI 除錯助教**。 |

> 
> | 關卡 0：動作導覽與評分對照 | 關卡 1：課本級正交接線與 MST 共用母線 |
> | :---: | :---: |
> | ![Stage 0](./docs/assets/stage0-guide.png) | ![Stage 1](./docs/assets/stage1-wiring.png) |
> | 關卡 2：GX Works2 12 欄多色 STL 編輯器 | 關卡 3：1:1 操作箱模擬與考生語言批改 |
> | ![Stage 2](./docs/assets/stage2-ladder.png) | ![Stage 3](./docs/assets/stage3-sim.png) |
> 

---

## 🏗️ 系統架構

### 三層物理與邏輯完全解耦（Zero Hardcoded I/O）

LadderNet 的核心哲學是 **「絕不在任何物理引擎、批改器或測試腳本中寫死 `X`/`Y` 位址」**。任何合法的自由配線（例如把 `PB2` 改接 `X10`、改採 Sink 漏型或改接 `b` 接點）搭配對應正確的階梯圖，都能在同一個閉迴路系統下 100% 通過批改。

```mermaid
flowchart TB
    subgraph UI["apps/web (React + Vite + Zustand/Immer/zundo + React Flow · 按題拆包)"]
        LOB["題庫大廳 + 分題自動存檔<br/>QuestionLobby + localStorage"]
        S0["關卡 0：動作導覽<br/>ActionGuideView (Q1 – Q6)"]
        S1["關卡 1：外部接線 CAD<br/>WiringBoard + 14px 分軌/避障/跳線"]
        SHMI["關卡 2 (Q2)：7 吋 HMI 設計器<br/>HmiDesigner + HmiLiveScreen"]
        S2["關卡 2/3：12 欄階梯圖<br/>LadderEditor + 註解 + Ctrl+F + JSON 匯出/入"]
        S3["關卡 3/4：1:1 擬真電盤與批改<br/>Q1–Q6 PlantPanel + GraderPanel"]
    end

    subgraph CORE["Pure TypeScript Core Packages (Zero DOM · Zero any · Deterministic)"]
        CW["@laddernet/core-wiring<br/>雙電源域求解 · 伺服 CN1 / 光電<br/>CH2 RS-485 / DSW · 3線 PNP/NPN & INV 乾接點"]
        CP["@laddernet/core-plc<br/>FX3G/3U VM · 定位 DDRVA/DZRN · DSW/ADPRW<br/>M8034 輸出禁止 · 停電保持與 RTC · T250-T255"]
        CPL["@laddernet/core-plant<br/>Q1 輸送帶 · Q2 雙泵水塔 · Q3 伺服滑台<br/>Q4 粉料秤重 · Q5 自動門 · Q6 污水池 SMC/INV"]
        CG["@laddernet/core-grader<br/>20ms 閉迴路批改器<br/>Q1–Q6 全部 6 題官方黑箱評分"]
        CS["@laddernet/core-slicer<br/>跨層反向靜態切片器<br/>靜態錯誤提示 · FNV-1a 指紋"]
    end

    subgraph DATA["Question Plugins & AI Pipeline"]
        DQ["@laddernet/questions<br/>Q1–Q2 傳統/STL 雙解 · Q3–Q6 STL 黃金解<br/>Q6 PNP/NPN 雙網表 · Testbench"]
        AI["ai-pipeline/<br/>Node NDJSON Batch CLI<br/>Python 變異器 (550+ 驗證樣本)"]
    end

    LOB --> S0
    LOB --> S1
    S1 <--> CW
    SHMI <--> CP
    S2 <--> CP
    S3 <--> CG
    S3 <--> CS
    S0 --> CG
    CG --> CW
    CG --> CP
    CG --> CPL
    CS --> CW
    CS --> CP
    CG --> DQ
    AI --> CG
    AI --> CS
```

### 嚴格工程紀律（Pure Core Guarantee）

所有位於 `packages/*/src/**/*.ts` 的核心套件皆受自動化淨度稽核約束（`CorePurityHits = 0`）：
- **零 `any` 型別**（全工作區 `strict: true`）。
- **零瀏覽器 API**（嚴禁 `window`、`document`、`localStorage`、`React`）。
- **零真實時鐘依賴**（嚴禁 `Date.now()`、`performance.now()`、`setInterval`、`setTimeout`），所有時間推演一律由外部傳入確定性固定步長 `dtMs = 20`，確保 **瀏覽器即時模擬**、**Node.js Headless 批改** 與 **Python 批次資料集產出** 三端結果 100% 位元一致。

---

## 🧠 核心引擎與演算法詳解

### 1. `@laddernet/core-wiring` — 雙電源域圖論求解器與拓樸反推
- **雙電源域與三直流域隔離求解（`solver.ts`）**：
  - 使用 `graphology` 建立無向電氣拓樸圖，將 **AC 220V 域（`R1/L ↔ T1/N`）**、**PLC 內部 DC 24V 域（`+24V ↔ 0V`）** 與 **外掛 `DC 24V POWER`（`24V ↔ 0V`）** 嚴格分域進行 BFS 求解。
  - 完整防護跨電源假導通與 6 類硬體異常：`SHORT_CIRCUIT`（DC 短路）、`AC_SHORT_CIRCUIT`（AC 短路）、`AC_DC_MIXED`（交直流混接）、`DC_SOURCE_CONFLICT`（PLC 內部與外掛 PSU 並聯衝突）、`MISSING_PLC_AC_POWER`、`MISSING_PSU_AC_POWER`、`MISSING_SR_DC_POWER`（含 `XPS-AF A1/A2` 正負極性防反接）。
  - 單顆電磁接觸器（`MC`）支援泛化 **`2a2b` 獨立乾接點**，可同時承載 AC 燈號串聯（`MC1-a → PL1`）、AC 外部常閉互鎖與 DC 24V 狀態回授進 PLC `X` 端，零誤報混接。
  - 原生支援 **3 腳 SPDT 切換開關（`COS`：`COM / 1 / 2`）** 與 **512 筆狀態指紋快取**，單次批改求解加速超過 13 倍。
- **串聯中段線色驗證（`analyzeWireColors`）**：建立「所有開關與繼電器閉合、獨立乾接點絕緣」的電源域傳播圖，連靜態 OFF 狀態下暫時浮空的串聯中段導線（例如 `Y11 → MC1-a`）用錯藍／黃線色也能精準揪出。
- **無向圖 I/O 自動反推（`io-mapping.ts`）**：透過螺絲端子逐點分接穿透追蹤，自動識別 `S/S` 極性（Sink / Source）、各 `X` 點開關串接鏈、`C0–C5` 共用端歸屬與回線側 `SR 23-24` 保護狀態，驅動關卡 2/3 即時 I/O 對照表。

### 2. `@laddernet/core-plc` — 三菱 FX3G/FX3U 虛擬機與 12 欄 2D 柵格雙向編譯器
- **2D 柵格 5 階段編譯管線（`grid-to-ast.ts`）**：
  1. 靜態八進位位址與互斥校驗（嚴格攔截 `X8`/`X9`/`Y18` 等非法八進位並建議修正值）；
  2. Union-Find 等電位導線合併（放行合法連通分量內的 U 型冗餘空導線，並於 `F4` 自動壓縮回最省空間排版；同時攔截孤立導線框）；
  3. 完整拓樸防呆（精準定位 `DANGLING_CONTACT`、`DISCONNECTED_OUTPUT`、`MISSING_OUTPUT`、`DANGLING_WIRE`、`SHORTED_CONTACT`、`BACKFEED_LOOP`、`UNSUPPORTED_BRIDGE_TOPOLOGY`、`MISSING_RET`）；
  4. **Dominator 多輸出分叉點拆解** ＋ 子 DAG 串並聯約簡（支援多層嵌套分支如 `X0 → [Y0, X1 → [Y1, Y2]]`）；
  5. 編譯為標準三菱 PLC-DSL 指令流（`compiler.ts`）。
- **精準三菱 FX 掃描與步進語意（`vm.ts`）**：
  - 完整實作 **4 級計時器分級**：`T0–T199`（100ms 通用）、`T200–T245`（10ms 通用）、`T246–T249`（1ms 積算型）與 **`T250–T255`（100ms 斷電保持積算型）**；
  - 完整實作 **`CMP S1 S2 D`（4 格比較指令，依 `>`/`=`/`<` 驅動 `D`/`D+1`/`D+2`）** 與 **`STL S0–S599` / `RET`** 步進語意：支援並行雙步進（如課本 `S0 → SET S20 + SET S80`）、延遲復位（`pendingStlReset`）、異狀態重複線圈、離開 `STL` 區間之精準 Off-Cleanup（保留 `SET` 鎖存、`CNT` 計數值與積算計時器 `T246–T255`）；
  - 內建零 DOM **HMI 雙模式橋接引擎（`hmi-bridge.ts`）與合規檢核器（`hmi-validator.ts`）**，同時支援脈衝計數器（`COS1 → M3 → C0 + CMP`）與 3-Bit 直綁模式，以及真實 **`NFB OFF → ON` 冷重啟語意**（`powerOff()` 強制斷電全滅、`powerCycle()` 清除非保持軟元件、保留 `T246–T255` 並重觸發 `M8002`）。
- **GX Works2 直打解析器（`command-parser.ts`）**：支援標準指令與 **免前綴簡寫直打**（`x1` → 常開、`y1` → 輸出線圈、`t250 k50` → 積算計時器），含 IME 中文輸入保護與防補全搶鍵。

### 3. `@laddernet/core-plant` — 物理機台與安全電驛模型
- **第 1 題（`q1-plant.ts` ＋ `safety-relay.ts`）**：ISO 13849-1 Cat. 4 雙通道安全電驛（`XPS-AF` 備援切斷、`CB1`/`CB2`、`faultLatched` 鎖定與 `PB6` 同步復歸）與三段輸送帶（`M1 5s → M2 10s → M3 5s`、`PB1` 停料清零）。
- **第 2 題（`q2-plant.ts`）**：蓄水池（`COS2`）、雙抽水機（`#1`/`#2`、`MC1`/`MC2` 含 `CB1`/`CB2` 串接與外力強制吸合故障注入、`TH1`/`TH2`）、高架水塔水位物理模型與手撥雙球連桿浮球開關（`LS1U`/`LS1D` 物理水位約束）。
- **第 3 題（`q3-plant.ts`）**：滾珠螺桿線性滑台（`10 mm/rev`、`2000 pulse/rev`、`SDE-010A2` 伺服驅動器）、原點近點光電 `DOG`（Dark-ON）、左右極限光電 `LSL`/`LSR`（Light-ON NC）與 `MPG` 兩相高速手搖輪。
- **第 4 題（`q4-plant.ts`）**：粉料儲料桶四段料位（`LT1–LT3`）、下料馬達 `M1`/`MC1`、氣壓出料閘門 `MC2`/`LS-G`（`COS5`）、4 位 BCD 指撥開關 `DSW`、永宏 `FBs-1HLC5` CH2 RS-485 Modbus RTU 秤重從站（同時相容 2-Word 與 1-Word 讀法）與確定性虛擬 RTC 斷電記憶驗證。
- **第 5 題（`q5-plant.ts`）**：自動門皮帶傳動開度模型（全開 `LS1` / 全閉 `LS2`、`NFB OFF→ON` 斷電保留門位）、正反轉接觸器 `MC1`/`MC2`（含 `CB1`/`CB2` 串接斷線與外力強制吸合故障注入）、對照型紅外線活體防夾感測器 `PH` 與共用積熱電驛 `TH`（9A）。
- **第 6 題（`q6-plant.ts`）**：污水池連續液位（`0–100%`）與 6 階 3 線近接開關（`PXS1–PXS6`）、緩啟動器 `SMC`（3.0s 斜坡啟動與旁路接點 `SMC_BYPASS`）、變頻器 `INV`（40% `24 Hz` / 100% `60 Hz` 無壓乾接點控制）、獨立 `SMC_OL` / `INV_OL` 過載與保持型緊急停止 `PB6 (EMS)`。

### 4. `@laddernet/core-grader` — 20ms 無頭閉迴路自動批改器
- **3-Pass 接觸器不動點收斂（`stepClosedLoop`）**：單一 20ms 週期內自動收斂「PLC 輸出 `Y` → `MC` 線圈吸合 → `MC` 輔助接點閉合 → 運轉燈亮起／`MC-a` 回授輸入確認」與 HMI 雙向狀態同步，確保無頭批改、動作導覽與實機模擬三端完全一致。
- **訊號頻譜與相位分析（`signal-analyzer.ts`）**：精準檢核恆亮、熄滅、**1Hz 閃爍占空比** 與 **180° 反相交互閃爍（`antiPhaseWith`）**，明確區分恆響與 1Hz 斷續響（含第 2 題單機過載 10 秒自動停響 vs 雙機過載持續斷續響至按 `PB1`）。
- **黑箱硬體與 HMI 合規探測器（`compliance.ts`）**：自動注入破壞探針檢驗 Q1 §4（`PL1–PL3` 必串 `MC` 輔點、`TH1–TH3` Fail-Safe NC、`EMO` 必經 `SR`）、Q2 §7.3／§7.4（`TH1/TH2/EMS` Fail-Safe NC、7 吋 HMI 5 項合規、`CB1`/`CB2` 斷線與 `MC` 意外吸合輸出確認鎖定）、Q3 §9（`LSL`/`LSR` Light-ON NC、`DOG` Dark-ON、`EMS` 1b、`OPC`/`SG`、`X5` 空置）、Q4 §2（`PB4`/`TH` 1b NC、`RS-485` 與混壓 COM 隔離）、Q5 §6（`PL1`/`PL2` 經 `MC` 雙合法接法、`MC1↔MC2` 外部常閉互鎖、`TH` 1b、`§6.4` 開機過載與 `§6.5` 輸出確認）與 Q6 §六／§七（`PL3` 代測 `SV`、`PB6`/`SMC_OL`/`INV_OL` 1b NC、PNP/NPN 近接極性與變頻器無壓乾接點隔離）。
- **雙軌評分與插件化架構（`question-registry.ts`）**：嚴格對齊官方評審表——**第 1 題 11 大項（主 157/157 0 容錯、次 ≤ 13/65）**、**第 2 題 9 大項（主 0 容錯、次 ≤ 6/30）**、**第 3 題 9 大項（主 0 容錯、次 ≤ 22/107）**、**第 4 題 5 大項（主 0 容錯、次 ≤ 11/55，含雙跨點 RTC 停電測試）**、**第 5 題 12 大項（主 0 容錯、次 ≤ 21/101）** 與 **第 6 題 7 大項（主 0 容錯、次 ≤ 14/69，PNP/NPN 雙黃金對稱批改）**，整套黑箱批改於瀏覽器端不到 0.5 秒完成。

### 5. `apps/web` — 智慧避障／分軌／圓弧跳線引擎與擬真器具庫（`wireGeometry.ts` & `hardware/`）
- **三階段正交走線管線**：
  1. **硬體障礙避讓**：以機殼邊緣走廊圖自動繞行 `PLC`、`DC 24V POWER`、`AC 220V`、`XPS-AF`、`HMI Power`、`SDE-010A2`、`FBs-1HLC5`、`DSW`、`SMC` 緩啟動器與 `INV` 變頻器，杜絕導線穿過儀表本體；
  2. **同電位 MST 共用母線 ＋ 異電位 `14px` 平行分軌**：Union-Find 攔截同電位冗餘連線，同側匯流收斂為單一水平母線高度並於真正 T 字交會點繪製同色實心圓點；異電位平行線自動分離 `14px` 軌道零重疊；
  3. **異電位十字交叉 `6px` 圓弧跳線**：垂直跨越不同電位導線時自動插入半圓跳線弧（距離轉角／圓點 `< 8px` 自動避擠壓），保留 `18px` 透明點擊感應帶。
- **全站共用擬真電盤器具庫（`components/hardware/`）**：方形拉絲金屬梅花旋鈕 `RotaryMeterSwitch`（`VS`/`AS`）、東元 3P `MoldedCaseBreaker`（`NFB`）、士林 `S-P16` `ContactorThermalStack`（`MC` 機械吸合視窗＋內建燈號直結或獨立 `TH` 藍 `RESET`／白 `RC.A`／`TRIP` 撥片）、百葉孔 `PanelBuzzer`、黃底紅蘑菇頭 `EmergencyStopButton`、手撥 `DualFloatRodSwitch`、純旋轉 `MpgHandwheel`、4 位 BCD `ThumbwheelSwitch` 與荷重元 `LoadCellVrKnob`。

---

## 🤖 AI 除錯與合成錯題管線（`core-slicer` & `ai-pipeline`）

### 跨層反向靜態程式切片（`packages/core-slicer`）
為了消除 LLM 面對長階梯圖與多層接線的邏輯幻覺，LadderNet 內建確定性反向切片器 `sliceForFailure(netlist, program, failure)`：
1. **跨層反查**：依失敗元件（如 `PL1`）透過 `extractIoMapping()` 反查直接驅動輸出（`Y11`）與外部串接輔助接點對應之接觸器線圈（`MC1` → `Y1`）。
2. **反向依賴 BFS（防步進循環膨脹）**：遞迴展開所有讀寫相依的 `M`/`T`/`C`/`S`/`ZRST` 階梯，並以 `maxStlHops` 防止閉合步進狀態機切片膨脹。
3. **跨層靜態規則檢測 ＋ 純 TS 64-bit FNV-1a 指紋**：免呼叫 AI 即可於離線偵測 `NC_CONTACT_DOUBLE_INVERSION`（外部接 NC 又寫常閉雙重反轉）、`DOUBLE_COIL_OVERRIDE`、`COM_SAFETY_INTERLOCK` 等問題，並以 `(questionId + failCode + sliceHash)` 快取避免重複消耗 Token。
4. **BYOK（Bring Your Own Key）隱私架構**：支援 **Google Gemini API**（`x-goog-api-key` Header）、**OpenAI 相容 API** 與 **本機 Ollama**，API Key 僅存於使用者瀏覽器 `localStorage`，並隨時支援「一鍵複製完整除錯 Prompt」。

### 合成錯題資料集管線（`ai-pipeline/`）
為訓練專屬工業控制小模型（LoRA）與評估 AI 除錯準確度，提供完整的無頭自動化語料生成管線：
- **Node.js NDJSON 串流批改 CLI（`ai-pipeline/cli/evaluate.mjs`）**：支援 `--batch` 長駐模式，直接呼叫 `@laddernet/core-grader` 與 `@laddernet/core-slicer`。
- **Python 並行錯誤變異器（`ai-pipeline/generate_dataset.py`）**：以第 1 題雙黃金解答（**傳統型** ＋ **課本並行雙步進 STL 型**）× **6 組自由接線變體** × **13 大類常見考生錯誤** 系統性變異，4 線程並行約 **55 秒即可產出 550+ 筆 100% 經確定性引擎驗證的 JSONL 語料**（內含 `mutationGroundTruth`、`FailureReport`、`DebugSlice` 與就緒的 `promptMessages`）。
- 儲存庫內保留 15 筆精選多樣性範例於 [`ai-pipeline/samples/sample_mutations.jsonl`](./ai-pipeline/samples/sample_mutations.jsonl)（大型產出由 `.gitignore` 隔離）。

---

## 📁 專案目錄結構（Monorepo）

```text
LadderNet/
├── apps/
│   └── web/                          # React 18 + Vite + TypeScript 前端應用
│       ├── src/
│       │   ├── components/
│       │   │   ├── QuestionLobby.tsx         # 開機題庫大廳（第一站 1～6 題與分題進度）
│       │   │   ├── ActionGuideView.tsx       # 關卡 0：互動步驟導覽與官方評分表
│       │   │   ├── WiringBoard.tsx           # 關卡 1：React Flow 接線畫布主控
│       │   │   ├── wiring/units/             # 獨立硬體節點（PLC、PSU、AC、XPS-AF、HMI、SDE-010A2 伺服、FBs-1HLC5 秤重、DSW、SMC 緩啟動、INV 變頻器）
│       │   │   ├── hmi/                      # 7 吋 HMI 設計器（Q2）與內建即時螢幕（Q2/Q3 圖三雙頁 / Q4 圖 4-7 儲料桶）
│       │   │   ├── hardware/                 # 全站共用擬真器具庫（VS/AS、NFB、MC+TH、BZ、EMS、雙球浮球、純旋轉 MPG、指撥、VR）
│       │   │   ├── ElectricalSymbols.tsx     # 直式標準工業電氣 SVG 符號庫（含四端子光電、MPG、MC 2a2b 輔點、對照型 PH、3 線近接 PXS）
│       │   │   ├── LadderEditor.tsx          # 關卡 2/3：GX Works2 12 欄階梯圖編輯器（含 JSON 匯出／匯入）
│       │   │   ├── ladder/                   # 階梯圖子模組（工具列、指令條、搜尋列、階梯列）
│       │   │   ├── PlantPanel.tsx            # Q1 模擬操作盤與 DIN 鋁軌
│       │   │   ├── Q2PlantPanel.tsx          # Q2 1:1 門板（HMI ＋ 手撥雙球浮球）與 DIN 鋁軌
│       │   │   ├── Q3PlantPanel.tsx          # Q3 單屏零捲動伺服定位操作台（內建雙頁圖三 HMI ＋ SDE-010A2）
│       │   │   ├── Q4PlantPanel.tsx          # Q4 粉料秤重操作台（圖 4-7 內建 HMI、指撥、VR、斷電 3s/10s 與 FBs-1HLC5）
│       │   │   ├── Q5PlantPanel.tsx          # Q5 自動門開閉操作台（1:1 門板、門洞直點活體 PH、獨立 TH 9A 與輸出確認測試）
│       │   │   ├── Q6PlantPanel.tsx          # Q6 污水池排放操作台（1:1 官方門板、3 層 DIN 鋁軌、雙獨立 SMC/INV 過載）
│       │   │   ├── ConveyorSvg.tsx           # Q1 三段輸送帶動態 SVG
│       │   │   ├── WaterTankSvg.tsx          # Q2 蓄水池、雙抽水機與高架水塔動態 SVG
│       │   │   ├── BallScrewSlideSvg.tsx     # Q3 滾珠螺桿定位滑台與放大 AC 伺服馬達動畫
│       │   │   ├── PowderWeighingSvg.tsx     # Q4 粉料儲料桶、秤重桶與氣壓出料閘門動態 SVG
│       │   │   ├── AutoDoorSvg.tsx           # Q5 自動門皮帶傳動與紅外線活體防夾動態 SVG
│       │   │   ├── SewageTankSvg.tsx         # Q6 放大版官方階梯雙泵污水池 SVG 與右側直式水位拉桿
│       │   │   ├── DeviceWatchBar.tsx        # 動態 T/C 軟元件即時監視列
│       │   │   ├── GraderPanel.tsx           # 考生語言自動批改（全中文診斷）與 Top-2 優先修復
│       │   │   ├── AiDebugModal.tsx          # 透明上下文與 BYOK 跨層 AI 除錯視窗（支援虛擬 HMI／滑台／暫存器切片）
│       │   │   └── ConfirmModal.tsx          # Portal 快捷鍵隔離防誤刪確認視窗（支援 2/3 鈕鍵盤焦點派發）
│       │   ├── questions/                    # 前端 QuestionUiRegistry 按題懶載入註冊層（Q1 – Q6）
│       │   ├── store/                        # Zustand + Immer + zundo 50 步復原與分題自動存檔
│       │   ├── services/                     # BYOK AI Client（Gemini / OpenAI / Ollama）
│       │   ├── utils/                        # 避障/分軌/跳線幾何、階梯圖 JSON 編解碼、三態審核與批改轉譯
│       │   └── styles/                       # 模組化專業工業風 CSS（tokens/layout/wiring/ladder/plant/q2-q6-plant/hmi/hardware/guide/ai-debug）
│       └── tests/                            # 前端幾何、HMI/持久化、階梯圖匯出入、Q5/Q6 三態、導覽觸發與呈現層單元測試
├── packages/                         # 五大零 DOM 純 TypeScript 核心套件
│   ├── core-wiring/                  # 雙電源域圖論求解、伺服 CN1/光電/MPG、CH2 RS-485/DSW、3 線 PNP/NPN 近接與 INV 乾接點、I/O 反推
│   ├── core-plc/                     # FX3G/3U VM、32-bit 定位指令、DSW/ADPRW、M8034 輸出禁止、停電保持與 RTC、CMP、T250–T255、STL/RET、HMI 橋接
│   ├── core-plant/                   # 通用 PlantModel、Q1 輸送帶、Q2 雙泵水塔、Q3 伺服滑台、Q4 粉料秤重、Q5 自動門與 Q6 污水池 SMC/INV
│   ├── core-grader/                  # QuestionRegistry、分題接線審核（Q1–Q6）、20ms 批改與 §4/§7/§9/§2/§6/§六-七 合規探測
│   └── core-slicer/                  # 跨層反向靜態切片器（含虛擬 HMI／SLIDE／32-bit D／Q6 M1/M2/SV/M8034 追蹤）、靜態提示與 FNV-1a 指紋
├── data/
│   └── questions/
│       ├── q1/                       # 第 1 題黃金接線、傳統／步進雙黃金程式與 11 大項 Testbench
│       ├── q2/                       # 第 2 題黃金接線、黃金 7" HMI、傳統／步進雙黃金程式與 9 大項 Testbench
│       ├── q3/                       # 第 3 題黃金接線、內建圖三雙頁 7" HMI、69 階步進定位黃金解與 9 大項 (107 點) Testbench
│       ├── q4/                       # 第 4 題黃金接線、內建圖 4-7 HMI、步進秤重黃金解與 5 大項 (55 點) 雙跨點 RTC Testbench
│       ├── q5/                       # 第 5 題黃金接線（免 PSU＋2a2b 互鎖）、步進自動門黃金解與 12 大項 (101 點) Testbench
│       └── q6/                       # 第 6 題 PNP/NPN 雙黃金網表、並進分歧步進黃金解與 7 大項 (69 點) Testbench
├── ai-pipeline/                      # Node NDJSON CLI + Python 合成錯題管線與精選樣本
├── docs/                             # 單一真相規格書（CODEBASE_MAP / SPEC / ISA_AND_CONTRACTS / AGENT_RULES / Q1–Q6_GROUND_TRUTH）
└── tests/integration/                # 三層解耦與 NFB 冷重啟閉迴路整合測試
```

---

## 🛠️ 快速開始（本機開發）

### 環境需求
- **Node.js** `>= 20.x`
- **pnpm** `>= 9.x`
- **Python 3** `>= 3.10`（選配，僅執行 `ai-pipeline/` 合成錯題管線時需要，純標準庫免額外安裝套件）

### 安裝與啟動

```bash
# 1. 複製儲存庫
git clone https://github.com/WangBens/LadderNet.git
cd LadderNet

# 2. 安裝 Monorepo 依賴
pnpm install

# 3. 建置所有核心套件（core-* 與 questions）
pnpm --filter "@laddernet/core-*" --filter "@laddernet/questions" build

# 4. 啟動前端開發伺服器（預設 http://localhost:5173/LadderNet/）
pnpm --filter @laddernet/web dev
```

### 測試、型別檢查與正式建置

```bash
# 全工作區 TypeScript 嚴格編譯檢查（含前端打包）
pnpm typecheck

# 執行全部 59 組測試檔（321 項單元、整合與破壞變異測試）
pnpm test

# 正式生產建置
pnpm build

# （選配）執行合成錯題資料集管線，產出 550 筆已驗證錯題 JSONL
python ai-pipeline/generate_dataset.py --target 550 --seed 42 --workers 4
```

---

## 📚 規格與快捷鍵速查

<details>
<summary><b>⚙️ 支援的三菱 FX3G/FX3U 軟元件與指令集</b>（點擊展開）</summary>

### 軟元件規格
| 軟元件 | 範圍 | 進位／基準 | 特性說明 |
| :--- | :--- | :--- | :--- |
| **`X`** | `X0 – X37` | 嚴格八進位（無 8/9） | 外部數位輸入（由 `core-wiring` 依實際接線動態驅動） |
| **`Y`** | `Y0 – Y37` | 嚴格八進位（無 8/9） | 繼電器輸出（支援 `C0–C5` 共用端獨立供電） |
| **`M`** | `M0 – M1023` | 十進位 | 一般輔助繼電器（`M0–M499` 斷電歸零；`M500–M1023` 停電保持） |
| **`M8000`–`M8034`** | 特殊繼電器 | 系統控制位元 | `M8000` (RUN 常 ON)、`M8002`/`M8003` (開機脈波)、`M8011–M8014` (10ms–1min 時脈)、`M8029` (指令完成)、`M8034` (可寫：禁止全部實體輸出) |
| **`S`** | `S0 – S599` | 十進位 | 步進狀態繼電器（`S0–S499` 一般區、`S500–S599` 停電保持，支援並行多步進） |
| **`T0–T199`** | 200 點 | 100ms 通用型 | 驅動斷開或離開 `STL` 立即歸零 |
| **`T200–T245`** | 46 點 | 10ms 通用型 | 驅動斷開或離開 `STL` 立即歸零 |
| **`T246–T249`** | 4 點 | 1ms 積算型 | 斷電／停掃／離開 `STL` 保持累計值，僅由 `RST`/`ZRST` 歸零 |
| **`T250–T255`** | 6 點 | 100ms 積算型 | 斷電／停掃／離開 `STL` 保持累計值，僅由 `RST`/`ZRST` 歸零 |
| **`C0–C199` / `C253`** | 200+1 點 | 16/32-bit 計數器 | `C0–C99` 一般區、`C100–C199` 與 `C253`（兩相高速手搖輪 `X3/X4`）為停電保持區；`C0–C199` 採 FX3U 達值鎖定（`K0` 同 `K1`）與同掃描 `RST`/`ZRST` 封鎖 |
| **`D0–D599` / `D8340` / `D8350`** | 暫存器 | 16/32-bit 有號二補數 | 支援一般資料暫存器與伺服軸一／軸二 32 位元目前脈波位置暫存器 |

### 支援指令與免前綴簡寫直打
- **接點與邏輯**：`LD`、`LDI`、`LDP`、`LDF`、`AND`、`ANI`、`ANDP`、`ANDF`、`OR`、`ORI`、`ORP`、`ORF`、`ANB`、`ORB`、`MPS`、`MRD`、`MPP`、`INV`
- **輸出與應用**：`OUT`、`OUT T K/D` (`TMR`)、`OUT C K` (`CNT`)、`CMP`、`MOV`、`DMOV`、`ADD`、`SUB`、`MUL`、`DIV`、`DMUL`、`DDIV`、`SET`、`RST`、`PLS`、`PLF`、`ALTP`、`ZRST`、`STL`、`RET`、`END`
- **伺服定位與通訊（5～6 格指令）**：`DDRVA`、`DDRVI`、`DZRN`、`PLSY`、`DPLSY`（雙軸定位）、`DSW`（4 位 BCD 指撥掃描）、`ADPRW`（Modbus RTU 讀寫 ＋ `Hxxxx` 十六進位常數 ＋ 停電保持區 `M500–M1023`/`S500–S599`/`C100–C199`/`C253`/`D200–D511` ＋ 確定性 RTC `D8013–D8019`）
- **免前綴簡寫直打**：
  - 輸入 `x1` / `t250` / `c0` / `m10` / `s20` → 自動寫入**常開接點**
  - 輸入 `y1` / `y14` → 自動寫入**輸出線圈**並向右補線換行
  - 輸入 `t250 k50` 或 `c0 k3` → 自動寫入**計時器 / 計數器**

</details>

<details>
<summary><b>⌨️ 全站常用快捷鍵速查表</b>（點擊展開）</summary>

| 適用區域 | 快捷鍵 | 功能說明 |
| :--- | :--- | :--- |
| **關卡 1：外部接線** | `1` / `2` | 切換 **直流藍線（DC 24V）** / **交流黃線（AC 220V）** |
| **關卡 1：外部接線** | `F` | 一鍵自動縮放全覽整張電路圖（Fit View） |
| **關卡 1：外部接線** | `右鍵點導線` / `Del` | 立即刪除導線或選取的現場元件（左鍵點導線可中點改色） |
| **關卡 2：階梯圖** | `A–Z` 直接打字 | 於游標格開啟浮動指令條並即時預覽（支援簡寫直打） |
| **關卡 2：階梯圖** | `F5` / `F6` / `Shift+F5` / `Shift+F6` | 常開、常閉、並聯常開、並聯常閉接點 |
| **關卡 2：階梯圖** | `F7` / `F8` | 輸出線圈 / 應用指令（`SET`/`RST`/`OUT T`/`OUT C`/`ZRST` 等） |
| **關卡 2：階梯圖** | `Ctrl + 方向鍵` | 智慧橫縱拉線／收線（Toggle），無效位置顯示白話回饋 |
| **關卡 2：階梯圖** | `F4` | 拓樸編譯轉換 ＋ 自動壓縮為最省空間排版 |
| **關卡 2 / 3：階梯圖** | `Ctrl + F` | 開啟專屬頁內搜尋列（搜尋軟元件、指令或註解） |
| **關卡 2：階梯圖** | `Ctrl + Z` / `Ctrl + Y` | 50 步復原／重做（含 `F4` 壓縮前排版還原） |
| **關卡 0 / 3：機台模擬** | `Space` | 暫停定格 / 繼續模擬（凍結輸送帶、燈號與計時器不重置） |

</details>

<details>
<summary><b>🔬 技術規格文件索引（`docs/`）</b>（點擊展開）</summary>

- [`docs/CODEBASE_MAP.md`](./docs/CODEBASE_MAP.md) — 1 頁式 Monorepo 導航地圖、HMI 關卡架構規範與新增第 4～6 題最小修改清單
- [`docs/SPEC.md`](./docs/SPEC.md) — 完整系統規格書、架構設計與分階段規劃
- [`docs/ISA_AND_CONTRACTS.md`](./docs/ISA_AND_CONTRACTS.md) — 全核心套件型別契約、指令集 ISA 與資料結構定義
- [`docs/Q1_GROUND_TRUTH.md`](./docs/Q1_GROUND_TRUTH.md) — 01300 工乙第 1 題官方動作基準、11 大項評分表與 §4 合規規則
- [`docs/Q2_GROUND_TRUTH.md`](./docs/Q2_GROUND_TRUTH.md) — 01300 工乙第 2 題官方動作基準、7 吋 HMI 規範、9 大項評分表與 §7.3/§7.4 合規規則
- [`docs/Q3_GROUND_TRUTH.md`](./docs/Q3_GROUND_TRUTH.md) — 01300 工乙第 3 題官方 108 動作基準、FX3U-32MT + SDE-010A2 配線、雙頁 HMI 暫存器與 9 大項（107 次要點）評分表
- [`docs/Q4_GROUND_TRUTH.md`](./docs/Q4_GROUND_TRUTH.md) — 01300 工乙第 4 題官方 108 動作基準、FX3U-32MR 混壓 + FBs-1HLC5 CH2 RS-485 + 4 位 BCD DSW、圖 4-7 單頁 HMI、停電 ≤5s/>5s 雙跨點檢核與 5 大項（55 次要點）評分表
- [`docs/Q5_GROUND_TRUTH.md`](./docs/Q5_GROUND_TRUTH.md) — 01300 工乙第 5 題官方 108 動作基準、FX3U-32MR 免外掛 PSU、§6.1–§6.5 合規（PL 經 MC、外部常閉互鎖、TH 1b、開機過載與輸出確認）與 12 大項（101 次要點）評分表
- [`docs/Q6_GROUND_TRUTH.md`](./docs/Q6_GROUND_TRUTH.md) — 01300 工乙第 6 題官方 108 動作基準、FX3U-32MR + 3 線 PNP/NPN 近接開關 PXS1–6 + 緩啟動器 SMC / 變頻器 INV 乾接點、§六/§七 合規與 7 大項（69 次要點）評分表
- [`docs/AGENT_RULES.md`](./docs/AGENT_RULES.md) — 純核心零 DOM 紀律、編碼規範與稽核標準
- [`ai-pipeline/README.md`](./ai-pipeline/README.md) — 合成錯題管線實跑統計報表與 Phase 4 LoRA 微調銜接說明

</details>

---

## 🧪 測試與品質保證

| 套件／層級 | 測試涵蓋重點 | 狀態 |
| :--- | :--- | :---: |
| **`packages/core-wiring`** | 雙電源域 AC/DC 隔離、雙 DC 並聯衝突、串聯中段線色追蹤、3 腳 COS、MC 2a2b、伺服 CN1 四迴路、四端子光電與 `MPG`/`X5` 衝突、CH2 RS-485/DSW、3 線式 PNP/NPN 近接與變頻器無壓乾接點孤島、I/O 反推 | ✅ Passing |
| **`packages/core-plc`** | FX 八進位檢核、T0–T255、32-bit 算術與定位（`DDRVA/DDRVI/DZRN/DPLSY`）、`DSW`/`ADPRW`、`M8034` 階段 3 遮罩、停電保持與確定性 RTC、`C253`、`CMP`、STL/RET 並進分歧與 `ZRST` Off-Cleanup、HMI 橋接與 12 欄編譯 | ✅ Passing |
| **`packages/core-plant`** | Q1 安全電驛與三段輸送帶、Q2 蓄水池／雙泵／水塔與手撥雙球浮球、Q3 滾珠螺桿定位滑台、Q4 粉料秤重＋`FBs-1HLC5`（1/2-Word）、Q5 自動門皮帶機構＋防夾 `PH`、Q6 污水池雙水位（`JIG`/`FLUID`）＋`SMC` 3s 緩啟／`INV` 24/60Hz 雙泵 | ✅ Passing |
| **`packages/core-grader`** | Q1–Q6 外部接線審核（9–10 項，含 Q6 PNP/NPN 雙極性）、全題官方合規探針、Q1–Q6 全部 6 題黃金滿分批改與破壞變異測試及 12 欄 Round-trip | ✅ Passing |
| **`packages/core-slicer`** | 跨層 MC 輔點連動切片、Q2 虛擬 HMI 燈號／Q3 滑台 `SLIDE`／32-bit `D` 暫存器／Q6 `M1_*`/`M2_*`/`SV` 與 `M8034` 追蹤、循環 STL 防膨脹、NC+ANI 與單顆 `TH`/`PROX` 偵測、64-bit FNV-1a 指紋 | ✅ Passing |
| **`apps/web` & `tests/integration`** | 14px 平行分軌／避障／圓弧跳線與 T 字圓點、7" HMI 與分題存檔（含 Q6 `q6PlcInputType`）、階梯圖 `.json` 無損匯出／匯入、Q1–Q6 動作導覽與三態審核、`FAIL_CODE_LABELS` 全覆蓋與閉迴路整合測試 | ✅ Passing |

> 目前共 **59 個測試檔、321 項測試 100% 通過**（`CorePurityHits = 0`，完整涵蓋 01300 工業配線乙級第一站 **第 1～6 題全制霸**！包含 Q6 PNP/NPN 雙黃金對稱網表、3 線近接極性與變頻器浮接乾接點孤島、`M8034` 遮罩與 `ZRST S0 S99` 並進分歧 Off-Cleanup、69/69 官方黑箱批改與 6 項破壞反例、Q6 7 單元動作導覽與手動觸發比對、Q6 串聯過載／#9 驅動訊號衝突與極性切換三態防呆、ConfirmModal 鍵盤焦點派發、跨層 NC 雙重反轉防誤報與 FX3U 停電保持提示，及 107 端點 1:1 覆蓋驗證），且每次推送自動執行 GitHub Actions `CI` 與 `Deploy to GitHub Pages`。

---

## 🗺️ 開發路線圖（Roadmap）

- [x] **Phase 1**：純核心雙引擎（`core-wiring` 圖論求解 ＋ `core-plc` FX 虛擬機與編譯器）
- [x] **Phase 2**：01300 第 1 題完整閉迴路 MVP（`core-plant` 安全電驛／三段輸送帶 ＋ `core-grader` 11 大項批改 ＋ GitHub Pages 部署）
- [x] **Phase 2.5 – 2.10**：GX Works2 12 欄多格分詞畫布、簡寫直打、`STL`/`RET` 步進與多色左邊框、`F4` 自動壓縮、`Ctrl+F` 搜尋、1:1 操作箱與 DIN 鋁軌、直式標準電氣符號、AC 黃線／DC 藍線雙電源域與外掛 PSU 審核
- [x] **Phase 3 – 3.1**：`core-slicer` 反向靜態切片器、BYOK 跨層 AI 除錯、550+ 筆合成錯題管線、三菱積算計時器 `T250–T255`、課本級 `FX3G/3U` 與 `XPS-AF` 視覺及並行雙步進黃金解
- [x] **Phase 3.2 – 3.6**：同電位 MST ＋ 單一 `Shared Bus Y` 智慧走線與幾何 T 字圓點、關卡 0 互動教學導覽與工廠實務、`PAUSE` 定格、`NFB` 真實冷重啟、雙層 `QuestionRegistry` 插件架構、三態審核與考生語言批改
- [x] **Phase 4.1 – 4.3**：獨立選題入口頁（題庫大廳）＋ 分題 `localStorage` 自動存檔 ＋ 完整開放 **01300 第 2 題「兩部抽水機控制（含 7 吋 HMI）」** 5 關卡（`CMP` 四格指令、7 吋 HMI 視覺設計器、傳統／步進雙黃金滿分解、手撥雙球浮球與 1:1 門板）＋ 全站共用擬真電盤器具庫（`VS`/`AS`、`NFB`、`MC+TH`、`BZ`、`EMS`）＋ 關卡 1 障礙避讓／平行分軌／圓弧跳線引擎
- [x] **Phase 5.1 – 5.2**：按題按關卡 Code Splitting（入口 chunk 僅 ~30 kB）＋ 核心巨檔瘦身與 `docs/CODEBASE_MAP.md` ＋ 正式開放 **01300 第 3 題「多段行程教導運轉定位與顯示控制」** 完整 4 關卡（`FX3U-32MT` 電晶體汲極、`SDE-010A2` 伺服 CN1 四迴路、四端子光電、手搖輪 `C253`、5 格定位指令 `DDRVA/DDRVI/DZRN`、內建雙頁數值 HMI、滾珠螺桿滑台動畫與 9 大項 107 點黑箱批改）
- [x] **Phase 5.3**：全站專業工業風 UI 淨化（去霓虹外發光、嚴格狀態色紀律）、第 3 題單屏零捲動與圖三經典藍底內嵌滑台 HMI、純旋轉 MPG、寬敞走線與跨題階梯圖 `.json` 匯出／匯入
- [x] **Phase 6.1 – 6.2**：正式開放 **01300 第 4 題「粉料秤重控制系統」** 完整 4 關卡（`FX3U-32MR` 混壓＋右側 CH2 RS-485、永宏 `FBs-1HLC5` 秤重模組、`DSW` 5 格 / `ADPRW` 6 格、FX3U 停電保持區與確定性 RTC、圖 4-7 單頁嵌入式儲料桶 HMI、動態粉料秤重機構 SVG、指撥／VR 控制、斷電 3s/10s 實測與 5 大項 55 點批改）＋ 第 2、3、4 題全雙視口單屏零捲動精修
- [x] **Phase 7.1 – 7.2 ＋ 核心硬化（Hardening Pass v1–v5）**：正式開放 **01300 第 5 題「自動門開閉控制」** 完整 4 關卡（`FX3U-32MR` 免外掛 PSU、2a2b 獨立 `a/b` 輔助接點、§6.1 `PL1/PL2` 經 `MC` 雙合法接法、§6.2 外部常閉互鎖、§6.3 `TH 1b`、§6.4 開機過載、§6.5 輸出確認、門洞直點活體感測 `PH` 與 12 大項 101 點批改）＋ 全站 Q1–Q5 核心 FX3U VM（`CNT`/`RST`/`M8003`/`M0–M1023`/`C0–C199`/`MPS` 11 層）/ 黃金解 / 雙跨點 RTC / `ADPRW` 1/2-Word 相容 / 3 格 `OR=/OR>` 並聯與 `ZRST` 解析防呆 / 虛擬 HMI (`X` 綁定) 與 `SERVO`／32-bit `D` 反向切片 / Q4 DSW 與 Q5 三態審核 / Q1–Q5 評分口徑與規格文件對齊強化
- [x] **Phase 8.1 – 8.2（第一站 1～6 題 100% 全制霸 🎉）**：正式開放 01300 工業配線乙級第一站壓軸最終題 **第 6 題「污水池排放控制 01300-10802106」** 完整 4 關卡（使用者可選 `PNP 源型 / NPN 漏型` 模式切換與三選項確認彈窗、3 線式近接開關 `PXS1–PXS6`、常駐緩啟動器 `SMC` 與變頻器 `INV` 無壓乾接點孤島、`M8034` 全輸出禁止與並進分歧 `ZRST` Off-Cleanup、單屏零捲動放大版官方架構污水池動畫、直式水位拉桿與 1:1 門板、雙獨立 `SMC/INV` 過載模組、7 單元動作導覽及官方 7 大項 69 點黑箱批改）
- [ ] **Phase 9+**：擴大跨題（Q1–Q6）合成錯題語料並完成專屬工業控制除錯小模型 QLoRA 微調與開源權重釋出

---

## 🤝 參與貢獻與開源授權

歡迎工業配線教師、技檢考生、PLC 工程師與前端／編譯器開發者一起參與貢獻！
- 發現 Bug 或對 01300 題目動作規範有疑義，歡迎直接開立 [GitHub Issue](https://github.com/WangBens/LadderNet/issues)。
- 欲提交新題目或 PR，請先閱讀 [`docs/AGENT_RULES.md`](./docs/AGENT_RULES.md) 與 [`docs/ISA_AND_CONTRACTS.md`](./docs/ISA_AND_CONTRACTS.md)，並確保 `pnpm typecheck` 與 `pnpm test` 全數通過。

> 📄 **授權條款**：本專案採用 [MIT License](./LICENSE) 開源授權，歡迎自由使用、修改與教學推廣。
