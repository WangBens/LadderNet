# Mac mini（16GB Apple Silicon）本機 MLX AI 助教測試指南

本指南說明如何在 **16GB Apple Silicon Mac mini** 上以 `mlx-lm` 啟動未微調原版 **`Qwen3.5-9B`（4-bit）** OpenAI 相容伺服器，並搭配 Vite 開發代理與 `.env.local` 直接驗證 Phase M1 的多輪側邊抽屜、SSE 串流、`<think>` 摺疊與 5 種跨關卡跳轉按鈕。

> **重要安全提醒**：
> - 所有本機設定僅寫入 `.env.local`（已受 `.gitignore` 嚴格保護），**切勿提交至 GitHub**。
> - `mlx_lm.server` 預設僅綁定 `127.0.0.1`（本機 loopback），請勿綁定 `0.0.0.0` 直接對公網開放。
> - GitHub Pages 公開版建置不設定 `VITE_TUTOR_API_URL`，維持 100% 純瀏覽器離線模式，絕不會連線至您的 Mac mini。

---

## 步驟 1：安裝 `mlx-lm` 虛擬環境

建議使用 `uv`（或內建 `python3 -m venv`）建立獨立環境：

```bash
# 方式 A：使用 uv（推薦，速度最快）
mkdir -p ~/laddernet-mlx && cd ~/laddernet-mlx
uv venv --python 3.12 .venv
source .venv/bin/activate
uv pip install -U mlx-lm

# 方式 B：使用標準 venv
python3 -m venv ~/laddernet-mlx/.venv
source ~/laddernet-mlx/.venv/bin/activate
pip install -U pip mlx-lm
```

---

## 步驟 2：啟動原版 `Qwen3.5-9B`（4-bit）OpenAI 相容伺服器

在 16GB 記憶體的 Mac mini 上，4-bit 量化 `Qwen3.5-9B` 約佔用 5.5 GB 統一記憶體，可順暢支援多輪串流推論：

```bash
source ~/laddernet-mlx/.venv/bin/activate

mlx_lm.server \
  --model mlx-community/Qwen3.5-9B-4bit \
  --host 127.0.0.1 \
  --port 8080 \
  --max-tokens 2048
```

> 若首次執行需下載模型權重（約 5.5 GB），或您已有本機已下載的相容 4-bit MLX 模型（例如 `mlx-community/Qwen3.5-4B-4bit` 供快速冒煙測試），直接替換 `--model` 參數即可。

### 驗證推論伺服器 SSE 串流正常

另開一個終端機執行：

```bash
curl -N http://127.0.0.1:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "mlx-community/Qwen3.5-9B-4bit",
    "stream": true,
    "messages": [
      { "role": "user", "content": "請用繁體中文一句話說明三菱 FX PLC 的 X/Y 八進位定址規則。" }
    ]
  }'
```

看到連續 `data: {"choices":[{"delta":...}]}` 串流輸出並以 `data: [DONE]` 結尾即表示推論服務正常就緒。

---

## 步驟 3：設定 `.env.local` 並啟動 LadderNet（首選 Vite Dev Proxy，零 CORS 問題）

`apps/web/vite.config.ts` 已內建開發期代理規則（僅於 `vite dev` 生效，絕不進入正式建置產物）：
- `/api/tutor/chat` → 自動轉發至 `http://127.0.0.1:8080/v1/chat/completions`（可由 `TUTOR_DEV_PROXY_TARGET` 覆寫）

此路徑與未來 Ubuntu BFF 正式路徑 `/api/tutor/chat` 完全一致，且屬同源請求，**完全避開瀏覽器跨 Port CORS 預檢問題**：

```bash
cd /Users/wangbens/Projects/LadderNet

cat > .env.local <<'EOF'
VITE_TUTOR_API_URL=/api/tutor/chat
VITE_TUTOR_MODEL=mlx-community/Qwen3.5-9B-4bit
TUTOR_DEV_PROXY_TARGET=http://127.0.0.1:8080
EOF

# 確認 .env.local 確實受 .gitignore 保護（不會出現在 git status）
git check-ignore -v .env.local

# 啟動前端開發伺服器（Vite 會讀取根目錄或 apps/web 內的 .env.local；建議於 apps/web 亦放置或直接放 apps/web/.env.local）
cp .env.local apps/web/.env.local
pnpm --filter @laddernet/web dev
```

> **注意**：Vite 預設以專案根目錄（即 `apps/web/`）為 `envDir`，因此請務必將 `.env.local` 放置於 `apps/web/.env.local`（`.gitignore` 的 `.env.local` 規則會同時保護根目錄與所有子目錄）。

---

## 步驟 4：實機驗證 Phase M1 功能清單

開啟瀏覽器前往 `http://localhost:5173/LadderNet/`：

1. 進入任意題目（例如第 1 題或第 6 題），確認頂部工具列右側出現 **「AI 助教」** 按鈕（無需輸入任何 API Key）。
2. 點擊「AI 助教」喚出右側滑出式抽屜，確認不遮擋左側操作區，可邊改線／改程式邊追問。
3. 送出問題，確認：
   - 第 1 輪訊息氣泡顯示「已附 5 層精簡快照」；
   - 即時 SSE 串流吐字、可點「停止」中斷生成；
   - 若模型輸出 `<think>...</think>` 或 `reasoning_content`，自動收合為預設摺疊的「檢視推演過程」膠囊；
   - 若回覆尾端附帶合法 ```` ```laddernet-actions ```` 按鈕，串流時不閃現原始 JSON，結束後渲染跳轉按鈕並可點擊跨關卡切換與觸發 2.5 秒醒目發光框。
4. 在不修改任何接線／程式下追問第 2 輪，確認不再重複送出快照；接著改動任一條接線或階梯後再追問，確認訊息氣泡顯示「已附最新 `[STATE-DIFF]`」。
5. 進關卡 3 執行「交卷批改」並點擊失敗項「AI 跨層除錯」，確認直接開啟抽屜並呈現 `core-slicer` 切片與「一鍵送出詢問此失敗項」。

### 驗證公開版（GitHub Pages 離線模式）隔離
移除或暫時改名 `apps/web/.env.local` 後重啟 `pnpm --filter @laddernet/web dev`（或執行 `pnpm build && pnpm --filter @laddernet/web preview`）：
- 頂部「AI 助教」鈕完全消失；
- 批改失敗項點擊「跨層除錯（離線）」僅開啟純瀏覽器離線切片檢視，Network 面板 0 筆遠端 AI 請求。
