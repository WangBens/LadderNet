import {
  q1GoldenLadder,
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q1TestbenchSuite,
} from '@laddernet/questions';
import {
  Q1_OFFICIAL_RUBRIC_ITEMS,
  Q1_OTHER_DEFECT_RULES,
  Q1_RUBRIC_BY_ID,
  Q1_TUTORIAL_UNITS,
} from '../data/q1ActionGuideData.js';
import { lookupQ1RagRule } from '../data/q1KnowledgeBase.js';
import {
  createDefaultPlacedComponents,
  createNodesForComponent,
  createPlcAndPowerBaseNodes,
  Q1_COMPONENT_BY_ID,
  Q1_COMPONENT_CATALOG,
  type Q1ComponentId,
} from '../store/wiringCatalog.js';
import type { QuestionActionGuideBundle, QuestionUiDefinition } from './types.js';

export const Q1_UI_DEFINITION: QuestionUiDefinition = {
  questionId: 'q1',
  code: '01300 乙級第一站 · 第一題',
  shortTitle: '第 1 題「自動啟閉控制」',
  title: '01300 工業配線乙級 · 第 1 題「自動啟閉控制」',
  hasHmi: false,
  hasSafetyRelay: true,
  plcBannerLabel: 'FX 3G/3U MR PLC -- 第一題',
  stageWiringCheckCount: 10,
  hasTraditionalDemo: true,
  goldenNetlist: q1GoldenNetlist,
  goldenLadder: q1GoldenLadder,
  goldenLadderStl: q1GoldenLadderStl,
  testbenchSuite: q1TestbenchSuite,
  watchDevices: [
    { family: 'T', index: 250, address: 'T250', label: 'M1→M2', preset: 50, unitMs: 100, retentive: true },
    { family: 'T', index: 251, address: 'T251', label: 'M2→M3', preset: 100, unitMs: 100, retentive: true },
    { family: 'T', index: 252, address: 'T252', label: '清M1', preset: 50, unitMs: 100, retentive: true },
    { family: 'T', index: 253, address: 'T253', label: '清M2', preset: 100, unitMs: 100, retentive: true },
    { family: 'T', index: 254, address: 'T254', label: '清M3', preset: 50, unitMs: 100, retentive: true },
  ],
  actionGuide: {
    otherDefectRules: Q1_OTHER_DEFECT_RULES,
    rubricItems: Q1_OFFICIAL_RUBRIC_ITEMS,
    rubricById: Q1_RUBRIC_BY_ID,
    tutorialUnits: Q1_TUTORIAL_UNITS,
  } as unknown as QuestionActionGuideBundle,
  wiringCatalog: {
    items: Q1_COMPONENT_CATALOG,
    byId: Q1_COMPONENT_BY_ID,
    createBaseNodes: createPlcAndPowerBaseNodes,
    createDefaultPlacedComponents,
    createNodesForComponent: (id, contactTypeOverride) =>
      createNodesForComponent(id as Q1ComponentId, contactTypeOverride),
  },
  lookupRagRule: lookupQ1RagRule,
};
