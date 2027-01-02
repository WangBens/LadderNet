import {
  isRungGridEmpty,
  type HmiScreenConfig,
  type LadderGridProgram,
  type LadderProgram,
} from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import type { PlacedComponentState } from './wiringCatalog.js';

export const WORKSPACE_STORAGE_PREFIX = 'laddernet:workspace:v1:';

export type StageKey = 'guide' | 'wiring' | 'hmi' | 'ladder' | 'simulate';

export type PersistedExamStage = 0 | 1 | 2 | 3 | 4;

export type QuestionProgressStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'WIRING_PASSED'
  | 'HMI_PASSED'
  | 'LADDER_PASSED'
  | 'GRADE_PASSED';

export interface PersistedGradeSummary {
  primaryPassed: number;
  primaryTotal: number;
  secondaryFailed: number;
  secondaryMaxAllowed: number;
  /** Hardening v4：官方功能大項通過數與總大項數（選填以向下相容舊 localStorage 存檔） */
  functionalPassed?: number;
  functionalTotal?: number;
}

export interface PersistedWorkspaceV1 {
  version: 1;
  questionId: string;
  savedAt: number;
  stage: PersistedExamStage;
  /** Phase 4.2：語意化關卡鍵（向下相容舊版僅含 stage 數字之第一題存檔） */
  stageKey?: StageKey;
  stage2Unlocked: boolean;
  wiringStagePassed: boolean;
  /** Phase 4.3：是否使用示範／套用示範接線（僅於清空重接時重置） */
  usedDemoWiring?: boolean;
  /** Phase 8.2：第 6 題使用者自選 PLC 輸入型式（PNP 源型 S/S→0V ｜ NPN 漏型 S/S→+24V，預設 PNP） */
  q6PlcInputType?: 'PNP' | 'NPN';
  placedComponents: PlacedComponentState[];
  netlist: Netlist;
  /** Phase 4.2：含 HMI 題目（如第 2 題）之 7 吋畫面組態與審核進度 */
  hmiConfig?: HmiScreenConfig;
  hmiStagePassed?: boolean;
  stageLadderUnlocked?: boolean;
  /** Phase 4.3：是否使用示範／套用示範 HMI（僅於清空畫布時重置） */
  usedDemoHmi?: boolean;
  grid: LadderGridProgram;
  compiledProgram: LadderProgram;
  stage3Unlocked: boolean;
  ladderStagePassed: boolean;
  /** Phase 5.3：是否載入示範階梯圖（清空重寫或匯入自訂 JSON 時歸 false） */
  usedDemoLadder?: boolean;
  lastGradePassed: boolean;
  lastGradeSummary?: PersistedGradeSummary;
}

