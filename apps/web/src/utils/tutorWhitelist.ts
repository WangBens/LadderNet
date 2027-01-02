import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import {
  normalizeTutorQuestionKey,
  type TutorActionWhitelist,
  type TutorQuestionKey,
} from '@laddernet/core-slicer';
import type { Netlist } from '@laddernet/core-wiring';
import type { QuestionUiDefinition } from '../questions/types.js';
import type { PlacedComponentState } from '../store/wiringCatalog.js';

const PLANT_COMPONENTS_BY_QUESTION: Readonly<Record<TutorQuestionKey, ReadonlyArray<string>>> = {
  q1: [
    'NFB', 'CB1', 'CB2', 'PB1', 'PB2', 'PB6', 'COS', 'VS',
    'TH1', 'TH1_TEST', 'TH1_RESET', 'TH2', 'TH2_TEST', 'TH2_RESET', 'TH3', 'TH3_TEST', 'TH3_RESET',
    'MC1', 'MC2', 'MC3', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'BZ', 'SR',
  ],
  q2: [
    'NFB', 'CB1', 'CB2', 'COS2', 'EMS', 'VS', 'AS', 'WATER_LEVEL', 'LS1D', 'LS1U',
    'TH1', 'TH1_TEST', 'TH1_RESET', 'TH2', 'TH2_TEST', 'TH2_RESET',
    'MC1', 'MC2', 'BZ', 'PB1', 'PB2', 'COS1', 'HMI_PB1', 'HMI_PB2', 'HMI_COS1',
    'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6',
  ],
  q3: [
    'NFB', 'EMS', 'COS1', 'COS2', 'VS', 'MPG', 'DOG', 'LSL', 'LSR',
    'START', 'STOP', 'HOME', 'SAVE', 'JOG+', 'JOG-', 'MOVE_STEP', 'MC1', 'SLIDE', 'SERVO',
  ],
  q4: [
    'NFB', 'PB1', 'PB2', 'PB3', 'PB4', 'EMS', 'TH', 'TH_TEST', 'TH_RESET',
    'COS4', 'LT1', 'LT2', 'LT3', 'COS5', 'LS-G', 'DSW', 'LOADCELL', 'VR',
    'MC1', 'MC2', 'PL1', 'PL2', 'PL3', 'BZ',
  ],
  q5: [
    'NFB', 'CB1', 'CB2', 'COS', 'PB1', 'PB2', 'PB3', 'TH', 'TH_TEST', 'TH_RESET',
    'PH', 'LS1', 'LS2', 'VS', 'AS', 'MC1', 'MC2', 'PL1', 'PL2', 'PL3', 'PL4', 'BZ',
  ],
  q6: [
    'NFB', 'COS', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PB6', 'EMS',
    'WATER_LEVEL', 'PXS1', 'PXS2', 'PXS3', 'PXS4', 'PXS5', 'PXS6',
    'SMC_OL', 'SMC_OL_TEST', 'SMC_OL_RESET', 'INV_OL', 'INV_OL_TEST', 'INV_OL_RESET',
    'MC1', 'MC2', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'SV', 'BZ',
  ],
};

export interface BuildTutorWhitelistArgs {
  questionUi: QuestionUiDefinition;
  netlist: Netlist;
  placedComponents: ReadonlyArray<PlacedComponentState>;
  program: LadderProgram;
  hmiConfig: HmiScreenConfig | null;
}

/**
 * 依據當前題目、實際網表、已擺放元件、階梯圖與（Q2）HMI 組態建立嚴格白名單，
 * 確保模型輸出的 `laddernet-actions` 按鈕 100% 對應真實存在的節點／階號／元件／單元。
 */
export function buildTutorActionWhitelist({
  questionUi,
  netlist,
  placedComponents,
  program,
  hmiConfig,
}: BuildTutorWhitelistArgs): TutorActionWhitelist {
  const qKey = normalizeTutorQuestionKey(questionUi.questionId);

  const wiringNodeIds = new Set<string>(['plc_unit', 'ac_power_source']);
  if (questionUi.hasSafetyRelay) wiringNodeIds.add('sr_unit');
  if (questionUi.hasExternalPsu !== false) wiringNodeIds.add('psu_unit');
  if (questionUi.hasHmiPowerUnit) wiringNodeIds.add('hmi_unit');
  if (questionUi.hasServoDrive) wiringNodeIds.add('servo_drive');
  if (questionUi.hasLoadCellModule) wiringNodeIds.add('loadcell_module');
  if (questionUi.hasThumbwheelModule) wiringNodeIds.add('dsw_module');
  if (questionUi.hasSmcStarter) wiringNodeIds.add('smc_unit');
  if (questionUi.hasInverter) wiringNodeIds.add('inv_unit');

  for (const comp of placedComponents) {
    wiringNodeIds.add(`dev_${comp.id}`);
    wiringNodeIds.add(comp.id);
  }
  for (const item of questionUi.wiringCatalog.items) {
    wiringNodeIds.add(`dev_${item.id}`);
    wiringNodeIds.add(item.id);
    wiringNodeIds.add(item.physicalComponentId);
  }

  const wiringPinIds = new Set<string>();
  for (const node of netlist.nodes) {
    wiringPinIds.add(node.id);
  }

  const hmiTargetIds = new Set<string>();
  if (questionUi.hasHmi && hmiConfig !== null) {
    for (const el of hmiConfig.elements) {
      hmiTargetIds.add(el.id);
      if ('targetId' in el && typeof el.targetId === 'string') {
        hmiTargetIds.add(el.targetId);
      }
    }
  }

  const plantComponentIds = new Set<string>(PLANT_COMPONENTS_BY_QUESTION[qKey]);

  const guideUnitIds = new Set<string>();
  for (const unit of questionUi.actionGuide.tutorialUnits) {
    guideUnitIds.add(unit.id);
  }
  for (const rubric of questionUi.actionGuide.rubricItems) {
    guideUnitIds.add(rubric.caseId);
  }

  return {
    questionId: qKey,
    rungCount: program.rungs.length,
    wiringNodeIds,
    wiringPinIds,
    ...(questionUi.hasHmi ? { hmiTargetIds } : {}),
    plantComponentIds,
    guideUnitIds,
  };
}

