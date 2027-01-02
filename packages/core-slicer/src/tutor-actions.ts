import { normalizeTutorQuestionKey } from './tutor-context.js';

export type TutorAction =
  | { type: 'JUMP_WIRING'; label: string; nodeId: string; pinId?: string }
  | { type: 'JUMP_LADDER'; label: string; rungIndex: number; device?: string }
  | { type: 'JUMP_HMI'; label: string; targetId: string }
  | { type: 'HIGHLIGHT_PLANT'; label: string; componentId: string; hint?: string }
  | { type: 'OPEN_GUIDE_CARD'; label: string; unitId: string };

export interface TutorActionWhitelist {
  /** 題號（僅 'q2' / '01300-10802102' 允許 JUMP_HMI） */
  questionId: string;
  /** 當前階梯圖有效階數（合法 rungIndex 為 0 <= idx < rungCount） */
  rungCount: number;
  /** 合法接線節點 ID（可含 React Flow ID 如 dev_PB1 / plc_unit 與元件 ID 如 PB1） */
  wiringNodeIds: ReadonlySet<string>;
  /** 選填：合法端子 pinId（如 plc_x0、plc_ss） */
  wiringPinIds?: ReadonlySet<string>;
  /** 選填：Q2 HMI 元件 targetId / id */
  hmiTargetIds?: ReadonlySet<string>;
  /** 該題模擬盤實體器具 ID（如 PB1、TH1、CB1、PXS1、SMC_OL） */
  plantComponentIds: ReadonlySet<string>;
  /** 該題關卡 0 教學單元或評分項 ID */
  guideUnitIds: ReadonlySet<string>;
}

export interface ExtractTutorActionsOptions {
  /** 是否仍在 SSE 串流中（true 時偵測到未完成圍欄立即隱藏） */
  isStreaming?: boolean;
  /** 最多保留按鈕數（預設 6） */
  maxActions?: number;
}

export interface ExtractTutorActionsResult {
  /** 已移除 laddernet-actions 區塊後的乾淨回覆文字 */
  displayText: string;
  /** 通過白名單驗證之合法跳轉按鈕 */
  actions: TutorAction[];
  /** 被白名單靜默過濾的非法／幻覺項目數 */
  droppedCount: number;
  /** 是否偵測到尚未閉合的 laddernet-actions 串流區塊 */
  hasPendingActionBlock: boolean;
}

export interface SplitThinkingResult {
  thinking: string;
  answer: string;
  isThinkingOpen: boolean;
}

