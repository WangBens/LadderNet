/**
 * 輕量跳轉目標正規化工具（零 @laddernet/core-slicer 依賴）：
 * 供 WorkspaceView 直接使用，確保首屏與工作區主 chunk 絕不預載 core-slicer 或 TutorDrawer。
 */

function normalizeQKey(questionId: string): 'q1' | 'q2' | 'q3' | 'q4' | 'q5' | 'q6' {
  const lower = questionId.trim().toLowerCase();
  if (lower === 'q6' || lower.endsWith('2106')) return 'q6';
  if (lower === 'q5' || lower.endsWith('2105')) return 'q5';
  if (lower === 'q4' || lower.endsWith('2104')) return 'q4';
  if (lower === 'q3' || lower.endsWith('2103')) return 'q3';
  if (lower === 'q2' || lower.endsWith('2102')) return 'q2';
  return 'q1';
}

const FIXED_WIRING_UNIT_IDS = new Set([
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

/**
 * 將模型傳回的 `nodeId`（如 `TH1`、`dev_TH1`、`plc_unit`）正規化為 WiringBoard 的 React Flow 節點 ID。
 */
export function resolveWiringFlowNodeId(
  rawNodeId: string,
  placedIds: ReadonlySet<string>,
): string {
  const lower = rawNodeId.trim().toLowerCase();
  if (FIXED_WIRING_UNIT_IDS.has(lower)) return lower;
  if (rawNodeId.startsWith('dev_')) return rawNodeId;
  if (placedIds.has(rawNodeId)) return `dev_${rawNodeId}`;
  const upper = rawNodeId.trim().toUpperCase();
  for (const pid of placedIds) {
    if (pid.toUpperCase() === upper) return `dev_${pid}`;
  }
  return `dev_${rawNodeId}`;
}

/**
 * 將 `HIGHLIGHT_PLANT` 的元件 ID 映射到各題 PlantPanel 的 highlightedTarget 識別值。
 */
export function normalizePlantHighlightTarget(
  questionId: string,
  componentId: string,
): string {
  const qKey = normalizeQKey(questionId);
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
