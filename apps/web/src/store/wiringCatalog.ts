import type { WiringNode } from '@laddernet/core-wiring';

/**
 * 第 1 題上方託盤 18 顆現場 X/Y 元件（大型盤內主體 AC 220V、PSU、PLC、SR 直接常駐畫布）。
 */
export type Q1ComponentId =
  | 'PB2'
  | 'PB1'
  | 'COS'
  | 'TH1'
  | 'TH2'
  | 'TH3'
  | 'MC1'
  | 'MC2'
  | 'MC3'
  | 'MC1_AUX'
  | 'MC2_AUX'
  | 'MC3_AUX'
  | 'PL1'
  | 'PL2'
  | 'PL3'
  | 'PL4'
  | 'PL5'
  | 'BZ';

export type Q1DeviceKind = 'PB' | 'TH' | 'COS' | 'MC_COIL' | 'MC_AUX' | 'PL' | 'BZ';

export interface Q1ComponentCatalogItem {
  id: Q1ComponentId;
  /** 畫布與託盤顯示代號（例：MC1、MC1-a、PL1） */
  shortLabel: string;
  /** 無劇透元件名稱（絕不提示該選 NO 或 NC，亦不劇透串接關係） */
  title: string;
  zone: 'input' | 'output';
  kind: Q1DeviceKind;
  /** 所對應之實體元件 ID（例如 MC1_AUX 對應 MC1） */
  physicalComponentId: string;
  /** 示範接線預載接點型態（僅供載入示範接線用，託盤由考生自行選擇 a/b） */
  goldenContactType?: 'NO' | 'NC';
  defaultPos: { x: number; y: number };
  pinIds: string[];
}

export interface PlacedComponentState {
  id: Q1ComponentId;
  position: { x: number; y: number };
  contactType?: 'NO' | 'NC';
}

export const PLC_INPUT_ADDRESSES = [
  'X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7',
  'X10', 'X11', 'X12', 'X13', 'X14', 'X15', 'X16', 'X17',
  'X20', 'X21', 'X22',
] as const;

export const PLC_COM_GROUPS: ReadonlyArray<{
  comId: string;
  comGroup: string;
  label: string;
  outputs: ReadonlyArray<string>;
}> = [
  { comId: 'plc_com1', comGroup: 'COM1', label: 'COM1', outputs: ['Y0', 'Y1', 'Y2', 'Y3'] },
  { comId: 'plc_com2', comGroup: 'COM2', label: 'COM2', outputs: ['Y4', 'Y5', 'Y6', 'Y7'] },
  { comId: 'plc_com3', comGroup: 'COM3', label: 'COM3', outputs: ['Y10', 'Y11', 'Y12', 'Y13'] },
  { comId: 'plc_com4', comGroup: 'COM4', label: 'COM4', outputs: ['Y14', 'Y15', 'Y16', 'Y17'] },
];

/**
 * 工乙 01300 第 1 題完整 18 顆直式現場電氣符號目錄（無劇透標籤，MC 線圈與 MC-a 輔點獨立拆分）。
 * 所有座標經精算與 PLC 上排 X0–X6 及下排 Y0–Y11 垂直對齊，示範接線可形成整齊水平共線與垂直下拉線。
 */
