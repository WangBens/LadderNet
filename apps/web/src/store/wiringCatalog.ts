import type { WiringNode } from '@laddernet/core-wiring';

/**
 * 第 1 題上方託盤 20 顆現場 X/Y 與安全電驛遠端接點元件
 * （4 座大型盤內主體 AC 220V、DC 24V POWER、Safety Relay XPS-AF、FX 3G/3U MR PLC 常駐畫布）。
 */
export type Q1ComponentId =
  | 'PB1'
  | 'PB2'
  | 'SR_13_14'
  | 'TH1'
  | 'TH2'
  | 'TH3'
  | 'COS'
  | 'BZ'
  | 'MC1'
  | 'MC2'
  | 'MC3'
  | 'SR_23_24'
  | 'MC1_AUX'
  | 'MC2_AUX'
  | 'MC3_AUX'
  | 'PL1'
  | 'PL2'
  | 'PL3'
  | 'PL4'
  | 'PL5';

export type Q1DeviceKind =
  | 'PB'
  | 'TH'
  | 'COS'
  | 'SR_CONTACT'
  | 'MC_COIL'
  | 'MC_AUX'
  | 'PL'
  | 'BZ';

export interface Q1ComponentCatalogItem {
  id: Q1ComponentId;
  /** 畫布與託盤顯示代號（例：PB1、SR 13-14、MC1-a、PL1） */
  shortLabel: string;
  /** 無劇透元件名稱（不提示該選 NO 或 NC；SR 遠端接點清楚標示為 XPS-AF 遠端符號） */
  title: string;
  zone: 'input' | 'output';
  kind: Q1DeviceKind;
  /** 所對應之實體元件 ID（例如 MC1_AUX 對應 MC1、SR_13_14 對應 SR） */
  physicalComponentId: string;
  /** 示範接線預載接點型態（僅供載入示範接線用，託盤由考生自行選擇 a/b） */
  goldenContactType?: 'NO' | 'NC';
  /** 安全電驛遠端接點端子編號（13/14 或 23/24） */
  srTerminalPair?: ['13', '14'] | ['23', '24'];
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

/**
 * Phase 3.1：對齊課本標準三菱 FX3G/3U MR 輸出共用端分組（共 22 格，與上排 +24V/0V/S/S/X0–X22 完全對齊）：
 * C0(Y0) · C1(Y1) · C2(Y2–Y3) · C3(Y4–Y7) · C4(Y10–Y13) · C5(Y14–Y17)
 */
export const PLC_COM_GROUPS: ReadonlyArray<{
  comId: string;
  comGroup: string;
  label: string;
  outputs: ReadonlyArray<string>;
}> = [
  { comId: 'plc_c0', comGroup: 'C0', label: 'C0', outputs: ['Y0'] },
  { comId: 'plc_c1', comGroup: 'C1', label: 'C1', outputs: ['Y1'] },
  { comId: 'plc_c2', comGroup: 'C2', label: 'C2', outputs: ['Y2', 'Y3'] },
  { comId: 'plc_c3', comGroup: 'C3', label: 'C3', outputs: ['Y4', 'Y5', 'Y6', 'Y7'] },
  { comId: 'plc_c4', comGroup: 'C4', label: 'C4', outputs: ['Y10', 'Y11', 'Y12', 'Y13'] },
  { comId: 'plc_c5', comGroup: 'C5', label: 'C5', outputs: ['Y14', 'Y15', 'Y16', 'Y17'] },
];

/**
 * 工乙 01300 第 1 題完整 20 顆直式現場電氣符號目錄（對齊課本 FX3G/3U MR 第一題接線圖）。
 * - PLC 主體定位於 { x: 130, y: 245 }，上排每格 50px（+24V=223, X1=423, X2=473, X6=673, X11=823, X12=873, X13=923, X16=1073, X17=1123）
 * - 下排每格 48px + 6 組邊框間距（Y0=271, Y1=375, Y2=479, Y3=527, Y11=927, Y12=975, Y13=1023, Y14=1127, Y15=1175）
 * - 所有元件中心 X 皆與對應 PLC 端子逐像素垂直對齊，形成課本級橫平豎直正交接線！
 */
export const Q1_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入端直式現場元件（全數頂端對齊 y=74 水平藍線母線，底端直落對應 X 端子） ===
  {
    id: 'PB1',
    shortLabel: 'PB1',
    title: 'PB1 按鈕',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB1',
    goldenContactType: 'NC',
    defaultPos: { x: 399, y: 74 },
    pinIds: ['pb1_sw_a', 'pb1_sw_b'],
  },
  {
    id: 'PB2',
    shortLabel: 'PB2',
    title: 'PB2 按鈕',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB2',
    goldenContactType: 'NO',
    defaultPos: { x: 449, y: 74 },
    pinIds: ['pb2_sw_a', 'pb2_sw_b'],
  },
  {
    id: 'SR_13_14',
    shortLabel: 'SR 13-14',
    title: 'XPS-AF 遠端接點 13-14（EMO IN）',
    zone: 'input',
    kind: 'SR_CONTACT',
    physicalComponentId: 'SR',
    srTerminalPair: ['13', '14'],
    defaultPos: { x: 645, y: 74 },
    pinIds: ['sr_no0_a', 'sr_no0_b'],
  },
  {
    id: 'TH1',
    shortLabel: 'TH1',
    title: 'TH1 積熱電驛',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH1',
    goldenContactType: 'NC',
    defaultPos: { x: 799, y: 74 },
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
    defaultPos: { x: 849, y: 74 },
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
    defaultPos: { x: 899, y: 74 },
    pinIds: ['th3_sw_a', 'th3_sw_b'],
  },
  {
    id: 'COS',
    shortLabel: 'COS',
    title: 'COS 切換開關',
    zone: 'input',
    kind: 'COS',
    physicalComponentId: 'COS',
    defaultPos: { x: 1050, y: 74 },
    pinIds: ['cos_com', 'cos_1', 'cos_2'],
  },

