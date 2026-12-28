import type { FailureReportItem, TestbenchSuite } from '@laddernet/core-grader';
import type { PhysicalActionType } from '@laddernet/core-plant';
import type {
  HmiScreenConfig,
  LadderProgram,
  PlcMemory,
  WatchDeviceSpec,
} from '@laddernet/core-plc';
import type { Netlist, WiringNode } from '@laddernet/core-wiring';
import type { Q1RagRuleEntry } from '../data/q1KnowledgeBase.js';
import type {
  PlacedComponentState,
  Q1ComponentCatalogItem,
} from '../store/wiringCatalog.js';

export interface GenericRubricRow {
  order: string;
  operation: string;
  steadyOn: string;
  flashing: string;
  timing: string;
  primaryMotors: string;
}

export interface GenericOfficialRubricItem {
  caseId: string;
  title: string;
  primaryChecksCount: number;
  secondaryWeight: number;
  otherDefectClause?: string;
  rows: GenericRubricRow[];
}

export interface GenericTutorialPresetAction {
  action: PhysicalActionType;
  target: string;
  value?: string | boolean;
  advanceMs?: number;
}

export interface GenericTutorialStepSpec<TSnapshot = unknown> {
  id: string;
  title: string;
  rubricCaseId: string;
  rubricStepLabel: string;
  rubricRowIndices: number[];
  getActiveRubricRowIndex?: (
    snap: TSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  otherDefectWarning?: string;
  targetControl: string | null;
  highlightHint?: string;
  actionPrompt: string;
  observePrompt: string;
  autoPauseBeforeAction: boolean;
  autoDemoActions: GenericTutorialPresetAction[];
  fastForwardMs?: number;
  isActionTriggered?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => boolean;
  isCompleted: (snap: TSnapshot, mem: PlcMemory | null) => boolean;
  factoryWhy: {
    headline: string;
    reason: string;
  };
}

export interface GenericTutorialUnitSpec<TSnapshot = unknown> {
  id: string;
  unitNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: string[];
  setupActions?: GenericTutorialPresetAction[];
  steps: GenericTutorialStepSpec<TSnapshot>[];
}

export interface QuestionActionGuideBundle<TSnapshot = unknown> {
  otherDefectRules: ReadonlyArray<{
    code: string;
    severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
    clause: string;
  }>;
  rubricItems: ReadonlyArray<GenericOfficialRubricItem>;
  rubricById: Readonly<Record<string, GenericOfficialRubricItem>>;
  tutorialUnits: ReadonlyArray<GenericTutorialUnitSpec<TSnapshot>>;
}

export interface QuestionWiringCatalogBundle {
  items: ReadonlyArray<Q1ComponentCatalogItem>;
  byId: Readonly<Record<string, Q1ComponentCatalogItem>>;
  createBaseNodes: () => WiringNode[];
  createDefaultPlacedComponents: () => PlacedComponentState[];
  createNodesForComponent: (
    id: string,
    contactTypeOverride?: 'NO' | 'NC',
  ) => WiringNode[];
}

/**
 * Phase 4.2：多題插件規格介面（QuestionUiDefinition）
 * 統一驅動 Q1（4 關卡，含安全電驛 XPS-AF）與 Q2（5 關卡，含 7 吋 HMI 視覺設計器）。
 */
export interface QuestionUiDefinition {
  questionId: string;
  code: string;
  shortTitle: string;
  title: string;
  hasHmi: boolean;
  hasSafetyRelay: boolean;
  plcBannerLabel: string;
  stageWiringCheckCount: number;
  hasTraditionalDemo: boolean;
  goldenNetlist: Netlist;
  goldenHmi?: HmiScreenConfig;
  goldenLadder: LadderProgram;
  goldenLadderStl: LadderProgram;
  testbenchSuite: TestbenchSuite;
  /** 關卡 0 動作導覽預設動態軟元件監看清單 */
  watchDevices: ReadonlyArray<WatchDeviceSpec>;
  actionGuide: QuestionActionGuideBundle;
  wiringCatalog: QuestionWiringCatalogBundle;
  lookupRagRule: (failure: FailureReportItem) => Q1RagRuleEntry;
}
