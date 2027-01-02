import {
  q6GoldenLadderStl,
  q6GoldenNetlistNpn,
  q6GoldenNetlistPnp,
  q6TestbenchSuite,
} from '@laddernet/questions/q6';
import {
  Q6_OFFICIAL_RUBRIC_ITEMS,
  Q6_OTHER_DEFECT_RULES,
  Q6_RUBRIC_BY_ID,
  Q6_TUTORIAL_UNITS,
} from '../data/q6ActionGuideData.js';
import { lookupQ6RagRule } from '../data/q6KnowledgeBase.js';
import {
  createQ6BaseNodes,
  createQ6DefaultPlacedComponents,
  createQ6NodesForComponent,
  Q6_COMPONENT_BY_ID,
  Q6_COMPONENT_CATALOG,
} from '../store/q6WiringCatalog.js';
import type { QuestionUiDefinition } from './types.js';

export const Q6_UI_DEFINITION: QuestionUiDefinition = {
  questionId: 'q6',
  code: '01300-10802106',
  shortTitle: '第六題 污水池排放控制',
  title: '01300 乙級第一站 第六題：污水池排放控制',
  plcBannerLabel: 'FX3U-32MR PLC -- 第六題（污水池排放控制 · PNP / NPN 雙模式）',
  plcModel: 'FX3U_32MR',
  hasExternalPsu: false,
  hasSafetyRelay: false,
  hasHmi: false,
  hasHmiPowerUnit: false,
  hasServoDrive: false,
  hasLoadCellModule: false,
  hasThumbwheelModule: false,
  hasSmcStarter: true,
  hasInverter: true,
  supportsPlcInputTypeSwitch: true,
  dcComGroups: ['COM4'],
  stageWiringCheckCount: 10,
  complianceClauseLabel: '§六 / §七 其它規定',
  functionalCaseCountLabel: '7 大項',
  hasTraditionalDemo: false,
  goldenNetlist: q6GoldenNetlistPnp,
  goldenNetlistByPolarity: {
    PNP: q6GoldenNetlistPnp,
    NPN: q6GoldenNetlistNpn,
  },
  goldenLadder: q6GoldenLadderStl,
  goldenLadderStl: q6GoldenLadderStl,
  testbenchSuite: q6TestbenchSuite,
  watchDevices: [],
  actionGuide: {
    otherDefectRules: Q6_OTHER_DEFECT_RULES,
    rubricItems: Q6_OFFICIAL_RUBRIC_ITEMS,
    rubricById: Q6_RUBRIC_BY_ID,
    tutorialUnits: Q6_TUTORIAL_UNITS,
  },
  wiringCatalog: {
    items: Q6_COMPONENT_CATALOG,
    byId: Q6_COMPONENT_BY_ID,
    createBaseNodes: createQ6BaseNodes,
    createDefaultPlacedComponents: createQ6DefaultPlacedComponents,
    createNodesForComponent: createQ6NodesForComponent,
  },
  lookupRagRule: lookupQ6RagRule,
};
