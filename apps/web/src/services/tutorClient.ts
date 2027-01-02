import { TAIWAN_01300_GLOSSARY } from '../data/q1KnowledgeBase.js';
import type { TutorRuntimeConfig } from './tutorConfig.js';

export interface TutorChatPayloadMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type TutorClientErrorKind =
  | 'DISABLED'
  | 'ABORTED'
  | 'NETWORK'
  | 'HTTP_ERROR'
  | 'EMPTY_RESPONSE';

export class TutorClientError extends Error {
  public readonly kind: TutorClientErrorKind;
  public readonly statusCode?: number;

  constructor(
    kind: TutorClientErrorKind,
    message: string,
    statusCode?: number,
  ) {
    super(message);
    this.name = 'TutorClientError';
    this.kind = kind;
    if (statusCode !== undefined) {
      this.statusCode = statusCode;
    }
  }
}

export interface StreamTutorChatParams {
  config: TutorRuntimeConfig;
  messages: ReadonlyArray<TutorChatPayloadMessage>;
  signal?: AbortSignal;
  onContentDelta?: (delta: string) => void;
  onReasoningDelta?: (delta: string) => void;
  /** 供單元測試注入假 fetch，確保嚴格驗證無網路連線行為 */
  fetchImpl?: typeof fetch;
}

export interface StreamTutorChatResult {
  content: string;
  reasoning: string;
  aborted: boolean;
}

/**
 * 預設繁體中文蘇格拉底式教學 System Prompt：
 * - 嚴格採用台灣勞動部 01300 工業配線乙級技檢術語與三菱 FX 八進位規範
 * - 首輪引導排查根因與邏輯思考，不直接暴雷整份完整答案程式碼
 * - 與 core-slicer/src/tutor-actions.ts 及 docs/MODEL_FINETUNING_PLAN.md 100% 欄位對齊
 */
export const TUTOR_SOCRATIC_SYSTEM_PROMPT = [
  '你是台灣勞動部「01300 工業配線乙級技術士術科」LadderNet 專屬 AI 助教（鎖定三菱電機 FX3U 系列 PLC）。',
  '請嚴格遵守以下教學與工程鐵則：',
  '1. 全程使用繁體中文與台灣 01300 技檢標準術語（自保持、互鎖、常開 a 接點、常閉 b 接點、積熱電驛 TH-RY、電磁接觸器 MC、安全電驛 SR、步進階梯圖 STL/RET、源型 PNP / 漏型 NPN）。',
  '2. 嚴格遵守三菱 FX 八進位定址（X0–X7、X10–X17、X20–X27、Y0–Y7、Y10–Y17），絕不捏造 X8/X9/Y8/Y9 或上下文未出現的元件與階梯號。',
  '3. 採「蘇格拉底式引導教學」：第 1 輪回覆優先幫學生定位跨層線索（外部接線 NO/NC、電源域、COM 群組、階梯號 R#、計時器／狀態轉移），點出關鍵矛盾並拋出 1–2 個引導思考問題，不要首輪直接暴雷貼出整份完整答案階梯圖；若學生已嘗試修正並追問，再逐步給予明確修改步驟。',
  '4. 同時核對 [WIRING]、[PLC]、[LIVE]、[GRADE] 與後續輪次附帶的 [STATE-DIFF]，務必精準引用實際的 R# 行號、X/Y 位址與實體器具代號。若模型支援內部思考（<think>），請保持推演極度精簡（≤ 150 字），將主要篇幅留給清楚的繁體中文引導回覆。',
  '5. 當需要引導學生查看特定元件、階梯、HMI、機台操作件或動作導覽單元時，請在回覆最尾端附加一個 ```laddernet-actions JSON 陣列區塊（最多 3 個最精準的動作，且所有 ID 必須嚴格取自當前快照允許清單）：',
  '```laddernet-actions',
  '[',
  '  { "type": "JUMP_WIRING", "label": "檢查 TH1 接線", "nodeId": "dev_TH1", "pinId": "plc_x3" },',
  '  { "type": "JUMP_LADDER", "label": "查看 R4 階梯", "rungIndex": 4 },',
  '  { "type": "JUMP_HMI", "label": "檢查 HMI PL1", "targetId": "PL1" },',
  '  { "type": "HIGHLIGHT_PLANT", "label": "操作盤測試 PB1", "componentId": "PB1", "hint": "按壓 PB1 觀察反應" },',
  '  { "type": "OPEN_GUIDE_CARD", "label": "複習動作導覽", "unitId": "unit-1-power-cos" }',
  ']',
  '```',
  '   欄位規範：JUMP_WIRING 用 nodeId（可選 pinId）；JUMP_LADDER 用整數 rungIndex；JUMP_HMI 僅第 2 題可用且用 targetId；HIGHLIGHT_PLANT 用 componentId（可選 hint）；OPEN_GUIDE_CARD 用 unitId。若不需跳轉則省略該區塊。',
  '',
  '【台灣 01300 技檢關鍵術語表】',
  TAIWAN_01300_GLOSSARY,
].join('\n');

