import type { WiringNode } from '@laddernet/core-wiring';

export type Q1ComponentId =
  | 'PB2'
  | 'PB1'
  | 'COS'
  | 'TH1'
  | 'TH2'
  | 'TH3'
  | 'SR'
  | 'MC1'
  | 'MC2'
  | 'MC3'
  | 'PL1'
  | 'PL2'
  | 'PL3'
  | 'PL4'
  | 'PL5'
  | 'BZ';

export type Q1DeviceKind = 'SWITCH' | 'SR' | 'MC' | 'LOAD';

export interface Q1ComponentCatalogItem {
  id: Q1ComponentId;
  shortLabel: string;
  title: string;
  subtitle: string;
  zone: 'input' | 'output';
  kind: Q1DeviceKind;
  defaultContactType?: 'NO' | 'NC';
  lampColor?: 'green' | 'amber' | 'red' | 'cyan';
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
 * 工乙 01300 第 1 題完整 16 器具元件託盤目錄與教科書級預設佈局座標。
 */
export const Q1_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // 輸入區（PLC 上方與左側）
  {
    id: 'PB2',
    shortLabel: 'PB2',
    title: 'PB2 啟動鈕',
    subtitle: '自復式按鈕',
    zone: 'input',
    kind: 'SWITCH',
    defaultContactType: 'NO',
    defaultPos: { x: 200, y: 20 },
    pinIds: ['pb2_sw_a', 'pb2_sw_b'],
  },
  {
    id: 'PB1',
    shortLabel: 'PB1',
    title: 'PB1 停止鈕',
    subtitle: '自復式清料鈕',
    zone: 'input',
    kind: 'SWITCH',
    defaultContactType: 'NO',
    defaultPos: { x: 350, y: 20 },
    pinIds: ['pb1_sw_a', 'pb1_sw_b'],
  },
  {
    id: 'SR',
    shortLabel: 'SR',
    title: '安全電驛模組 (SR)',
    subtitle: 'EMO 雙通道保護',
    zone: 'input',
    kind: 'SR',
    defaultPos: { x: -165, y: 215 },
    pinIds: ['sr_no0_a', 'sr_no0_b', 'sr_no1_a', 'sr_no1_b', 'sr_nc0_a', 'sr_nc0_b'],
  },
  {
    id: 'TH1',
    shortLabel: 'TH1',
    title: 'TH1 積熱電驛',
    subtitle: 'M1 過載（須 NC）',
    zone: 'input',
    kind: 'SWITCH',
    defaultContactType: 'NC',
    defaultPos: { x: 500, y: 20 },
    pinIds: ['th1_sw_a', 'th1_sw_b'],
  },
  {
    id: 'TH2',
    shortLabel: 'TH2',
    title: 'TH2 積熱電驛',
    subtitle: 'M2 過載（須 NC）',
    zone: 'input',
    kind: 'SWITCH',
    defaultContactType: 'NC',
    defaultPos: { x: 650, y: 20 },
    pinIds: ['th2_sw_a', 'th2_sw_b'],
  },
  {
    id: 'TH3',
    shortLabel: 'TH3',
    title: 'TH3 積熱電驛',
    subtitle: 'M3 過載（須 NC）',
    zone: 'input',
    kind: 'SWITCH',
    defaultContactType: 'NC',
    defaultPos: { x: 800, y: 20 },
    pinIds: ['th3_sw_a', 'th3_sw_b'],
  },
  {
    id: 'COS',
    shortLabel: 'COS',
    title: 'COS 選擇開關',
    subtitle: '1 正常 / 2 測試消音',
    zone: 'input',
    kind: 'SWITCH',
    defaultContactType: 'NO',
    defaultPos: { x: 950, y: 20 },
    pinIds: ['cos_sw_a', 'cos_sw_b'],
  },