  // === 輸出端直式現場元件（嚴格對齊課本下排：BZ、MC1–3 + SR 23-24、MC1-a–3-a + PL1–3、PL4–5） ===
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 蜂鳴器',
    zone: 'output',
    kind: 'BZ',
    physicalComponentId: 'BZ',
    defaultPos: { x: 243, y: 562 },
    pinIds: ['bz_a', 'bz_b'],
  },
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    defaultPos: { x: 352, y: 454 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC2',
    defaultPos: { x: 456, y: 454 },
    pinIds: ['mc2_a', 'mc2_b'],
  },
  {
    id: 'MC3',
    shortLabel: 'MC3',
    title: 'MC3 線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC3',
    defaultPos: { x: 504, y: 454 },
    pinIds: ['mc3_a', 'mc3_b'],
  },
  {
    id: 'SR_23_24',
    shortLabel: 'SR 23-24',
    title: 'XPS-AF 遠端接點 23-24（MC OUT）',
    zone: 'output',
    kind: 'SR_CONTACT',
    physicalComponentId: 'SR',
    srTerminalPair: ['23', '24'],
    defaultPos: { x: 451, y: 562 },
    pinIds: ['sr_no1_a', 'sr_no1_b'],
  },
  {
    id: 'MC1_AUX',
    shortLabel: 'MC1-a',
    title: 'MC1 常開輔點',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    defaultPos: { x: 904, y: 454 },
    pinIds: ['mc1_no0_a', 'mc1_no0_b'],
  },
  {
    id: 'MC2_AUX',
    shortLabel: 'MC2-a',
    title: 'MC2 常開輔點',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    defaultPos: { x: 952, y: 454 },
    pinIds: ['mc2_no0_a', 'mc2_no0_b'],
  },
  {
    id: 'MC3_AUX',
    shortLabel: 'MC3-a',
    title: 'MC3 常開輔點',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC3',
    defaultPos: { x: 1000, y: 454 },
    pinIds: ['mc3_no0_a', 'mc3_no0_b'],
  },
  {
    id: 'PL1',
    shortLabel: 'PL1',
    title: 'PL1 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL1',
    defaultPos: { x: 904, y: 562 },
    pinIds: ['pl1_a', 'pl1_b'],
  },
  {
    id: 'PL2',
    shortLabel: 'PL2',
    title: 'PL2 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL2',
    defaultPos: { x: 952, y: 562 },
    pinIds: ['pl2_a', 'pl2_b'],
  },
  {
    id: 'PL3',
    shortLabel: 'PL3',
    title: 'PL3 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL3',
    defaultPos: { x: 1000, y: 562 },
    pinIds: ['pl3_a', 'pl3_b'],
  },
  {
    id: 'PL4',
    shortLabel: 'PL4',
    title: 'PL4 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL4',
    defaultPos: { x: 1104, y: 562 },
    pinIds: ['pl4_a', 'pl4_b'],
  },
  {
    id: 'PL5',
    shortLabel: 'PL5',
    title: 'PL5 指示燈',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL5',
    defaultPos: { x: 1152, y: 562 },
    pinIds: ['pl5_a', 'pl5_b'],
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
 * 1. 單一控制電源 AC 220V (R1/L · T1/N)
 * 2. 外掛直流電源供應器 DC 24V POWER (L/N/G/24V/0V)
 * 3. 安全電驛 Safety Relay TYPE XPS-AF（A1/A2 24VDC 受電 ＋ 底部 13/14 與 23/24 實機螺絲端子）
 * 4. 三菱 FX 3G/3U MR PLC 本體（L/G/N、內部隔離 +24V/0V、S/S、X0–X22、C0–C5 / Y0–Y17）
 */
export function createPlcAndPowerBaseNodes(): WiringNode[] {
  const nodes: WiringNode[] = [
    // PLC 內部隔離 24V/0V（與外掛 PSU 彼此電氣隔離，不可並聯）
    { id: 'pwr_24v', type: 'POWER_POS' },
    { id: 'pwr_0v', type: 'POWER_GND' },
    // 唯一一組控制電源 AC 220V (R1/L, T1/N)
    { id: 'pwr_ac_l', type: 'POWER_AC_L' },
    { id: 'pwr_ac_n', type: 'POWER_AC_N' },
    // 外掛直流電源供應器 DC 24V POWER (AC220V → DC24V 2A)
    { id: 'psu_ac_l', type: 'PSU_AC_L' },
    { id: 'psu_ac_n', type: 'PSU_AC_N' },
    { id: 'psu_dc_pos', type: 'PSU_DC_POS' },
    { id: 'psu_dc_gnd', type: 'PSU_DC_GND' },
    // 安全電驛 Safety Relay TYPE XPS-AF（右側 A1/A2 受電 + 底部實機 13/14、23/24 乾接點）
    { id: 'sr_dc_pos', type: 'SR_DC_POS' },
    { id: 'sr_dc_gnd', type: 'SR_DC_GND' },
    { id: 'xps_13', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 2, pin: 'A' },
    { id: 'xps_14', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 2, pin: 'B' },
    { id: 'xps_23', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 3, pin: 'A' },
    { id: 'xps_24', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 3, pin: 'B' },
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
  if (item.kind === 'SR_CONTACT') {
    const contactIdx = id === 'SR_13_14' ? 0 : 1;
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: 'SR',
        contactType: 'NO',
        contactIndex: contactIdx,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: 'SR',
        contactType: 'NO',
        contactIndex: contactIdx,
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
