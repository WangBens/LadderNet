import {
  isRungGridEmpty,
  type HmiScreenConfig,
  type LadderGridProgram,
  type LadderProgram,
} from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import type { PlacedComponentState } from './wiringCatalog.js';

export const WORKSPACE_STORAGE_PREFIX = 'laddernet:workspace:v1:';

/** 相容舊版 Q1 存檔數字欄位（0=導覽, 1=接線, 2=階梯圖, 3=模擬） */
export type PersistedExamStage = 0 | 1 | 2 | 3;

/** Phase 4.2：語意化關卡鍵值，統一驅動第 1 題 4 關卡與第 2 題 5 關卡 */
export type StageKey = 'guide' | 'wiring' | 'hmi' | 'ladder' | 'simulate';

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
}

export interface PersistedWorkspaceV1 {
  version: 1;
  questionId: string;
  savedAt: number;
  /** 舊版 Q1 數字關卡欄位（保持向上相容） */
  stage: PersistedExamStage;
  /** Phase 4.2 語意化關卡鍵值（若缺漏則自動由 stage 推算） */
  stageKey?: StageKey;
  stage2Unlocked: boolean;
  wiringStagePassed: boolean;
  placedComponents: PlacedComponentState[];
  netlist: Netlist;
  /** Phase 4.2：含 HMI 題目（如第 2 題）之 7 吋人機設計與審核狀態 */
  hmiConfig?: HmiScreenConfig;
  hmiStagePassed?: boolean;
  stageLadderUnlocked?: boolean;
  grid: LadderGridProgram;
  compiledProgram: LadderProgram;
  stage3Unlocked: boolean;
  ladderStagePassed: boolean;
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

export function legacyStageToKey(stage: PersistedExamStage): StageKey {
  switch (stage) {
    case 0:
      return 'guide';
    case 1:
      return 'wiring';
    case 2:
      return 'ladder';
    case 3:
      return 'simulate';
  }
}

export function stageKeyToLegacyStage(
  stageKey: StageKey,
): PersistedExamStage {
  switch (stageKey) {
    case 'guide':
      return 0;
    case 'wiring':
    case 'hmi':
      return 1;
    case 'ladder':
      return 2;
    case 'simulate':
      return 3;
  }
}

export function resolveSnapshotStageKey(
  snapshot: PersistedWorkspaceV1,
): StageKey {
  if (
    snapshot.stageKey === 'guide' ||
    snapshot.stageKey === 'wiring' ||
    snapshot.stageKey === 'hmi' ||
    snapshot.stageKey === 'ladder' ||
    snapshot.stageKey === 'simulate'
  ) {
    return snapshot.stageKey;
  }
  return legacyStageToKey(snapshot.stage);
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
  if (raw.stage !== 0 && raw.stage !== 1 && raw.stage !== 2 && raw.stage !== 3) {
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
  if (
    raw.hmiConfig !== undefined &&
    (!isRecord(raw.hmiConfig) || !Array.isArray(raw.hmiConfig.elements))
  ) {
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
 * 依據該題本地自動存檔推算題庫大廳進度徽章（未開始 / 練習中 / 外部接線通過 / HMI 審核通過 / 階梯圖轉換通過 / 術科批改合格）。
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
  const hasAnyHmiWork =
    snap.hmiConfig !== undefined && snap.hmiConfig.elements.length > 0;
  const isHmiQuestion = questionId === 'q2';

  if (snap.lastGradePassed) {
    const summaryText =
      snap.lastGradeSummary !== undefined
        ? `主要 ${snap.lastGradeSummary.primaryPassed}/${snap.lastGradeSummary.primaryTotal} · 次要錯誤 ${snap.lastGradeSummary.secondaryFailed}/${snap.lastGradeSummary.secondaryMaxAllowed}`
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

  if (isHmiQuestion && snap.hmiStagePassed === true) {
    return {
      status: 'HMI_PASSED',
      label: 'HMI 審核通過',
      detail: `已配置 ${snap.hmiConfig?.elements.length ?? 0} 個 HMI 元件 · 可進入關卡 3 寫程式`,
      savedAt: snap.savedAt,
      hasSavedData: true,
    };
  }

  if (snap.wiringStagePassed) {
    return {
      status: 'WIRING_PASSED',
      label: '外部接線通過',
      detail: isHmiQuestion
        ? `已連 ${snap.netlist.edges.length} 條導線 · 可進入關卡 2 繪製 HMI`
        : `已連 ${snap.netlist.edges.length} 條導線 · 可於關卡 2 撰寫階梯圖`,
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