  // 輸出與負載區（PLC 下方）
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 電磁接觸器',
    subtitle: 'M1 輸送帶',
    zone: 'output',
    kind: 'MC',
    defaultPos: { x: 40, y: 495 },
    pinIds: ['mc1_a', 'mc1_b', 'mc1_no0_a', 'mc1_no0_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 電磁接觸器',
    subtitle: 'M2 輸送帶',
    zone: 'output',
    kind: 'MC',
    defaultPos: { x: 225, y: 495 },
    pinIds: ['mc2_a', 'mc2_b', 'mc2_no0_a', 'mc2_no0_b'],
  },
  {
    id: 'MC3',
    shortLabel: 'MC3',
    title: 'MC3 電磁接觸器',
    subtitle: 'M3 輸送帶',
    zone: 'output',
    kind: 'MC',
    defaultPos: { x: 410, y: 495 },
    pinIds: ['mc3_a', 'mc3_b', 'mc3_no0_a', 'mc3_no0_b'],
  },
  {
    id: 'PL1',
    shortLabel: 'PL1',
    title: 'PL1 指示燈',
    subtitle: 'M1 運轉（須串 MC1）',
    zone: 'output',
    kind: 'LOAD',
    lampColor: 'green',
    defaultPos: { x: 600, y: 505 },
    pinIds: ['pl1_a', 'pl1_b'],
  },
  {
    id: 'PL2',
    shortLabel: 'PL2',
    title: 'PL2 指示燈',
    subtitle: 'M2 運轉（須串 MC2）',
    zone: 'output',
    kind: 'LOAD',
    lampColor: 'green',
    defaultPos: { x: 715, y: 505 },
    pinIds: ['pl2_a', 'pl2_b'],
  },
  {
    id: 'PL3',
    shortLabel: 'PL3',
    title: 'PL3 指示燈',
    subtitle: 'M3 運轉（須串 MC3）',
    zone: 'output',
    kind: 'LOAD',
    lampColor: 'green',
    defaultPos: { x: 830, y: 505 },
    pinIds: ['pl3_a', 'pl3_b'],
  },
  {
    id: 'PL4',
    shortLabel: 'PL4',
    title: 'PL4 指示燈',
    subtitle: '電源／啟動清料指示',
    zone: 'output',
    kind: 'LOAD',
    lampColor: 'cyan',
    defaultPos: { x: 945, y: 505 },
    pinIds: ['pl4_a', 'pl4_b'],
  },
  {
    id: 'PL5',
    shortLabel: 'PL5',
    title: 'PL5 指示燈',
    subtitle: '過載異常指示',
    zone: 'output',
    kind: 'LOAD',
    lampColor: 'amber',
    defaultPos: { x: 1060, y: 505 },
    pinIds: ['pl5_a', 'pl5_b'],
  },
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 蜂鳴器',
    subtitle: '異常／安全電驛警報',
    zone: 'output',
    kind: 'LOAD',
    lampColor: 'red',
    defaultPos: { x: 1175, y: 505 },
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
    ...(item.defaultContactType !== undefined
      ? { contactType: item.defaultContactType }
      : {}),
  }));
}

export function createPlcAndPowerBaseNodes(): WiringNode[] {
  const nodes: WiringNode[] = [
    { id: 'pwr_24v', type: 'POWER_POS' },
    { id: 'pwr_0v', type: 'POWER_GND' },
    { id: 'pwr_24v_bot', type: 'POWER_POS' },
    { id: 'pwr_0v_bot', type: 'POWER_GND' },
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
  if (item.kind === 'SWITCH') {
    const cType = contactTypeOverride ?? item.defaultContactType ?? 'NO';
    const prefix = id.toLowerCase();
    return [
      { id: `${prefix}_sw_a`, type: 'CONTACT_PIN', componentId: id, contactType: cType, contactIndex: 0, pin: 'A' },
      { id: `${prefix}_sw_b`, type: 'CONTACT_PIN', componentId: id, contactType: cType, contactIndex: 0, pin: 'B' },
    ];
  }
  if (item.kind === 'SR') {
    return [
      { id: 'sr_no0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'A' },
      { id: 'sr_no0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'B' },
      { id: 'sr_no1_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'A' },
      { id: 'sr_no1_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'B' },
      { id: 'sr_nc0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NC', contactIndex: 0, pin: 'A' },
      { id: 'sr_nc0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NC', contactIndex: 0, pin: 'B' },
    ];
  }
  if (item.kind === 'MC') {
    const p = id.toLowerCase();
    return [
      { id: `${p}_a`, type: 'LOAD_PIN', componentId: id, pin: 'A' },
      { id: `${p}_b`, type: 'LOAD_PIN', componentId: id, pin: 'B' },
      { id: `${p}_no0_a`, type: 'CONTACT_PIN', componentId: id, contactType: 'NO', contactIndex: 0, pin: 'A' },
      { id: `${p}_no0_b`, type: 'CONTACT_PIN', componentId: id, contactType: 'NO', contactIndex: 0, pin: 'B' },
    ];
  }
  // LOAD (PL1~PL5, BZ)
  const p = id.toLowerCase();
  return [
    { id: `${p}_a`, type: 'LOAD_PIN', componentId: id, pin: 'A' },
    { id: `${p}_b`, type: 'LOAD_PIN', componentId: id, pin: 'B' },
  ];
}
