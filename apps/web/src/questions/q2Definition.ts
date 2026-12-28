import {
  q2GoldenHmi,
  q2GoldenLadderStl,
  q2GoldenNetlist,
  q2TestbenchSuite,
} from '@laddernet/questions';
import {
  Q2_OFFICIAL_RUBRIC_ITEMS,
  Q2_OTHER_DEFECT_RULES,
  Q2_RUBRIC_BY_ID,
  Q2_TUTORIAL_UNITS,
} from '../data/q2ActionGuideData.js';
import { lookupQ2RagRule } from '../data/q2KnowledgeBase.js';
import {
  createNodesForQ2Component,
  createQ2BaseNodes,
  createQ2DefaultPlacedComponents,
  Q2_COMPONENT_BY_ID,
  Q2_COMPONENT_CATALOG,
} from '../store/wiringCatalog.js';
import type { QuestionActionGuideBundle, QuestionUiDefinition } from './types.js';

export const Q2_UI_DEFINITION: QuestionUiDefinition = {
  questionId: 'q2',
  code: '01300 乙級第一站 · 第二題',
  shortTitle: '第 2 題「兩部抽水機控制（含 HMI）」',
  title: '01300 工業配線乙級 · 第 2 題「兩部抽水機控制（含 HMI）」',
  hasHmi: true,
  hasSafetyRelay: false,
  plcBannerLabel: 'FX 3G/3U MR PLC -- 第二題',
  stageWiringCheckCount: 9,
  hasTraditionalDemo: false,
  goldenNetlist: q2GoldenNetlist,
  goldenHmi: q2GoldenHmi,
  goldenLadder: q2GoldenLadderStl,
  goldenLadderStl: q2GoldenLadderStl,
  testbenchSuite: q2TestbenchSuite,
  watchDevices: [
    { family: 'C', index: 0, address: 'C0', label: 'COS1模式', preset: 3, unitMs: 100, retentive: false },
    { family: 'T', index: 99, address: 'T99', label: '輸出確認', preset: 20, unitMs: 100, retentive: false },
    { family: 'T', index: 101, address: 'T101', label: '單過BZ', preset: 100, unitMs: 100, retentive: false },
  ],
  actionGuide: {
    otherDefectRules: Q2_OTHER_DEFECT_RULES,
    rubricItems: Q2_OFFICIAL_RUBRIC_ITEMS,
    rubricById: Q2_RUBRIC_BY_ID,
    tutorialUnits: Q2_TUTORIAL_UNITS,
  } as unknown as QuestionActionGuideBundle,
  wiringCatalog: {
    items: Q2_COMPONENT_CATALOG,
    byId: Q2_COMPONENT_BY_ID,
    createBaseNodes: createQ2BaseNodes,
    createDefaultPlacedComponents: createQ2DefaultPlacedComponents,
    createNodesForComponent: createNodesForQ2Component,
  },
  lookupRagRule: lookupQ2RagRule,
};
