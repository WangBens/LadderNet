import type { FailureReportItem } from '@laddernet/core-grader';
import type { DebugSlice } from '@laddernet/core-slicer';
import {
  TAIWAN_01300_GLOSSARY,
  type Q1RagRuleEntry,
} from '../data/q1KnowledgeBase.js';

export type AiProviderKind = 'openai_compatible' | 'gemini' | 'ollama';

export interface AiByokConfig {
  provider: AiProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface ChatPromptMessage {
  role: 'system' | 'user';
  content: string;
}

export interface AiDebugResponse {
  content: string;
  fromCache: boolean;
  provider: AiProviderKind;
  model: string;
  cacheKey: string;
}

export type AiErrorKind =
  | 'MISSING_KEY'
  | 'CORS_OR_NETWORK'
  | 'AUTH_ERROR'
  | 'RATE_LIMIT'
  | 'API_ERROR';

export class AiClientError extends Error {
  public readonly kind: AiErrorKind;
  public readonly statusCode?: number;

  constructor(kind: AiErrorKind, message: string, statusCode?: number) {
    super(message);
    this.name = 'AiClientError';
    this.kind = kind;
    if (statusCode !== undefined) {
      this.statusCode = statusCode;
    }
  }
}

const CONFIG_STORAGE_KEY = 'laddernet.ai.byok.config.v1';
const CACHE_STORAGE_KEY = 'laddernet.ai.debug.cache.v1';
const MAX_CACHE_ENTRIES = 50;

export const PROVIDER_DEFAULTS: Record<
  AiProviderKind,
  { label: string; baseUrl: string; model: string; requiresKey: boolean; hint: string }
> = {
  gemini: {
    label: 'Google Gemini API',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    requiresKey: true,
    hint: '透過 x-goog-api-key Header 直連官方端點，免費層即可使用（支援瀏覽器 CORS）。',
  },
  openai_compatible: {
    label: 'OpenAI 相容 API',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true,
    hint: '支援 OpenAI、OpenRouter、Groq、Together 或自架 vLLM（需填寫含 /v1 的 Base URL）。',
  },
  ollama: {
    label: '本機 Ollama（免金鑰）',
    baseUrl: 'http://localhost:11434',
    model: 'qwen2.5-coder:7b',
    requiresKey: false,
    hint: '直連本機 Ollama（無須 API Key）。若於 GitHub Pages HTTPS 連線本機，請設定 OLLAMA_ORIGINS。',
  },
};

export function createDefaultAiConfig(
  provider: AiProviderKind = 'gemini',
): AiByokConfig {
  const def = PROVIDER_DEFAULTS[provider];
  return {
    provider,
    baseUrl: def.baseUrl,
    model: def.model,
    apiKey: '',
  };
}

export function loadAiByokConfig(): AiByokConfig {
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return createDefaultAiConfig('gemini');
    const parsed = JSON.parse(raw) as Partial<AiByokConfig>;
    const provider: AiProviderKind =
      parsed.provider === 'openai_compatible' ||
      parsed.provider === 'gemini' ||
      parsed.provider === 'ollama'
        ? parsed.provider
        : 'gemini';
    const def = PROVIDER_DEFAULTS[provider];
    return {
      provider,
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() !== ''
          ? parsed.baseUrl.trim()
          : def.baseUrl,
      model:
        typeof parsed.model === 'string' && parsed.model.trim() !== ''
          ? parsed.model.trim()
          : def.model,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return createDefaultAiConfig('gemini');
  }
}

export function saveAiByokConfig(config: AiByokConfig): void {
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // 忽略隱私模式或配額例外
  }
}

export function clearAiByokKeyOnly(): AiByokConfig {
  const cur = loadAiByokConfig();
  const next: AiByokConfig = { ...cur, apiKey: '' };
  saveAiByokConfig(next);
  return next;
}

interface CacheRecord {
  key: string;
  content: string;
  provider: AiProviderKind;
  model: string;
  savedAt: number;
}

function readCache(): CacheRecord[] {
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? (arr as CacheRecord[]) : [];
  } catch {
    return [];
  }
}

function writeCache(records: CacheRecord[]): void {
  try {
    window.localStorage.setItem(
      CACHE_STORAGE_KEY,
      JSON.stringify(records.slice(-MAX_CACHE_ENTRIES)),
    );
  } catch {
    // 忽略儲存配額例外
  }
}

export function makeDebugCacheKey(
  slice: DebugSlice,
  config: Pick<AiByokConfig, 'provider' | 'model'>,
): string {
  return `${slice.questionId}::${slice.failCode}::${slice.sliceHash}::${config.provider}::${config.model}`;
}

export function getCachedDebugReply(
  slice: DebugSlice,
  config: Pick<AiByokConfig, 'provider' | 'model'>,
): AiDebugResponse | null {
  const key = makeDebugCacheKey(slice, config);
  const found = readCache().find((r) => r.key === key);
  if (!found) return null;
  return {
    content: found.content,
    fromCache: true,
    provider: found.provider,
    model: found.model,
    cacheKey: key,
  };
}