/**
 * 將模型傳回的 `nodeId`（如 `TH1`、`dev_TH1`、`plc_unit`）正規化為 WiringBoard 的 React Flow 節點 ID。
 */
export function resolveWiringFlowNodeId(
  rawNodeId: string,
  placedIds: ReadonlySet<string>,
): string {
  const fixedIds = new Set([
    'plc_unit',
    'ac_power_source',
    'sr_unit',
    'psu_unit',
    'hmi_unit',
    'servo_drive',
    'loadcell_module',
    'dsw_module',
    'smc_unit',
    'inv_unit',
  ]);
  const lower = rawNodeId.trim().toLowerCase();
  if (fixedIds.has(lower)) return lower;
  if (rawNodeId.startsWith('dev_')) return rawNodeId;
  if (placedIds.has(rawNodeId)) return `dev_${rawNodeId}`;
  const upper = rawNodeId.trim().toUpperCase();
  for (const pid of placedIds) {
    if (pid.toUpperCase() === upper) return `dev_${pid}`;
  }
  return `dev_${rawNodeId}`;
}

/**
 * 將 `HIGHLIGHT_PLANT` 的元件 ID 映射到各題 PlantPanel 的 highlightedTarget 識別值
 * （例如 Q1/Q2 的 TH1 自動對齊至 TH1_TEST，Q6 的 PXS1–PXS6 與 SV/PL3 皆能觸發醒目發光）。
 */
export function normalizePlantHighlightTarget(
  questionId: string,
  componentId: string,
): string {
  const qKey = normalizeTutorQuestionKey(questionId);
  const upper = componentId.trim().toUpperCase();

  if (qKey === 'q1') {
    if (upper === 'TH1') return 'TH1_TEST';
    if (upper === 'TH2') return 'TH2_TEST';
    if (upper === 'TH3') return 'TH3_TEST';
    return upper;
  }
  if (qKey === 'q2') {
    if (upper === 'TH1') return 'TH1_TEST';
    if (upper === 'TH2') return 'TH2_TEST';
    if (upper === 'PB1') return 'HMI_PB1';
    if (upper === 'PB2') return 'HMI_PB2';
    if (upper === 'COS1') return 'HMI_COS1';
    return upper;
  }
  if (qKey === 'q4' || qKey === 'q5') {
    if (upper === 'TH') return 'TH_TEST';
    return upper;
  }
  if (qKey === 'q6') {
    if (upper === 'SMC_OL') return 'SMC_OL_TEST';
    if (upper === 'INV_OL') return 'INV_OL_TEST';
    if (upper === 'EMS') return 'PB6';
    if (upper === 'SV') return 'PL3';
    return upper;
  }
  return upper;
}

/**
 * 產出精簡允許動作 ID 清單附註，幫助未微調原版模型也能穩定輸出 100% 合法的 laddernet-actions。
 */
export function formatWhitelistHintForPrompt(
  whitelist: TutorActionWhitelist,
): string {
  const wiringList = Array.from(whitelist.wiringNodeIds)
    .filter((id) => id.startsWith('dev_') || id.endsWith('_unit') || id.endsWith('_drive') || id.endsWith('_module'))
    .slice(0, 14)
    .join(', ');
  const plantList = Array.from(whitelist.plantComponentIds).slice(0, 12).join(', ');
  const guideList = Array.from(whitelist.guideUnitIds).slice(0, 6).join(', ');
  const parts = [
    '[ACTION_IDS]',
    `wiringNodes: ${wiringList || 'plc_unit'}`,
    `ladderRungs: 0..${Math.max(0, whitelist.rungCount - 1)} (count=${whitelist.rungCount})`,
    `plantComponents: ${plantList}`,
    `guideUnits: ${guideList}`,
  ];
  if (whitelist.hmiTargetIds && whitelist.hmiTargetIds.size > 0) {
    parts.push(`hmiTargets: ${Array.from(whitelist.hmiTargetIds).slice(0, 10).join(', ')}`);
  }
  return parts.join('\n');
}
