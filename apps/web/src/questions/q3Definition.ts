import {
  q3BuiltinHmi,
  q3GoldenLadderStl,
  q3GoldenNetlist,
  q3TestbenchSuite,
} from '@laddernet/questions/q3';
import {
  Q3_OFFICIAL_RUBRIC_ITEMS,
  Q3_OTHER_DEFECT_RULES,
  Q3_RUBRIC_BY_ID,
  Q3_TUTORIAL_UNITS,
} from '../data/q3ActionGuideData.js';
import { lookupQ3RagRule } from '../data/q3KnowledgeBase.js';
import {
  createQ3BaseNodes,
  createQ3DefaultPlacedComponents,
  createQ3NodesForComponent,
  Q3_COMPONENT_BY_ID,
  Q3_COMPONENT_CATALOG,
} from '../store/q3WiringCatalog.js';
import type { QuestionUiDefinition } from './types.js';

/**
 * 01300 第三題「多段行程教導運轉定位與顯示控制」前端 UI 定義：
 * - hasHmi: false（不考自繪 HMI，維持 4 關卡：0 動作導覽 ｜ 1 外部接線 → 2 撰寫階梯圖 → 3 機台模擬與批改）
 * - hasHmiPowerUnit: true（關卡 1 仍配置 7 吋 HMI DC 24V 電源端子座）
 * - hasServoDrive: true（關卡 1 配置士林 SDE-010A2 伺服驅動器 CN1 端子組）
 * - plcModel: 'FX3U_32MT'（隱藏內部 24V/0V，上排 S/S + X0–X17、下排 COM1–COM3 電晶體汲極輸出）
 * - builtinHmi: q3BuiltinHmi（關卡 0 與關卡 3 內建官方雙頁 7 吋觸控 HMI）
 */
export const Q3_UI_DEFINITION: QuestionUiDefinition = {
  questionId: 'q3',
  code: '01300 乙級第一站 · 第三題',
  shortTitle: '第 3 題「多段行程定位」',
  title: '01300 工業配線乙級 · 第 3 題「多段行程教導運轉定位與顯示控制」',
  plcBannerLabel: 'FX3U-32MT 電晶體型 PLC -- 第三題',
  plcModel: 'FX3U_32MT',
  hasSafetyRelay: false,
  hasHmi: false,
  hasHmiPowerUnit: true,
  hasServoDrive: true,
  stageWiringCheckCount: 10,
  complianceClauseLabel: '§9 其他規定',
  functionalCaseCountLabel: '9 大項',
  hasTraditionalDemo: false,
  goldenNetlist: q3GoldenNetlist,
  builtinHmi: q3BuiltinHmi,
  goldenLadder: q3GoldenLadderStl,
  goldenLadderStl: q3GoldenLadderStl,
  testbenchSuite: q3TestbenchSuite,
  watchDevices: [
    { family: 'T', index: 1, address: 'T1', label: '5s延遲', preset: 50, unitMs: 100, retentive: false },
    { family: 'T', index: 20, address: 'T20', label: '連續TC', preset: 40, unitMs: 100, retentive: false },
    { family: 'T', index: 11, address: 'T11', label: 'B停留', preset: 60, unitMs: 100, retentive: false },
    { family: 'T', index: 13, address: 'T13', label: 'C停留', preset: 30, unitMs: 100, retentive: false },
    { family: 'T', index: 15, address: 'T15', label: 'D停留', preset: 90, unitMs: 100, retentive: false },
    { family: 'T', index: 17, address: 'T17', label: 'A停留', preset: 60, unitMs: 100, retentive: false },
    { family: 'C', index: 253, address: 'C253', label: '手搖輪', preset: 0, retentive: false },
  ],
  actionGuide: {
    otherDefectRules: Q3_OTHER_DEFECT_RULES,
    rubricItems: Q3_OFFICIAL_RUBRIC_ITEMS,
    rubricById: Q3_RUBRIC_BY_ID,
    tutorialUnits: Q3_TUTORIAL_UNITS,
  },
  wiringCatalog: {
    items: Q3_COMPONENT_CATALOG,
    byId: Q3_COMPONENT_BY_ID,
    createBaseNodes: createQ3BaseNodes,
    createDefaultPlacedComponents: createQ3DefaultPlacedComponents,
    createNodesForComponent: createQ3NodesForComponent,
  },
  lookupRagRule: lookupQ3RagRule,
};
