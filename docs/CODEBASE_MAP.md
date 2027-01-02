# LadderNet 專案導航地圖（Codebase Map）

> 本文件提供 1 頁式架構索引，協助開發與維護快速定位模組邊界，避免盲讀無關檔案。

## 1. 全站重要架構不變量

- **純核心淨度（`CorePurityHits = 0`）**：`packages/*/src/**/*.ts` 嚴禁 `any`、嚴禁瀏覽器 DOM／時鐘 API（`window`、`document`、`performance`、`setTimeout`、`requestAnimationFrame`、`Date`）。
- **確定性虛擬步長**：所有無頭批改與前端 `requestAnimationFrame` 累加器統一以固定 `HEADLESS_DT_MS = 20 ms` 推進 `stepClosedLoop()`。
- **HMI 關卡全局規範**：**全站僅第 2 題依官方規定需繪製 HMI（`hasHmi: true`，5 關卡：`0 動作導覽 | 1 外部接線 → 2 繪製 HMI → 3 撰寫階梯圖 → 4 機台模擬與批改`）；其餘第 1、3、4、5、6 題皆不需繪製 HMI（`hasHmi: false`，維持 4 關卡；有 HMI 之題目統一透過 `builtinHmi` 提供內建觸控介面）。**
- **嚴格保留使用者接線**：除顯式點擊「載入示範接線」或「套用示範並前進」外，切關卡、載入示範程式或進入關卡 0 絕不覆寫使用者既有 `Netlist`。
- **公開版與自架 AI 版環境安全隔離（Phase M1）**：以建置變數 `VITE_TUTOR_API_URL` 作為總開關。GitHub Pages 預設建置未設定該變數，**100% 純瀏覽器離線運作**（隱藏 AI 助教抽屜、批改失敗項僅開純離線跨層切片檢視、絕不連線個人 Ubuntu／Mac mini 伺服器或外露私有端點）；僅自架版／本機測試設定 `VITE_TUTOR_API_URL` 時才啟用免金鑰多輪 `TutorDrawer`（以 `React.lazy` 延遲載入，不膨脹首屏 chunk）。

### 機台模擬與動作導覽單屏佈局規範（Q1–Q6 全站強制準則）

本規範已**全面落實於第一站第 1～6 題全系列**（含第 5 題自動門開閉控制與第 6 題污水池排放控制之放大版官方架構 SVG、直式水位拉桿與 1:1 操作門板）：

1. **彈性單屏容器鎖定（0px 捲動 ＋ 0px WatchBar 裁切）**：
   - 外殼 `.app-shell` 固定 `height: 100dvh; overflow: hidden`；雙欄網格 `.workbench-layout`／`.stage-0-guide-layout` 嚴格指定 `grid-template-rows: minmax(0, 1fr); height: 100%; overflow: hidden`。
   - 左側主區（`.action-guide-main`／`.stage3-main-pane`）採 `display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden`；上方機台區（`.guide-plant-wrap`／`.stage3-plant-scroll`）固定 `flex: 1 1 0; min-height: 0`，底部 `DeviceWatchBar` 固定 `flex: 0 0 auto`。
   - 雙視口（**`1440×900`** 與 **`1536×743`**）實機驗收皆須滿足 **`scrollHeight <= clientHeight`** 與 **`watchBarRect.bottom <= window.innerHeight`**。
2. **寬扁滿幅機台 SVG（消滅左右黑邊）**：
   - 頂部機台動畫 SVG 皆須採寬扁 `viewBox`（約 `1040–1060 × 136–150`）水平撐滿容器，核心圖形水平涵蓋率達 **`>= 90%`**，不可因鎖定過方比例在左右留出大片空白黑邊。
3. **橫排取代直疊 ＋ 放大 HMI**：
   - 下方門板與盤內器具採橫向並排（不將儀表、旋鈕或大按鈕整排直疊於 HMI 上方或下方），將垂直高度優先分配給 7 吋 HMI 與核心盤面器具；獨立標題列應內嵌角標或收斂為 `18–20px` 單行。
4. **電氣物理歸屬與器具比例**：
   - 立體 `NFB` 撥桿與直立雙鈕 `MC+TH`（`TRIP`/`RST`）不得為塞入單屏而被壓扁；`MC` 右側絲印（`Shihlin / 21NC / 22NC`）零截邊；積熱電驛 `TH` 必須僅掛載於其所保護之電動機接觸器正下方。
5. **視覺優先級與空間自平衡**：
   - 互動操作件與動態機台動畫優先吃滿視口面積，純狀態顯示卡（驅動器／通訊模組等）應維持緊湊不搶空間；同一頁面的按鈕、指示燈、切換旋鈕須跨題共用一致的立體工業元件外觀，消除無意義的黑邊與空檔。

---

## 2. Monorepo 套件與目錄總覽