interface OpenAiStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      reasoning?: string | null;
    };
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
}

function processSseDataLine(
  dataStr: string,
  state: { content: string; reasoning: string },
  onContentDelta?: (delta: string) => void,
  onReasoningDelta?: (delta: string) => void,
): void {
  const trimmed = dataStr.trim();
  if (!trimmed || trimmed === '[DONE]') return;
  try {
    const parsed = JSON.parse(trimmed) as OpenAiStreamChunk;
    const choice = parsed.choices?.[0];
    if (!choice) return;
    const delta = choice.delta;
    if (delta !== undefined) {
      const rChunk =
        typeof delta.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string'
            ? delta.reasoning
            : '';
      if (rChunk) {
        state.reasoning += rChunk;
        onReasoningDelta?.(rChunk);
      }
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        state.content += delta.content;
        onContentDelta?.(delta.content);
      }
      return;
    }
    const msg = choice.message;
    if (msg !== undefined) {
      if (typeof msg.reasoning_content === 'string' && msg.reasoning_content.length > 0) {
        state.reasoning += msg.reasoning_content;
        onReasoningDelta?.(msg.reasoning_content);
      }
      if (typeof msg.content === 'string' && msg.content.length > 0) {
        state.content += msg.content;
        onContentDelta?.(msg.content);
      }
    }
  } catch {
    // 忽略非 JSON 心跳或註解行
  }
}

/**
 * 免金鑰 OpenAI 相容 SSE 串流請求（支援 Mac mini mlx_lm.server 與 Ubuntu BFF /api/tutor/chat）。
 * 當 config.enabled 為 false 或 apiUrl 為空時嚴格拒絕執行，保證 0 網路請求。
 */
export async function streamTutorChat({
  config,
  messages,
  signal,
  onContentDelta,
  onReasoningDelta,
  fetchImpl = fetch,
}: StreamTutorChatParams): Promise<StreamTutorChatResult> {
  if (!config.enabled || !config.apiUrl.trim()) {
    throw new TutorClientError(
      'DISABLED',
      '目前為公開離線版本，未設定專屬 AI 助教後端（VITE_TUTOR_API_URL），已禁止發出遠端請求。',
    );
  }

  let response: Response;
  try {
    response = await fetchImpl(config.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({
        model: config.model,
        stream: true,
        temperature: 0.25,
        max_tokens: 2048,
        messages,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { content: '', reasoning: '', aborted: true };
    }
    if (err instanceof Error && err.name === 'AbortError') {
      return { content: '', reasoning: '', aborted: true };
    }
    throw new TutorClientError(
      'NETWORK',
      `無法連線至專屬 AI 助教後端（${config.apiUrl}）：${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new TutorClientError(
      'HTTP_ERROR',
      `AI 助教後端回傳錯誤（HTTP ${response.status}）：${errBody.slice(0, 220) || response.statusText}`,
      response.status,
    );
  }

  const state = { content: '', reasoning: '' };
  const contentType = response.headers.get('content-type') ?? '';

  // 非串流 JSON 後端備援解析
  if (contentType.includes('application/json') && !contentType.includes('event-stream')) {
    const jsonText = await response.text();
    processSseDataLine(jsonText, state, onContentDelta, onReasoningDelta);
    if (!state.content.trim() && !state.reasoning.trim()) {
      throw new TutorClientError('EMPTY_RESPONSE', 'AI 助教後端回傳空內容。');
    }
    return { ...state, aborted: false };
  }

  if (!response.body) {
    const fallbackText = await response.text();
    for (const rawLine of fallbackText.split(/\r?\n/)) {
      if (rawLine.startsWith('data:')) {
        processSseDataLine(rawLine.slice(5), state, onContentDelta, onReasoningDelta);
      }
    }
    return { ...state, aborted: false };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('data:')) {
          processSseDataLine(line.slice(5), state, onContentDelta, onReasoningDelta);
        }
      }
    }
    buffer += decoder.decode();
    if (buffer.trim().startsWith('data:')) {
      processSseDataLine(buffer.trim().slice(5), state, onContentDelta, onReasoningDelta);
    }
  } catch (err) {
    if (
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError') ||
      signal?.aborted
    ) {
      return { ...state, aborted: true };
    }
    throw new TutorClientError(
      'NETWORK',
      `串流傳輸中斷：${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore lock release error
    }
  }

  if (!state.content.trim() && !state.reasoning.trim()) {
    throw new TutorClientError('EMPTY_RESPONSE', 'AI 助教串流結束但未收到回覆文字。');
  }

  return { ...state, aborted: false };
}