const FENCE_OPEN_RE = /```[ \t]*laddernet-actions[ \t]*(?:\r?\n|$)/i;
const PARTIAL_TAIL_FENCE_RE = /\r?\n?```[ \t]*l(?:a(?:d(?:d(?:e(?:r(?:n(?:e(?:t(?:-a(?:c(?:t(?:i(?:o(?:n(?:s)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?[ \t]*$/i;

/**
 * 串流安全拆解模型 `<think>...</think>` 思考過程：
 * - 支援串流中途尚未出現 `</think>`（自動將思考內容歸入 thinking 並回傳 isThinkingOpen=true）；
 * - 支援多段思考區塊，確保正文 `answer` 零標籤殘留。
 */
export function splitThinkingContent(rawText: string): SplitThinkingResult {
  if (!rawText) {
    return { thinking: '', answer: '', isThinkingOpen: false };
  }

  const thinkChunks: string[] = [];
  let answer = '';
  let cursor = 0;
  let isThinkingOpen = false;
  const lower = rawText.toLowerCase();

  while (cursor < rawText.length) {
    const openIdx = lower.indexOf('<think>', cursor);
    if (openIdx < 0) {
      answer += rawText.slice(cursor);
      break;
    }

    answer += rawText.slice(cursor, openIdx);
    const bodyStart = openIdx + '<think>'.length;
    const closeIdx = lower.indexOf('</think>', bodyStart);
    if (closeIdx < 0) {
      thinkChunks.push(rawText.slice(bodyStart));
      isThinkingOpen = true;
      break;
    }

    thinkChunks.push(rawText.slice(bodyStart, closeIdx));
    cursor = closeIdx + '</think>'.length;
  }

  return {
    thinking: thinkChunks.map((c) => c.trim()).filter(Boolean).join('\n\n'),
    answer: answer.replace(/<\/think>/gi, '').trim(),
    isThinkingOpen,
  };
}

function buildCaseInsensitiveLookup(
  set: ReadonlySet<string> | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  if (set === undefined) return map;
  for (const val of set) {
    const trimmed = val.trim();
    if (trimmed.length > 0) {
      map.set(trimmed.toUpperCase(), trimmed);
    }
  }
  return map;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonEmptyString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readInteger(val: unknown): number | null {
  if (typeof val === 'number' && Number.isInteger(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim().replace(/^R/i, '');
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }
  }
  return null;
}

function actionDedupKey(action: TutorAction): string {
  switch (action.type) {
    case 'JUMP_WIRING':
      return `W:${action.nodeId}:${action.pinId ?? ''}`;
    case 'JUMP_LADDER':
      return `L:${action.rungIndex}:${action.device ?? ''}`;
    case 'JUMP_HMI':
      return `H:${action.targetId}`;
    case 'HIGHLIGHT_PLANT':
      return `P:${action.componentId}`;
    case 'OPEN_GUIDE_CARD':
      return `G:${action.unitId}`;
  }
}

function validateCandidateAction(
  raw: unknown,
  questionKey: string,
  rungCount: number,
  wiringNodes: Map<string, string>,
  wiringPins: Map<string, string>,
  hmiTargets: Map<string, string>,
  plantComponents: Map<string, string>,
  guideUnits: Map<string, string>,
): TutorAction | null {
  if (!isRecord(raw)) return null;
  const type = readNonEmptyString(raw.type)?.toUpperCase();
  const label = readNonEmptyString(raw.label);
  if (type === null || label === null) return null;
  const safeLabel = label.slice(0, 48);

  if (type === 'JUMP_WIRING') {
    const rawNodeId = readNonEmptyString(raw.nodeId);
    if (rawNodeId === null) return null;
    const matchedNode =
      wiringNodes.get(rawNodeId.toUpperCase()) ??
      wiringNodes.get(`DEV_${rawNodeId.toUpperCase()}`);
    if (matchedNode === undefined) return null;

    const rawPinId = readNonEmptyString(raw.pinId);
    if (rawPinId !== null) {
      if (wiringPins.size > 0) {
        const matchedPin = wiringPins.get(rawPinId.toUpperCase());
        if (matchedPin === undefined) return null;
        return { type: 'JUMP_WIRING', label: safeLabel, nodeId: matchedNode, pinId: matchedPin };
      }
      return { type: 'JUMP_WIRING', label: safeLabel, nodeId: matchedNode, pinId: rawPinId };
    }
    return { type: 'JUMP_WIRING', label: safeLabel, nodeId: matchedNode };
  }

  if (type === 'JUMP_LADDER') {
    // 防呆容錯：標準欄位為 rungIndex，亦相容未微調模型偶發輸出之 rung 簡稱
    const idx = readInteger(raw.rungIndex ?? raw.rung);
    if (idx === null || idx < 0 || idx >= rungCount) return null;
    const device = readNonEmptyString(raw.device);
    return device !== null
      ? { type: 'JUMP_LADDER', label: safeLabel, rungIndex: idx, device }
      : { type: 'JUMP_LADDER', label: safeLabel, rungIndex: idx };
  }

  if (type === 'JUMP_HMI') {
    // 全站僅第 2 題有可繪製 HMI 關卡，其餘題目一律靜默過濾
    if (questionKey !== 'q2') return null;
    const rawTarget = readNonEmptyString(raw.targetId);
    if (rawTarget === null) return null;
    const matchedTarget = hmiTargets.get(rawTarget.toUpperCase());
    if (matchedTarget === undefined) return null;
    return { type: 'JUMP_HMI', label: safeLabel, targetId: matchedTarget };
  }

  if (type === 'HIGHLIGHT_PLANT') {
    const rawComp = readNonEmptyString(raw.componentId);
    if (rawComp === null) return null;
    const matchedComp = plantComponents.get(rawComp.toUpperCase());
    if (matchedComp === undefined) return null;
    const hint = readNonEmptyString(raw.hint);
    return hint !== null
      ? { type: 'HIGHLIGHT_PLANT', label: safeLabel, componentId: matchedComp, hint: hint.slice(0, 80) }
      : { type: 'HIGHLIGHT_PLANT', label: safeLabel, componentId: matchedComp };
  }

  if (type === 'OPEN_GUIDE_CARD') {
    const rawUnit = readNonEmptyString(raw.unitId);
    if (rawUnit === null) return null;
    const matchedUnit = guideUnits.get(rawUnit.toUpperCase());
    if (matchedUnit === undefined) return null;
    return { type: 'OPEN_GUIDE_CARD', label: safeLabel, unitId: matchedUnit };
  }

  return null;
}

/**
 * 串流安全 `laddernet-actions` 跳轉按鈕解析與白名單過濾器：
 * - 串流過程中一偵測到 ```` ```laddernet-actions ````（或尾端未完成起頭）即自 displayText 隱藏，絕不裸露未完成 JSON；
 * - 回覆閉合後逐筆比對題號與元件白名單，非法／越界／幻覺按鈕一律靜默過濾。
 */
export function extractTutorActions(
  rawText: string,
  whitelist: TutorActionWhitelist,
  options?: ExtractTutorActionsOptions,
): ExtractTutorActionsResult {
  const isStreaming = options?.isStreaming === true;
  const maxActions = Math.max(1, options?.maxActions ?? 6);

  const openMatch = FENCE_OPEN_RE.exec(rawText);
  if (openMatch === null) {
    if (isStreaming && PARTIAL_TAIL_FENCE_RE.test(rawText)) {
      return {
        displayText: rawText.replace(PARTIAL_TAIL_FENCE_RE, '').trimEnd(),
        actions: [],
        droppedCount: 0,
        hasPendingActionBlock: true,
      };
    }
    return {
      displayText: rawText.trimEnd(),
      actions: [],
      droppedCount: 0,
      hasPendingActionBlock: false,
    };
  }

  const fenceStart = openMatch.index;
  const bodyStart = fenceStart + openMatch[0].length;
  const closeIdx = rawText.indexOf('```', bodyStart);

  if (closeIdx < 0) {
    // 串流進行中或模型尚未收尾圍欄：立即隱藏原始 JSON 並標記待完成
    return {
      displayText: rawText.slice(0, fenceStart).trimEnd(),
      actions: [],
      droppedCount: 0,
      hasPendingActionBlock: true,
    };
  }

  const before = rawText.slice(0, fenceStart).trimEnd();
  const after = rawText.slice(closeIdx + 3).trimStart();
  const displayText =
    before && after ? `${before}\n\n${after}` : (before || after).trim();

  const jsonBody = rawText.slice(bodyStart, closeIdx).trim();
  if (!jsonBody) {
    return {
      displayText,
      actions: [],
      droppedCount: 0,
      hasPendingActionBlock: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonBody);
  } catch {
    return {
      displayText,
      actions: [],
      droppedCount: 1,
      hasPendingActionBlock: false,
    };
  }

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.actions)
      ? parsed.actions
      : [];

  if (rawList.length === 0) {
    return {
      displayText,
      actions: [],
      droppedCount: Array.isArray(parsed) ? 0 : 1,
      hasPendingActionBlock: false,
    };
  }

  const questionKey = normalizeTutorQuestionKey(whitelist.questionId);
  const wiringNodes = buildCaseInsensitiveLookup(whitelist.wiringNodeIds);
  const wiringPins = buildCaseInsensitiveLookup(whitelist.wiringPinIds);
  const hmiTargets = buildCaseInsensitiveLookup(whitelist.hmiTargetIds);
  const plantComponents = buildCaseInsensitiveLookup(whitelist.plantComponentIds);
  const guideUnits = buildCaseInsensitiveLookup(whitelist.guideUnitIds);

  const actions: TutorAction[] = [];
  const seen = new Set<string>();
  let droppedCount = 0;

  for (const item of rawList) {
    const validated = validateCandidateAction(
      item,
      questionKey,
      whitelist.rungCount,
      wiringNodes,
      wiringPins,
      hmiTargets,
      plantComponents,
      guideUnits,
    );
    if (validated === null) {
      droppedCount += 1;
      continue;
    }
    const key = actionDedupKey(validated);
    if (seen.has(key)) continue;
    seen.add(key);
    actions.push(validated);
    if (actions.length >= maxActions) break;
  }

  return {
    displayText,
    actions,
    droppedCount,
    hasPendingActionBlock: false,
  };
}