| 層級／路徑 | 職責邊界 | 核心入口與拆分結構 |
| :--- | :--- | :--- |
| **`packages/core-wiring`** | 雙電源域（AC 220V + 雙隔離 DC 24V）電路求解、短路／混接偵測、交直流線色審核、伺服 CN1／光電／MPG、秤重 RS-485／4 位 DSW、3 線式 PNP/NPN 近接開關與變頻器乾接點求解、I/O 拓樸反推 | `src/solver.ts`（外觀層）→ `solver-power.ts`、`solver-servo.ts`、`solver-comm.ts`、`solver-prox.ts`；`src/io-mapping.ts`、`src/types.ts` |
| **`packages/core-plc`** | 三菱 FX 階梯圖 AST、編譯器、確定性堆疊 VM（含 `STL/RET`、`M8034` 禁止全部輸出、`T250–T255`、雙軸定位 `DDRVI/DDRVA/DZRN`、指撥 `DSW`、Modbus `ADPRW`、停電保持與確定性 RTC）、12 欄雙向柵格編譯、鍵盤直打解析、零 DOM HMI 橋接器 | `src/vm.ts` → `vm-math.ts`、`vm-axis.ts`、`vm-comm.ts`；`src/command-parser.ts` → `command-catalog.ts`、`command-format.ts`；`src/ast-to-grid.ts`、`src/grid-to-ast.ts`、`src/hmi.ts` |
| **`packages/core-plant`** | 各題確定性實體機台物理模型（按鈕、旋鈕、安全電驛、輸送帶、水塔雙泵、滾珠螺桿伺服滑台、粉料秤重桶＋`FBs-1HLC5` 從站、自動門機構、污水池雙泵＋`SMC` 緩啟動／`INV` 變頻器） | `src/safety-relay.ts`、`src/q1-plant.ts`、`src/q2-plant.ts`、`src/q3-plant.ts`、`src/q4-plant.ts`、`src/q5-plant.ts`、`src/q6-plant.ts`、`src/types.ts` |
| **`packages/core-grader`** | 無頭黑箱批改引擎、閃爍／反相／數值／滑台時序分析器、官方合規檢查（含 `§6.1/§6.2`、`§六/§七`）、第 1 關外部接線審核、核心題目註冊表 | `src/runner.ts`、`src/signal-analyzer.ts`、`src/compliance.ts`、`src/question-registry.ts`；`src/wiring-validator.ts` → `validators/{shared,q1-wiring,q2-wiring,q3-wiring,q4-wiring,q5-wiring,q6-wiring}.ts` |
| **`packages/core-slicer`** | 跨層反向靜態程式切片器、跨層診斷提示、FNV-1a 指紋、5 層壓縮 AI 上下文快照與 `[STATE-DIFF]`、串流安全 `laddernet-actions` 白名單解析器（零 DOM、`CorePurityHits = 0`） | `src/slicer.ts`、`src/hints.ts`、`src/hash.ts`、`src/tutor-context.ts`、`src/tutor-actions.ts` |
| **`data/questions`** | 各題官方基準資料（`golden-netlist*.json`、`golden-ladder*.json`、`golden-hmi.json` / `builtin-hmi.json`、`testbench.json`） | `q1/`、`q2/`、`q3/`、`q4/`、`q5/`、`q6/`，`src/index.ts` 統一純 ES 匯出（`sideEffects: false`） |
| **`docs` / `deploy`** | 系統契約、每題官方 Ground Truth、架構規則、專屬 AI 三機微調規劃與 Mac mini 本機 MLX 測試指引 | `docs/AGENT_RULES.md`、`docs/SPEC.md`、`docs/ISA_AND_CONTRACTS.md`、`docs/Q1_GROUND_TRUTH.md`–`Q6_GROUND_TRUTH.md`、`docs/MODEL_FINETUNING_PLAN.md`、`docs/CODEBASE_MAP.md`、`deploy/mac-mini/README.md` |
| **`ai-pipeline`** | Phase M2 全 6 題（Q1–Q6）訓練資料管線、與前端同源 5 層快照與 `[STATE-DIFF]` 橋接、多後端多輪蒸餾、4 道自動清洗與 90/10 零洩漏切分、Google AI Pro Colab 訓練 Notebook 與盲測評比 | `evaluate.mjs` / `cli/evaluate.mjs`、`generate_dataset.py`、`distill_dialogues.py`、`validate_dataset.py`、`eval_benchmark.py`、`train_laddernet_colab.ipynb`、`seeds/golden_seeds.jsonl`、`samples/sample_raw_facts.jsonl`、`tests/test_pipeline.py` |
| **`apps/web/src/questions`** | 按題動態 `import()` 延遲載入之題目 UI 定義（確保題庫大廳首屏零預載） | `types.ts`、`registry.ts`、`q1Definition.ts`、`q2Definition.ts`、`q3Definition.ts`、`q4Definition.ts`、`q5Definition.ts`、`q6Definition.ts` |
| **`apps/web/src/store`** | Zustand + Immer + Zundo 狀態（接線／階梯圖／Q2 HMI）、元件託盤目錄、分題 `localStorage` 自動存檔 | `useWorkspaceStore.ts`、`useHmiStore.ts`、`gridEditOps.ts`、`wiringCatalog.ts`、`q3WiringCatalog.ts`、`q4WiringCatalog.ts`、`q5WiringCatalog.ts`、`q6WiringCatalog.ts`、`workspacePersistence.ts` |
| **`apps/web/src/services`** | 環境隔離總開關、免金鑰 OpenAI 相容 SSE 串流客戶端與離線 Prompt 產生器 | `tutorConfig.ts`、`tutorClient.ts`、`aiDebugClient.ts` |
| **`apps/web/src/components`** | 按關卡 `React.lazy()` 拆包之視覺元件：大廳、工作區、接線盤、HMI、階梯圖、共用擬真硬體、各題機台面板、純離線除錯視窗與延遲載入多輪 AI 助教抽屜 | `QuestionLobby.tsx`、`WorkspaceView.tsx`、`WiringBoard.tsx`、`wiring/units/*`（含 `SmcStarterUnitNode.tsx`、`InverterUnitNode.tsx`）、`hmi/*`、`ladder/*`、`hardware/*`、`PlantPanel.tsx`、`Q2PlantPanel.tsx`、`Q3PlantPanel.tsx`、`Q4PlantPanel.tsx`、`Q5PlantPanel.tsx`、`Q6PlantPanel.tsx`、`AutoDoorSvg.tsx`、`SewageTankSvg.tsx`、`ActionGuideView.tsx`、`GraderPanel.tsx`、`AiDebugModal.tsx`、`TutorDrawer.tsx` |
| **`apps/web/src/utils`** | 正交智慧佈線（MST 共用母線／避障分軌／圓弧跨線）、接線三態審核呈現、批改人話摘要（含分題元件標籤覆寫）、軟元件實體註解與 AI 跳轉白名單 | `wireGeometry.ts` → `wire-bus.ts`、`wire-avoidance.ts`、`wire-arcs.ts`；`auditPresentation.ts`、`graderPresentation.ts`、`deviceComments.ts`、`tutorWhitelist.ts`、`tutorJumpHelpers.ts` |
| **`apps/web/src/styles`** | 依模組拆分之深色工業風樣式表（由 `app.css` 匯入） | `tokens.css`、`layout.css`、`wiring.css`、`ladder.css`、`hmi.css`、`hardware.css`、`plant.css`、`q2-plant.css`、`q3-plant.css`、`q4-plant.css`、`q5-plant.css`、`q6-plant.css`、`guide.css`、`ai-debug.css`、`tutor-drawer.css` |