export const Q1_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入控制直式開關（整齊排成水平列於 PLC 上方，頂部共接 PSU DC 0V 藍線） ===
  {
    id: 'PB2',
    shortLabel: 'PB2',
    title: 'PB2 按鈕',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB2',
    goldenContactType: 'NO',
    defaultPos: { x: 342, y: 42 },
    pinIds: ['pb2_sw_a', 'pb2_sw_b'],
  },
  {
    id: 'PB1',
    shortLabel: 'PB1',
    title: 'PB1 按鈕',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB1',
    goldenContactType: 'NO',
    defaultPos: { x: 426, y: 42 },
    pinIds: ['pb1_sw_a', 'pb1_sw_b'],
  },
  {
    id: 'TH1',
    shortLabel: 'TH1',
    title: 'TH1 積熱電驛',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH1',
    goldenContactType: 'NC',
    defaultPos: { x: 516, y: 42 },
    pinIds: ['th1_sw_a', 'th1_sw_b'],
  },
  {
    id: 'TH2',
    shortLabel: 'TH2',
    title: 'TH2 積熱電驛',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH2',
    goldenContactType: 'NC',
    defaultPos: { x: 604, y: 42 },
    pinIds: ['th2_sw_a', 'th2_sw_b'],
  },
  {
    id: 'TH3',
    shortLabel: 'TH3',
    title: 'TH3 積熱電驛',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH3',
    goldenContactType: 'NC',
    defaultPos: { x: 692, y: 42 },
    pinIds: ['th3_sw_a', 'th3_sw_b'],
  },
  {
    id: 'COS',
    shortLabel: 'COS',
    title: 'COS 切換開關',
    zone: 'input',
    kind: 'COS',
    physicalComponentId: 'COS',
    defaultPos: { x: 786, y: 40 },
    pinIds: ['cos_com', 'cos_1', 'cos_2'],
  },

  // === 輸出負載與獨立接觸器輔助接點（一律直式排列於 PLC 下方，底部統一對齊 y=525 逐點串接 AC N 黃線） ===
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    defaultPos: { x: 252, y: 525 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC2',
    defaultPos: { x: 334, y: 525 },
    pinIds: ['mc2_a', 'mc2_b'],
  },
  {
    id: 'MC3',
    shortLabel: 'MC3',
    title: 'MC3 線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC3',
    defaultPos: { x: 416, y: 525 },
    pinIds: ['mc3_a', 'mc3_b'],
  },
  {
    id: 'MC1_AUX',
    shortLabel: 'MC1-a',
    title: 'MC1 常開輔點',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    defaultPos: { x: 499, y: 420 },
    pinIds: ['mc1_no0_a', 'mc1_no0_b'],
  },
  {
    id: 'MC2_AUX',
    shortLabel: 'MC2-a',
    title: 'MC2 常開輔點',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    defaultPos: { x: 583, y: 420 },
    pinIds: ['mc2_no0_a', 'mc2_no0_b'],
  },
  {
    id: 'MC3_AUX',
    shortLabel: 'MC3-a',
    title: 'MC3 常開輔點',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC3',
    defaultPos: { x: 667, y: 420 },
    pinIds: ['mc3_no0_a', 'mc3_no0_b'],
  },
  {
    id: 'PL1',
    shortLabel: 'PL1',
    title: 'PL1 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL1',
    defaultPos: { x: 500, y: 525 },
    pinIds: ['pl1_a', 'pl1_b'],
  },
  {
    id: 'PL2',
    shortLabel: 'PL2',
    title: 'PL2 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL2',
    defaultPos: { x: 584, y: 525 },
    pinIds: ['pl2_a', 'pl2_b'],
  },
  {
    id: 'PL3',
    shortLabel: 'PL3',
    title: 'PL3 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL3',
    defaultPos: { x: 668, y: 525 },
    pinIds: ['pl3_a', 'pl3_b'],
  },
  {
    id: 'PL4',
    shortLabel: 'PL4',
    title: 'PL4 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL4',
    defaultPos: { x: 756, y: 525 },
    pinIds: ['pl4_a', 'pl4_b'],
  },
  {
    id: 'PL5',
    shortLabel: 'PL5',
    title: 'PL5 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL5',
    defaultPos: { x: 842, y: 525 },
    pinIds: ['pl5_a', 'pl5_b'],
  },
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 蜂鳴器',
    zone: 'output',
    kind: 'BZ',
    physicalComponentId: 'BZ',
    defaultPos: { x: 928, y: 525 },
    pinIds: ['bz_a', 'bz_b'],
  },
];

export const Q1_COMPONENT_BY_ID: Record<Q1ComponentId, Q1ComponentCatalogItem> = Object.fromEntries(
  Q1_COMPONENT_CATALOG.map((item) => [item.id, item]),
) as Record<Q1ComponentId, Q1ComponentCatalogItem>;

export function createDefaultPlacedComponents(): PlacedComponentState[] {
  return Q1_COMPONENT_CATALOG.map((item) => ({
    id: item.id,
    position: { ...item.defaultPos },
    ...(item.goldenContactType !== undefined
      ? { contactType: item.goldenContactType }
      : {}),
  }));
}

/**
 * 建立第 1 題 4 座常駐盤內大型主體之全部基礎節點：
 * 1. 單一控制電源 AC 220V (L / N)（不再設置重複之下方輸出匯流排）
 * 2. 外掛直流電源供應器 PSU (AC L/N → DC 24V+/0V)
 * 3. 安全電驛模組 SR (DC 24V+/0V 供電端 ＋ 3 組獨立乾接點 a1/a2/b1)
 * 4. PLC 本體 (AC L/G/N、內部 24V/0V［Q1 規範停用］、S/S、X0–X22、COM1–COM4 / Y0–Y17)
 */
