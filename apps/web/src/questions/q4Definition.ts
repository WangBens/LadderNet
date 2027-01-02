import {
  q4BuiltinHmi,
  q4GoldenLadderStl,
  q4GoldenNetlist,
  q4TestbenchSuite,
} from '@laddernet/questions/q4';
import {
  Q4_OFFICIAL_RUBRIC_ITEMS,
  Q4_OTHER_DEFECT_RULES,
  Q4_RUBRIC_BY_ID,
  Q4_TUTORIAL_UNITS,
} from '../data/q4ActionGuideData.js';
import { lookupQ4RagRule } from '../data/q4KnowledgeBase.js';
import {
  createQ4BaseNodes,
  createQ4DefaultPlacedComponents,
  createQ4NodesForComponent,
  Q4_COMPONENT_BY_ID,
  Q4_COMPONENT_CATALOG,
} from '../store/q4WiringCatalog.js';
import type { QuestionUiDefinition } from './types.js';

/**
 * 01300 第四題「粉料秤重控制系統」前端 UI 定義（Phase 6.2）：
 * - hasHmi: false（不考自繪 HMI，維持 4 關卡：0 動作導覽 ｜ 1 外部接線 → 2 撰寫階梯圖 → 3 機台模擬與批改）
 * - hasHmiPowerUnit: true（關卡 1 配置 7 吋 HMI DC 24V 電源座）
 * - hasLoadCellModule: true（關卡 1 配置永宏 FBs-1HLC5 秤重模組 CH2 RS-485）
 * - hasThumbwheelModule: true（關卡 1 配置 4 位 BCD 指撥開關模組 DSW）
 * - plcModel: 'FX3U_32MR_COMM'（上排 +24V/0V/S/S/X0–X17、下排 COM1–COM4 混壓、右側 CH2 RS-485）
 * - builtinHmi: q4BuiltinHmi（關卡 0 與關卡 3 內建圖 4-7 單頁 7 吋 HMI）
 */
export const Q4_UI_DEFINITION: QuestionUiDefinition = {
  questionId: 'q4',
  code: '01300 乙級第一站 · 第四題',
  shortTitle: '第 4 題「粉料秤重控制」',
  title: '01300 工業配線乙級 · 第 4 題「粉料秤重控制系統」',
  plcBannerLabel: 'FX3U-32MR 混壓通訊型 PLC -- 第四題',
  plcModel: 'FX3U_32MR_COMM',
  hasSafetyRelay: false,
  hasHmi: false,
  hasHmiPowerUnit: true,
  hasServoDrive: false,
  hasLoadCellModule: true,
  hasThumbwheelModule: true,
  stageWiringCheckCount: 10,
  complianceClauseLabel: '§2 其它規定',
  functionalCaseCountLabel: '5 大項',
  hasTraditionalDemo: false,
  goldenNetlist: q4GoldenNetlist,
  builtinHmi: q4BuiltinHmi,
  goldenLadder: q4GoldenLadderStl,
  goldenLadderStl: q4GoldenLadderStl,
  testbenchSuite: q4TestbenchSuite,
  watchDevices: [
    { family: 'T', index: 21, address: 'T21', label: '手關5s', preset: 50, unitMs: 100, retentive: false },
    { family: 'T', index: 31, address: 'T31', label: '殘料15s', preset: 150, unitMs: 100, retentive: false },
    { family: 'T', index: 36, address: 'T36', label: '自動5s', preset: 50, unitMs: 100, retentive: false },
    { family: 'T', index: 38, address: 'T38', label: '間隔3s', preset: 30, unitMs: 100, retentive: false },
    { family: 'T', index: 39, address: 'T39', label: '冷卻10s', preset: 100, unitMs: 100, retentive: false },
    { family: 'T', index: 46, address: 'T46', label: '復電5s', preset: 50, unitMs: 100, retentive: false },
    { family: 'C', index: 0, address: 'C0', label: '3次計數', preset: 3, retentive: false },
  ],
  actionGuide: {
    otherDefectRules: Q4_OTHER_DEFECT_RULES,
    rubricItems: Q4_OFFICIAL_RUBRIC_ITEMS,
    rubricById: Q4_RUBRIC_BY_ID,
    tutorialUnits: Q4_TUTORIAL_UNITS,
  },
  wiringCatalog: {
    items: Q4_COMPONENT_CATALOG,
    byId: Q4_COMPONENT_BY_ID,
    createBaseNodes: createQ4BaseNodes,
    createDefaultPlacedComponents: createQ4DefaultPlacedComponents,
    createNodesForComponent: createQ4NodesForComponent,
  },
  lookupRagRule: lookupQ4RagRule,
};