---

## 3. 新增題目最小異動清單（第一站 Q1–Q6 已依此清單 100% 完成）

日後擴充新題目（如第二站或其他檢定題組）時，僅須依序完成以下清單，無須更動共用核心求解器與既有題目：

### 純核心與題庫層（4 處）
1. **規格與資產**：新增 `docs/Q<n>_GROUND_TRUTH.md` 與 `data/questions/q<n>/{golden-netlist,golden-ladder-stl,builtin-hmi?,testbench}.json`，並於 `data/questions/src/index.ts` 匯出。
2. **物理模型**：新增 `packages/core-plant/src/q<n>-plant.ts`，並於 `packages/core-plant/src/{types,index}.ts` 匯出。
3. **接線審核與核心註冊**：新增 `packages/core-grader/src/validators/q<n>-wiring.ts`，於 `wiring-validator.ts` 派發並於 `packages/core-grader/src/question-registry.ts` 註冊 `QuestionCoreDefinition`。
4. **無頭測試**：新增 `packages/core-plant/tests/q<n>-plant.test.ts` 與 `packages/core-grader/tests/q<n>-golden.test.ts`（含黃金通關與破壞反例）。

### 前端 UI 層（5 處）
1. **題目目錄與定義**：新增 `apps/web/src/store/q<n>WiringCatalog.ts`、`apps/web/src/data/q<n>ActionGuideData.ts`、`apps/web/src/data/q<n>KnowledgeBase.ts` 與 `apps/web/src/questions/q<n>Definition.ts`（維持 `hasHmi: false`，有 HMI 則設 `builtinHmi`）。
2. **延遲載入與大廳**：於 `apps/web/src/questions/registry.ts` 註冊 `import('./q<n>Definition.js')`，並於 `QuestionLobby.tsx` 切換為 `OPEN`。
3. **接線盤與審核呈現**：若含新常駐硬體，於 `components/wiring/units/` 新增節點並於 `HardwareUnitNodes.tsx` 註冊；於 `auditPresentation.ts` 補齊三態對應。
4. **機台面板與動畫**：新增 `apps/web/src/components/Q<n>PlantPanel.tsx`（複用 `components/hardware/*` 共用擬真器具）並於 `WorkspaceView.tsx` 與 `ActionGuideView.tsx` 掛載 `React.lazy()`。
5. **前端測試**：新增 `apps/web/tests/q<n>-action-guide.test.ts` 與 `q<n>-workspace.test.ts`。
