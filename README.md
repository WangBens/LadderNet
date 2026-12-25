# LadderNet

台灣勞動部 **01300 工業配線乙級技術士術科** 瀏覽器端 PLC 模擬、黑箱自動批改與跨層 AI 除錯平台。

- **線上展示（GitHub Pages）**：https://wangbens.github.io/LadderNet/

## 系統架構（三層解耦）

- **實體面板層（`packages/core-plant`）**：純 TypeScript 無 DOM 物理模型，包含 ISO 13849-1 Cat. 4 雙通道安全電驛（`SafetyRelayModel`）、三段輸送帶位移與工件流動（`Q1PlantModel`）、積熱電驛與接觸器輔助接點回饋，完全不感知 PLC I/O 位址。
- **動態接線層（`packages/core-wiring`）**：基於 Graphology 無向圖預編譯求解器（`createWiringSolver`），計算 DC 24V 控制迴路、Sink/Source（`S/S`）極性判定、多組同類接點（`contactIndex`）、硬體串聯切斷與即時短路防呆。
- **PLC 邏輯層（`packages/core-plc`）**：三菱 FX 系列嚴格八進位定址（`X0–X37`, `Y0–Y37`）、結構化 Ladder AST 編譯器（PLC-DSL）與確定性三階段掃描堆疊式虛擬機（`PlcVM`）。
- **自動批改引擎（`packages/core-grader` + `data/questions`）**：固定步長 `dtMs = 20` 黑箱無頭批改、1Hz 反相交互閃爍檢核、§4 硬體合規探測與官方雙軌（主要 0 容錯／次要 65 項容錯 ≤ 13）評分。
- **互動前端工作台（`apps/web`）**：React + TypeScript + Vite（`base: '/LadderNet/'`），整合 React Flow 動態接線盤、GX Works2 傳統快捷鍵結構化階梯圖編輯器（`Zustand + Immer + zundo` 50 步歷程）、SVG 機台操作板與輸送帶動畫、一鍵交卷批改面板。

## 開發狀態

- [x] **Phase 1**：純 TypeScript 雙環境核心引擎（`packages/core-wiring`、`packages/core-plc`）與跨層整合測試（無 UI）
- [x] **Phase 2**：`core-plant`、`core-grader`、01300 第一題官方 11 大項 Testbench 與黃金示範解答、React 前端工作台與 GitHub Pages 自動部署
- [x] **Phase 2.5**：GX Works2 風格 2D 柵格拉線階梯圖編輯器（`astToGrid` / `gridToAst` / `evaluateGridPowerFlow`、`F4` 轉換與未編譯灰底、三合一拉線模式與橫縱線即時導通高亮）
- [ ] **Phase 3**：`core-slicer` 反向程式切片器、跨層 AI 除錯介面（BYOK）與 `ai-pipeline` 合成錯題資料集
- [ ] **Phase 4**：01300 全 6 題擴充與 LoRA 微調模型部署

## 本機開發指令

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
pnpm --filter @laddernet/web dev
```

## 規格文件

- [docs/AGENT_RULES.md](docs/AGENT_RULES.md)
- [docs/SPEC.md](docs/SPEC.md)
- [docs/ISA_AND_CONTRACTS.md](docs/ISA_AND_CONTRACTS.md)
- [docs/Q1_GROUND_TRUTH.md](docs/Q1_GROUND_TRUTH.md)