export interface LobbyProgressSummary {
  status: QuestionProgressStatus;
  label: string;
  detail: string;
  savedAt: number | null;
  hasSavedData: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function getWorkspaceStorageKey(questionId: string): string {
  return `${WORKSPACE_STORAGE_PREFIX}${questionId}`;
}

/**
 * 安全取得瀏覽器 localStorage（相容 Node Vitest 測試與無痕／禁用儲存環境）。
 */
export function safeGetStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) {
    return override;
  }
  try {
    if (typeof globalThis === 'undefined') return null;
    const candidate = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (
      candidate === undefined ||
      typeof candidate.getItem !== 'function' ||
      typeof candidate.setItem !== 'function' ||
      typeof candidate.removeItem !== 'function'
    ) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidPersistedSnapshot(
  raw: unknown,
  expectedQuestionId: string,
): raw is PersistedWorkspaceV1 {
  if (!isRecord(raw)) return false;
  if (raw.version !== 1) return false;
  if (raw.questionId !== expectedQuestionId) return false;
  if (typeof raw.savedAt !== 'number' || !Number.isFinite(raw.savedAt)) return false;
  if (
    raw.stage !== 0 &&
    raw.stage !== 1 &&
    raw.stage !== 2 &&
    raw.stage !== 3 &&
    raw.stage !== 4
  ) {
    return false;
  }
  if (!Array.isArray(raw.placedComponents)) return false;
  if (
    !isRecord(raw.netlist) ||
    !Array.isArray(raw.netlist.nodes) ||
    !Array.isArray(raw.netlist.edges)
  ) {
    return false;
  }
  if (!isRecord(raw.grid) || !Array.isArray(raw.grid.rungs)) return false;
  if (!isRecord(raw.compiledProgram) || !Array.isArray(raw.compiledProgram.rungs)) {
    return false;
  }
  return true;
}

/**
 * 讀取指定題號之自動存檔；若不存在、環境不支援或 JSON 毀損則安全降級回傳 null。
 */
export function loadWorkspaceSnapshot(
  questionId: string,
  storageOverride?: StorageLike | null,
): PersistedWorkspaceV1 | null {
  const storage = safeGetStorage(storageOverride);
  if (storage === null) return null;

  try {
    const rawText = storage.getItem(getWorkspaceStorageKey(questionId));
    if (rawText === null || rawText.trim() === '') return null;
    const parsed: unknown = JSON.parse(rawText);
    if (!isValidPersistedSnapshot(parsed, questionId)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 儲存指定題號之工作區快照（含嚴格 try/catch 防止容量上限或無痕模式拋錯）。
 */
export function saveWorkspaceSnapshot(
  snapshot: PersistedWorkspaceV1,
  storageOverride?: StorageLike | null,
): boolean {
  const storage = safeGetStorage(storageOverride);
  if (storage === null) return false;

  try {
    const serialized = JSON.stringify(snapshot);
    storage.setItem(getWorkspaceStorageKey(snapshot.questionId), serialized);
    return true;
  } catch {
    return false;
  }
}

/**
 * 清除指定題號之工作區快照。
 */
export function clearWorkspaceSnapshot(
  questionId: string,
  storageOverride?: StorageLike | null,
): void {
  const storage = safeGetStorage(storageOverride);
  if (storage === null) return;
  try {
    storage.removeItem(getWorkspaceStorageKey(questionId));
  } catch {
    // 忽略儲存區拒絕存取例外
  }
}

/**
 * 依據該題本地自動存檔推算題庫大廳進度徽章（未開始 / 練習中 / 外部接線通過 / 階梯圖轉換通過 / 術科批改合格）。
 */
export function getLobbyProgressSummary(
  questionId: string,
  storageOverride?: StorageLike | null,
): LobbyProgressSummary {
  const snap = loadWorkspaceSnapshot(questionId, storageOverride);
  if (snap === null) {
    return {
      status: 'NOT_STARTED',
      label: '尚未開始',
      detail: '點擊進入關卡 0 動作導覽或關卡 1 開始接線',
      savedAt: null,
      hasSavedData: false,
    };
  }

  const hasNonEmptyLadder =
    snap.compiledProgram.rungs.length > 0 ||
    snap.grid.rungs.some((r) => !isRungGridEmpty(r));
  const hasAnyWiringWork =
    snap.netlist.edges.length > 0 || snap.placedComponents.length > 0;
  const hasAnyHmiWork = (snap.hmiConfig?.elements.length ?? 0) > 0;

  if (snap.lastGradePassed) {
    const s = snap.lastGradeSummary;
    const summaryText =
      s !== undefined
        ? s.functionalPassed !== undefined && s.functionalTotal !== undefined
          ? `功能 ${s.functionalPassed}/${s.functionalTotal} 大項通過 · 次要錯誤 ${s.secondaryFailed}/${s.secondaryMaxAllowed}`
          : `主要檢核點 ${s.primaryPassed}/${s.primaryTotal} · 次要錯誤 ${s.secondaryFailed}/${s.secondaryMaxAllowed}`
        : '全項黑箱批改通過';
    return {
      status: 'GRADE_PASSED',
      label: '術科批改合格',
      detail: summaryText,
      savedAt: snap.savedAt,
      hasSavedData: true,
    };
  }

  if (snap.ladderStagePassed && snap.compiledProgram.rungs.length > 0) {
    return {
      status: 'LADDER_PASSED',
      label: '階梯圖轉換通過',
      detail: `已完成 ${snap.compiledProgram.rungs.length} 階程式轉換 · 可進入模擬與批改`,
      savedAt: snap.savedAt,
      hasSavedData: true,
    };
  }

  if (snap.hmiStagePassed === true) {
    return {
      status: 'HMI_PASSED',
      label: 'HMI 審核通過',
      detail: `已完成 ${snap.hmiConfig?.elements.length ?? 0} 項 HMI 元件 · 可進入撰寫階梯圖`,
      savedAt: snap.savedAt,
      hasSavedData: true,
    };
  }

  if (snap.wiringStagePassed) {
    return {
      status: 'WIRING_PASSED',
      label: '外部接線通過',
      detail: `已連 ${snap.netlist.edges.length} 條導線 · 可進入下一關卡`,
      savedAt: snap.savedAt,
      hasSavedData: true,
    };
  }

  if (hasAnyWiringWork || hasAnyHmiWork || hasNonEmptyLadder) {
    return {
      status: 'IN_PROGRESS',
      label: '練習中',
      detail: hasAnyWiringWork
        ? `已擺放 ${snap.placedComponents.length} 個元件、${snap.netlist.edges.length} 條導線`
        : hasAnyHmiWork
          ? `已配置 ${snap.hmiConfig?.elements.length ?? 0} 個 HMI 元件`
          : '已建立部分階梯圖草稿',
      savedAt: snap.savedAt,
      hasSavedData: true,
    };
  }

  return {
    status: 'NOT_STARTED',
    label: '尚未開始',
    detail: '點擊進入關卡 0 動作導覽或關卡 1 開始接線',
    savedAt: snap.savedAt,
    hasSavedData: false,
  };
}