export function clearDebugReplyCache(): void {
  try {
    window.localStorage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * 依據確定性 FailureReportItem、core-slicer DebugSlice 與 01300 官方規則片段，
 * 組裝高精準度、防幻覺之跨層除錯 Prompt（強制使用台灣工業配線乙級技檢術語與三菱 FX 八進位規範）。
 */
export function buildCrossLayerDebugMessages(
  failure: FailureReportItem,
  slice: DebugSlice,
  ragRule: Q1RagRuleEntry,
): ChatPromptMessage[] {
  const system = [
    '你是台灣勞動部「01300 工業配線乙級技術士術科」專屬 PLC 跨層除錯助教（鎖定三菱電機 FX 系列）。',
    '請嚴格遵守以下教學鐵則：',
    '1. 一律使用繁體中文與台灣工乙技檢標準術語（自保持、互鎖、常開 a 接點、常閉 b 接點、積熱電驛 TH-RY、電磁接觸器 MC、安全電驛模組 SR、步進階梯圖 STL/RET）。',
    '2. 嚴格遵守三菱 FX 八進位定址（X0–X7、X10–X17、Y0–Y7、Y10–Y17），絕對禁止捏造 X8/X9/Y8/Y9 或未出現在下方切片中的位址。',
    '3. 必須同時比對「外部接線摘要（NO/NC 與串接關係）」與「精簡 PLC-DSL 切片（附階梯號 R#）」，明確指出跨層錯誤（例如外部接 NC 又寫 ANI 導致雙重反轉、雙線圈覆蓋、漏自保持、急停清除積算計數器、計時設定值錯誤或 STL 轉移目標錯誤）。',
    '4. 請以精簡結構化三段回覆：【一、問題根因定位（指名 R# 與 X/Y 位址）】、【二、為何觸發此失敗日誌】、【三、具體修改步驟（接線或階梯圖）】。',
    '',
    '【台灣工乙技檢關鍵術語表】',
    TAIWAN_01300_GLOSSARY,
  ].join('\n');

  const hintsBlock =
    slice.staticHints.length > 0
      ? slice.staticHints
          .map((h) => `- [${h.severity}] ${h.title}：${h.detail}`)
          .join('\n')
      : '（無額外靜態紅燈警示）';

  const user = [
    `## 1. 題目與官方檢核規範（${ragRule.section}）`,
    `- 試題編號：${slice.questionId}`,
    `- 規範主題：${ragRule.title}`,
    `- 官方動作要求：${ragRule.officialRule}`,
    '',
    '## 2. 黑箱自動批改失敗日誌（FailureReport）',
    `- 測試項目：${failure.caseName}（Step #${failure.stepIndex}，t = ${(failure.timeMs / 1000).toFixed(2)}s）`,
    `- 評分層級：${failure.tier === 'PRIMARY' ? '主要功能（0 容錯）' : '次要功能'}`,
    `- 失敗代碼：${failure.failCode}`,
    `- 異常實體元件：${failure.failedComponent}（反查目標輸出：${slice.targetOutputs.join(', ') || '無'}）`,
    `- 錯誤說明：${failure.errorMsg}`,
    `- 預期狀態：${failure.expected}`,
    `- 實際狀態：${failure.actual}`,
    '',
    '## 3. 跨層外部接線摘要（僅含此切片關聯之 X/Y）',
    slice.wiringSummaryText,
    '',
    `## 4. 反向靜態程式切片（已由 ${slice.totalRungCount} 條階梯精簡為 ${slice.rungs.length} 條，指紋 ${slice.sliceHash}）`,
    '```text',
    slice.dslSliceText,
    '```',
    '',
    '## 5. 確定性跨層靜態線索',
    hintsBlock,
    '',
    '請依據以上真實資料，為考生精準診斷跨層錯誤並提供引導式修正步驟。',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function formatPromptForClipboard(messages: ReadonlyArray<ChatPromptMessage>): string {
  return messages
    .map((m) => `=== ${m.role.toUpperCase()} ===\n${m.content}`)
    .join('\n\n');
}

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function callOpenAiCompatible(
  config: AiByokConfig,
  messages: ReadonlyArray<ChatPromptMessage>,
): Promise<string> {
  const endpoint = `${trimTrailingSlash(config.baseUrl)}/chat/completions`;
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey.trim() !== ''
          ? { Authorization: `Bearer ${config.apiKey.trim()}` }
          : {}),
      },
      body: JSON.stringify({
        model: config.model.trim(),
        temperature: 0.2,
        messages,
      }),
    });
  } catch (err) {
    throw new AiClientError(
      'CORS_OR_NETWORK',
      `無法連線至端點 ${endpoint}（可能為網路離線、CORS 未允許或網址有誤）：${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new AiClientError(
      'AUTH_ERROR',
      `驗證失敗（HTTP ${res.status}），請檢查 API Key 是否正確且具該模型存取權限。`,
      res.status,
    );
  }
  if (res.status === 429) {
    throw new AiClientError(
      'RATE_LIMIT',
      'API 請求頻率或額度達上限（HTTP 429），請稍後再試或切換其他端點。',
      res.status,
    );
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AiClientError(
      'API_ERROR',
      `API 回傳錯誤（HTTP ${res.status}）：${errText.slice(0, 260) || res.statusText}`,
      res.status,
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new AiClientError('API_ERROR', '端點回傳空內容，請確認模型名稱是否正確。');
  }
  return content;
}

async function callGeminiApi(
  config: AiByokConfig,
  messages: ReadonlyArray<ChatPromptMessage>,
): Promise<string> {
  const base = trimTrailingSlash(config.baseUrl || PROVIDER_DEFAULTS.gemini.baseUrl);
  const model = encodeURIComponent(config.model.trim() || PROVIDER_DEFAULTS.gemini.model);
  const endpoint = `${base}/models/${model}:generateContent`;

  const systemMsg = messages.find((m) => m.role === 'system')?.content ?? '';
  const userMsg = messages.find((m) => m.role === 'user')?.content ?? '';

  let res: Response;
  try {
    // API Key 一律置於 Header（x-goog-api-key），不放入 URL Query 避免外洩於瀏覽器紀錄
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey.trim(),
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemMsg }] },
        contents: [{ role: 'user', parts: [{ text: userMsg }] }],
        generationConfig: { temperature: 0.2 },
      }),
    });
  } catch (err) {
    throw new AiClientError(
      'CORS_OR_NETWORK',
      `無法連線至 Google Gemini API：${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new AiClientError(
      'AUTH_ERROR',
      `Gemini API Key 驗證失敗（HTTP ${res.status}），請檢查金鑰是否正確啟用。`,
      res.status,
    );
  }
  if (res.status === 429) {
    throw new AiClientError(
      'RATE_LIMIT',
      'Gemini API 速率或配額已達上限（HTTP 429），請稍候再試。',
      res.status,
    );
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AiClientError(
      'API_ERROR',
      `Gemini API 回傳錯誤（HTTP ${res.status}）：${errText.slice(0, 260) || res.statusText}`,
      res.status,
    );
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();
  if (!text) {
    throw new AiClientError('API_ERROR', 'Gemini 未回傳有效教學內容，請稍後重試。');
  }
  return text;
}

async function callOllamaApi(
  config: AiByokConfig,
  messages: ReadonlyArray<ChatPromptMessage>,
): Promise<string> {
  const endpoint = `${trimTrailingSlash(config.baseUrl || PROVIDER_DEFAULTS.ollama.baseUrl)}/api/chat`;
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model.trim() || PROVIDER_DEFAULTS.ollama.model,
        stream: false,
        options: { temperature: 0.2 },
        messages,
      }),
    });
  } catch (err) {
    throw new AiClientError(
      'CORS_OR_NETWORK',
      `無法連線至本機 Ollama（${endpoint}）。若目前於 HTTPS 網頁（GitHub Pages）使用，請確認 Ollama 已啟動並允許跨網域來源 OLLAMA_ORIGINS：${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AiClientError(
      'API_ERROR',
      `Ollama 回傳錯誤（HTTP ${res.status}）：${errText.slice(0, 260) || res.statusText}`,
      res.status,
    );
  }

  const data = (await res.json()) as {
    message?: { content?: string };
  };
  const content = data.message?.content?.trim();
  if (!content) {
    throw new AiClientError('API_ERROR', 'Ollama 回傳空內容，請確認已拉取指定模型。');
  }
  return content;
}

export async function requestAiCrossLayerDebug(
  config: AiByokConfig,
  failure: FailureReportItem,
  slice: DebugSlice,
  ragRule: Q1RagRuleEntry,
  options?: { bypassCache?: boolean },
): Promise<AiDebugResponse> {
  const cacheKey = makeDebugCacheKey(slice, config);

  if (!options?.bypassCache) {
    const cached = getCachedDebugReply(slice, config);
    if (cached !== null) {
      return cached;
    }
  }

  const def = PROVIDER_DEFAULTS[config.provider];
  if (def.requiresKey && config.apiKey.trim() === '') {
    throw new AiClientError(
      'MISSING_KEY',
      `尚未設定 ${def.label} API Key。請先於上方設定區填入您的金鑰（僅存於本機瀏覽器），或先參考下方「離線跨層提示」與「一鍵複製完整 Prompt」。`,
    );
  }

  const messages = buildCrossLayerDebugMessages(failure, slice, ragRule);
  let content: string;
  if (config.provider === 'gemini') {
    content = await callGeminiApi(config, messages);
  } else if (config.provider === 'ollama') {
    content = await callOllamaApi(config, messages);
  } else {
    content = await callOpenAiCompatible(config, messages);
  }

  const nextRecords = readCache().filter((r) => r.key !== cacheKey);
  nextRecords.push({
    key: cacheKey,
    content,
    provider: config.provider,
    model: config.model,
    savedAt: Date.now(),
  });
  writeCache(nextRecords);

  return {
    content,
    fromCache: false,
    provider: config.provider,
    model: config.model,
    cacheKey,
  };
}