export function createPlcAndPowerBaseNodes(): WiringNode[] {
  const nodes: WiringNode[] = [
    // PLC 內部 24V/0V（保留節點以偵測誤接與 DC_SOURCE_CONFLICT）
    { id: 'pwr_24v', type: 'POWER_POS' },
    { id: 'pwr_0v', type: 'POWER_GND' },
    // 唯一一組控制電源 AC 220V (L / N)
    { id: 'pwr_ac_l', type: 'POWER_AC_L' },
    { id: 'pwr_ac_n', type: 'POWER_AC_N' },
    // 外掛直流電源供應器 PSU (AC 220V → DC 24V 2A)
    { id: 'psu_ac_l', type: 'PSU_AC_L' },
    { id: 'psu_ac_n', type: 'PSU_AC_N' },
    { id: 'psu_dc_pos', type: 'PSU_DC_POS' },
    { id: 'psu_dc_gnd', type: 'PSU_DC_GND' },
    // 安全電驛模組 SR（常駐盤內主體：含 24VDC 供電端與 3 組獨立乾接點）
    { id: 'sr_dc_pos', type: 'SR_DC_POS' },
    { id: 'sr_dc_gnd', type: 'SR_DC_GND' },
    { id: 'sr_no0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'A' },
    { id: 'sr_no0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'B' },
    { id: 'sr_no1_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'A' },
    { id: 'sr_no1_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'B' },
    { id: 'sr_nc0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NC', contactIndex: 0, pin: 'A' },
    { id: 'sr_nc0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NC', contactIndex: 0, pin: 'B' },
    // PLC 受電與輸入輸出端子
    { id: 'plc_ac_l', type: 'PLC_AC_L' },
    { id: 'plc_ac_n', type: 'PLC_AC_N' },
    { id: 'plc_ac_g', type: 'PLC_AC_G' },
    { id: 'plc_ss', type: 'PLC_SS' },
  ];

  for (const addr of PLC_INPUT_ADDRESSES) {
    nodes.push({ id: `plc_${addr.toLowerCase()}`, type: 'PLC_IN', address: addr });
  }
  for (const grp of PLC_COM_GROUPS) {
    nodes.push({ id: grp.comId, type: 'PLC_COM', comGroup: grp.comGroup });
    for (const yAddr of grp.outputs) {
      nodes.push({
        id: `plc_${yAddr.toLowerCase()}`,
        type: 'PLC_OUT',
        address: yAddr,
        comGroup: grp.comGroup,
      });
    }
  }
  return nodes;
}

export function createNodesForComponent(
  id: Q1ComponentId,
  contactTypeOverride?: 'NO' | 'NC',
): WiringNode[] {
  const item = Q1_COMPONENT_BY_ID[id];
  if (item.kind === 'PB' || item.kind === 'TH') {
    const cType = contactTypeOverride ?? item.goldenContactType ?? 'NO';
    const prefix = item.physicalComponentId.toLowerCase();
    return [
      {
        id: `${prefix}_sw_a`,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        contactIndex: 0,
        pin: 'A',
      },
      {
        id: `${prefix}_sw_b`,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        contactIndex: 0,
        pin: 'B',
      },
    ];
  }
  if (item.kind === 'COS') {
    return [
      { id: 'cos_com', type: 'CONTACT_PIN', componentId: 'COS', contactIndex: 0, pin: 'COM' },
      { id: 'cos_1', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NC', contactIndex: 0, pin: 'B' },
      { id: 'cos_2', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NO', contactIndex: 0, pin: 'B' },
    ];
  }
  if (item.kind === 'MC_AUX') {
    const p = item.physicalComponentId.toLowerCase();
    return [
      {
        id: `${p}_no0_a`,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        contactIndex: 0,
        pin: 'A',
      },
      {
        id: `${p}_no0_b`,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        contactIndex: 0,
        pin: 'B',
      },
    ];
  }
  // MC_COIL / PL / BZ
  const p = item.physicalComponentId.toLowerCase();
  return [
    { id: `${p}_a`, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'A' },
    { id: `${p}_b`, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'B' },
  ];
}
