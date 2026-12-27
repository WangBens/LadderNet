import type { FailureReportItem, TestbenchSuite } from '@laddernet/core-grader';
import type { LadderProgram, WatchDeviceSpec } from '@laddernet/core-plc';
import type { Netlist, WiringNode } from '@laddernet/core-wiring';
import type {
  OfficialRubricItem,
  RubricCaseId,
  TutorialUnitSpec,
} from '../data/q1ActionGuideData.js';
import type { Q1RagRuleEntry } from '../data/q1KnowledgeBase.js';
import type {
  PlacedComponentState,
  Q1ComponentCatalogItem,
  Q1ComponentId,
} from '../store/wiringCatalog.js';

export interface QuestionActionGuideBundle {
  otherDefectRules: ReadonlyArray<{
    code: string;
    severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
    clause: string;
  }>;
  rubricItems: ReadonlyArray<OfficialRubricItem>;
  rubricById: Readonly<Record<RubricCaseId, OfficialRubricItem>>;
  tutorialUnits: ReadonlyArray<TutorialUnitSpec>;
}

export interface QuestionWiringCatalogBundle {
  items: ReadonlyArray<Q1ComponentCatalogItem>;
  byId: Readonly<Record<Q1ComponentId, Q1ComponentCatalogItem>>;
  createBaseNodes: () => WiringNode[];
  createDefaultPlacedComponents: () => PlacedComponentState[];
  createNodesForComponent: (
    id: Q1ComponentId,
    contactTypeOverride?: 'NO' | 'NC',
  ) => WiringNode[];
}

/**
 * Phase 3.5：前端多題插件規格介面（QuestionUiDefinition）：
 * 未來新增第 2～6 題與開頭獨立「選題入口頁」只需實作並註冊一份 QuestionUiDefinition，
 * 工作區 Store、動作導覽、批改與 AI 除錯面板皆自動切換，零 if/else 耦合。
 */
export interface QuestionUiDefinition {
  questionId: string;
  code: string;
  shortTitle: string;
  title: string;
  goldenNetlist: Netlist;
  goldenLadder: LadderProgram;
  goldenLadderStl: LadderProgram;
  testbenchSuite: TestbenchSuite;
  /** 關卡 0 動作導覽預設動態軟元件監看清單（取代硬編碼） */
  watchDevices: ReadonlyArray<WatchDeviceSpec>;
  actionGuide: QuestionActionGuideBundle;
  wiringCatalog: QuestionWiringCatalogBundle;
  lookupRagRule: (failure: FailureReportItem) => Q1RagRuleEntry;
}
