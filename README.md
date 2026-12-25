# LadderNet

台灣勞動部 **01300 工業配線乙級技術士術科** 瀏覽器端 PLC 模擬、黑箱自動批改與跨層 AI 除錯平台。

## 系統架構（三層解耦）

- **實體面板層（Physical Plant / Testbench）**：只操作與檢核實體器具名稱（`PB1`, `PB2`, `PB6`, `MC1`, `PL1`, `BZ` 等），不綁定 PLC I/O 編號。
- **動態接線層（`packages/core-wiring`）**：基於 Graphology 無向圖求解 DC 24V 控制迴路、Sink/Source（`S/S`）極性判定、多組同類接點（`contactIndex`）、硬體串聯切斷與短路防呆。
- **PLC 邏輯層（`packages/core-plc`）**：三菱 FX 系列嚴格八進位定址（`X0–X37`, `Y0–Y37`）、結構化 Ladder AST 編譯器（PLC-DSL）與確定性三階段掃描堆疊式虛擬機（`PlcVM`）。

## 開發狀態

- [x] **Phase 1**：純 TypeScript 雙環境核心引擎（`packages/core-wiring`、`packages/core-plc`）與跨層整合測試（無 UI）
- [ ] **Phase 2**：`core-plant`、`core-grader`、React 前端（React Flow + 結構化階梯圖編輯器 + SVG 動畫）與 GitHub Pages 部署
- [ ] **Phase 3**：`core-slicer` 反向程式切片器、跨層 AI 除錯介面（BYOK）與 `ai-pipeline` 合成錯題資料集
- [ ] **Phase 4**：01300 全 6 題擴充與 LoRA 微調模型部署

## 本機開發指令

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```

## 規格文件

- [docs/AGENT_RULES.md](docs/AGENT_RULES.md)
- [docs/SPEC.md](docs/SPEC.md)
- [docs/ISA_AND_CONTRACTS.md](docs/ISA_AND_CONTRACTS.md)
