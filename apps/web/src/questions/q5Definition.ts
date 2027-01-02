import {
  q5GoldenLadderStl,
  q5GoldenNetlist,
  q5TestbenchSuite,
} from '@laddernet/questions/q5';
import {
  Q5_OFFICIAL_RUBRIC_ITEMS,
  Q5_OTHER_DEFECT_RULES,
  Q5_RUBRIC_BY_ID,
  Q5_TUTORIAL_UNITS,
} from '../data/q5ActionGuideData.js';
import { lookupQ5RagRule } from '../data/q5KnowledgeBase.js';
import {
  createQ5BaseNodes,
  createQ5DefaultPlacedComponents,
  createQ5NodesForComponent,
  Q5_COMPONENT_BY_ID,
  Q5_COMPONENT_CATALOG,
} from '../store/q5WiringCatalog.js';
import type { QuestionUiDefinition } from './types.js';

export const Q5_UI_DEFINITION: QuestionUiDefinition = {
  questionId: 'q5',
  code: '01300-10802105',
  shortTitle: '第五題 自動門開閉控制',
  title: '01300 乙級第一站 第五題：自動門開閉控制',
  plcBannerLabel: 'FX3U-32MR PLC -- 第五題（自動門開閉控制）',
  plcModel: 'FX3U_32MR',
  hasExternalPsu: false,
  hasSafetyRelay: false,
  hasHmi: false,
  hasHmiPowerUnit: false,
  hasServoDrive: false,
  hasLoadCellModule: false,
  hasThumbwheelModule: false,
  stageWiringCheckCount: 10,
  complianceClauseLabel: '§6 其它規定',
  functionalCaseCountLabel: '12 大項',
  // 使用者邊界細節 #1：比照 Q3/Q4 僅提供步進 STL 標準示範，避免重複按鈕
  hasTraditionalDemo: false,
  goldenNetlist: q5GoldenNetlist,
  goldenLadder: q5GoldenLadderStl,
  goldenLadderStl: q5GoldenLadderStl,
  testbenchSuite: q5TestbenchSuite,
  watchDevices: [
    { family: 'T', index: 23, address: 'T23', label: '手動反轉2s', preset: 20, unitMs: 100, retentive: false },
    { family: 'T', index: 30, address: 'T30', label: '自動預告10s', preset: 100, unitMs: 100, retentive: false },
    { family: 'T', index: 34, address: 'T34', label: '自動反轉2s', preset: 20, unitMs: 100, retentive: false },
    { family: 'T', index: 50, address: 'T50', label: '§6.5確認', preset: 3, unitMs: 100, retentive: false },
  ],
  actionGuide: {
    otherDefectRules: Q5_OTHER_DEFECT_RULES,
    rubricItems: Q5_OFFICIAL_RUBRIC_ITEMS,
    rubricById: Q5_RUBRIC_BY_ID,
    tutorialUnits: Q5_TUTORIAL_UNITS,
  },
  wiringCatalog: {
    items: Q5_COMPONENT_CATALOG,
    byId: Q5_COMPONENT_BY_ID,
    createBaseNodes: createQ5BaseNodes,
    createDefaultPlacedComponents: createQ5DefaultPlacedComponents,
    createNodesForComponent: createQ5NodesForComponent,
  },
  lookupRagRule: lookupQ5RagRule,
};
