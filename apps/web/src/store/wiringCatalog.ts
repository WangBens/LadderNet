import type { WiringNode } from '@laddernet/core-wiring';

/**
 * 第 1 題上方託盤 20 顆現場 X/Y 與安全電驛遠端接點元件
 * （4 座大型盤內主體 AC 220V、DC 24V POWER、Safety Relay XPS-AF、FX 3G/3U MR PLC 常駐畫布）。
 */
export type WiringComponentId = string;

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

export type Q2ComponentId =
  | 'LS1D'
  | 'LS1U'
  | 'COS2'
  | 'EMS'
  | 'MC1_AUX'
  | 'MC2_AUX'
  | 'TH1'
  | 'TH2'
  | 'BZ'
  | 'CB1'
  | 'MC1'
  | 'CB2'
  | 'MC2';

export type Q3ComponentId =
  | 'DOG'
  | 'LSL'
  | 'LSR'
  | 'MPG'
  | 'COS1'
  | 'COS2'
  | 'EMS'
  | 'MC1';

export type Q4ComponentId =
  | 'LT1'
  | 'LT2'
  | 'LT3'
  | 'COS4'
  | 'COS5'
  | 'PB1'
  | 'PB2'
  | 'PB3'
  | 'PB4'
  | 'TH'
  | 'BZ'
  | 'PL1'
  | 'PL2'
  | 'PL3'
  | 'MC1'
  | 'MC2';

export type Q5ComponentId =
  | 'COS'
  | 'PB1'
  | 'PB2'
  | 'PB3'
  | 'LS1'
  | 'LS2'
  | 'PH'
  | 'TH'
  | 'MC1_FB'
  | 'MC2_FB'
  | 'BZ'
  | 'MC1_NO2'
  | 'MC1_NC2'
  | 'MC2_NO2'
  | 'MC2_NC2'
  | 'PL1'
  | 'PL2'
  | 'PL3'
  | 'PL4'
  | 'CB1'
  | 'CB2'
  | 'MC2_IL'
  | 'MC1_IL'
  | 'MC1'
  | 'MC2';

export type Q6ComponentId =
  | 'COS'
  | 'PB1'
  | 'PB2'
  | 'PB3'
  | 'PB4'
  | 'PB5'
  | 'PB6'
  | 'PXS1'
  | 'PXS2'
  | 'PXS3'
  | 'PXS4'
  | 'PXS5'
  | 'PXS6'
  | 'BZ'
  | 'PL1'
  | 'PL2'
  | 'PL3'
  | 'PL4'
  | 'PL5'
  | 'PL6'
  | 'MC1'
  | 'MC2';

export type Q1DeviceKind =
  | 'PB'
  | 'TH'
  | 'COS'
  | 'SR_CONTACT'
  | 'MC_COIL'
  | 'MC_AUX'
  | 'PL'
  | 'BZ'
  | 'EMS'
  | 'FLOAT'
  | 'BREAKER'
  | 'PHOTO_SENSOR'
  | 'PHOTO_CONTACT'
  | 'PROX_3WIRE'
  | 'MPG'
  | 'COS_3POS'
  | 'LEVEL_SW'
  | 'LIMIT_SW';

export interface Q1ComponentCatalogItem {
  id: WiringComponentId;
  /** 畫布與託盤顯示代號（例：PB1、SR 13-14、MC1-a、PL1、LS1D、CB1、DOG、MPG） */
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
  /** 兩段切換開關底部腳位標籤（預設 ['1', '2']；Q2 COS2 為 ['1缺水', '2允許']） */
  cosPinLabels?: [string, string];
  /** 三段切換開關兩組獨立接點標籤（例：COS1 為 ['1連', '2定']；COS2 為 ['1×1', '2×100']） */
  cos3PinLabels?: [string, string];
  /** MC 線圈電壓域（預設 AC220V；第 3 題 MC1 為 DC24V） */
  coilVoltage?: 'AC220V' | 'DC24V';
  /** Phase 8.2 選填：符號旁虛線副標註（例如第 6 題 PL3 旁標註「SV (代替)」落實 §六.1） */
  subNote?: string;
  /** MC 2a2b 多組輔助接點索引（0 = 第一組 13-14/21-22；1 = 第二組 33-34/41-42） */
  auxContactIndex?: number;
  defaultPos: { x: number; y: number };
  pinIds: string[];
}

export interface PlacedComponentState {
  id: WiringComponentId;
  position: { x: number; y: number };
  contactType?: 'NO' | 'NC';
}

export const PLC_INPUT_ADDRESSES = [
  'X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7',
  'X10', 'X11', 'X12', 'X13', 'X14', 'X15', 'X16', 'X17',
  'X20', 'X21', 'X22',
] as const;

/** 三菱 FX3U-32MT（電晶體汲極輸出，第 3 題）：輸入 16 點 X0–X17 */
export const FX3U_MT_INPUT_ADDRESSES = [
  'X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7',
  'X10', 'X11', 'X12', 'X13', 'X14', 'X15', 'X16', 'X17',
] as const;

/** 三菱 FX3U-32MT 汲極輸出共用端分組（COM1–COM3 → DC 0V） */
export const FX3U_MT_COM_GROUPS: ReadonlyArray<{
  comId: string;
  comGroup: string;
  label: string;
  outputs: ReadonlyArray<string>;
}> = [
  { comId: 'plc_com1', comGroup: 'COM1', label: 'COM1', outputs: ['Y0', 'Y1', 'Y2', 'Y3'] },
  { comId: 'plc_com2', comGroup: 'COM2', label: 'COM2', outputs: ['Y4', 'Y5', 'Y6', 'Y7'] },
  { comId: 'plc_com3', comGroup: 'COM3', label: 'COM3', outputs: ['Y10', 'Y11', 'Y12', 'Y13'] },
];

/** 三菱 FX3U-32MR 混壓通訊型輸出共用端分組（第 4 題：COM1–COM2 AC 220V、COM3 DC 0V 指撥選位、COM4 預留） */
export const FX3U_MR_COMM_COM_GROUPS: ReadonlyArray<{
  comId: string;
  comGroup: string;
  label: string;
  domainHint: 'AC' | 'DC';
  outputs: ReadonlyArray<string>;
}> = [
  { comId: 'plc_com1', comGroup: 'COM1', label: 'COM1', domainHint: 'AC', outputs: ['Y0', 'Y1', 'Y2', 'Y3'] },
  { comId: 'plc_com2', comGroup: 'COM2', label: 'COM2', domainHint: 'AC', outputs: ['Y4', 'Y5', 'Y6', 'Y7'] },
  { comId: 'plc_com3', comGroup: 'COM3', label: 'COM3', domainHint: 'DC', outputs: ['Y10', 'Y11', 'Y12', 'Y13'] },
  { comId: 'plc_com4', comGroup: 'COM4', label: 'COM4', domainHint: 'AC', outputs: ['Y14', 'Y15', 'Y16', 'Y17'] },
];

/** 三菱 FX3U-32MR 純交流繼電器型輸出共用端分組（第 5 題：COM1–COM4 全數 AC 220V 黃線，無 CH2 485） */
export const FX3U_32MR_COM_GROUPS: ReadonlyArray<{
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
  id: WiringComponentId,
  contactTypeOverride?: 'NO' | 'NC',
): WiringNode[] {
  const item = (Q1_COMPONENT_BY_ID as Record<string, Q1ComponentCatalogItem>)[id];
  if (!item) return [];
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

/**
 * 工乙 01300 第二題「兩部抽水機控制（含 HMI）」13 顆直式現場電氣符號目錄（對齊課本 2-7 接線圖）：
 * - PLC 主體定位與第一題完全一致（X1=423, X2=473, X3=523, X6=673, X11=823, X12=873, X13=923, X14=973；Y0=271, Y1=375, Y2=479）
 * - 左下角常駐 HMI (DC 24V / 0V / G) 電源座取代第一題安全電驛 XPS-AF
 */
export const Q2_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入端直式現場元件（DC 藍線，由 PLC 內部 +24V/0V 供電） ===
  {
    id: 'LS1D',
    shortLabel: 'LS1D',
    title: 'LS1D 水塔下水位浮球',
    zone: 'input',
    kind: 'FLOAT',
    physicalComponentId: 'LS1D',
    goldenContactType: 'NO',
    defaultPos: { x: 399, y: 74 },
    pinIds: ['ls1d_a', 'ls1d_b'],
  },
  {
    id: 'LS1U',
    shortLabel: 'LS1U',
    title: 'LS1U 水塔上水位浮球',
    zone: 'input',
    kind: 'FLOAT',
    physicalComponentId: 'LS1U',
    goldenContactType: 'NO',
    defaultPos: { x: 449, y: 74 },
    pinIds: ['ls1u_a', 'ls1u_b'],
  },
  {
    id: 'COS2',
    shortLabel: 'COS2',
    title: 'COS2 蓄水池浮球切換開關',
    zone: 'input',
    kind: 'COS',
    physicalComponentId: 'COS2',
    cosPinLabels: ['1缺水', '2允許'],
    defaultPos: { x: 500, y: 74 },
    pinIds: ['cos2_com', 'cos2_1', 'cos2_2'],
  },
  {
    id: 'EMS',
    shortLabel: 'EMS',
    title: 'EMS 緊急停止開關（a / b 自選）',
    zone: 'input',
    kind: 'EMS',
    physicalComponentId: 'EMS',
    goldenContactType: 'NC',
    defaultPos: { x: 649, y: 74 },
    pinIds: ['ems_sw_a', 'ems_sw_b'],
  },
  {
    id: 'MC1_AUX',
    shortLabel: 'MC1-a',
    title: 'MC1 輸出確認常開輔點',
    zone: 'input',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    defaultPos: { x: 799, y: 74 },
    pinIds: ['mc1_no0_a', 'mc1_no0_b'],
  },
  {
    id: 'MC2_AUX',
    shortLabel: 'MC2-a',
    title: 'MC2 輸出確認常開輔點',
    zone: 'input',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    defaultPos: { x: 849, y: 74 },
    pinIds: ['mc2_no0_a', 'mc2_no0_b'],
  },
  {
    id: 'TH1',
    shortLabel: 'TH1',
    title: 'TH1 #1 積熱電驛（a / b 自選）',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH1',
    goldenContactType: 'NC',
    defaultPos: { x: 899, y: 74 },
    pinIds: ['th1_sw_a', 'th1_sw_b'],
  },
  {
    id: 'TH2',
    shortLabel: 'TH2',
    title: 'TH2 #2 積熱電驛（a / b 自選）',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH2',
    goldenContactType: 'NC',
    defaultPos: { x: 949, y: 74 },
    pinIds: ['th2_sw_a', 'th2_sw_b'],
  },

  // === 輸出端直式現場元件（AC 黃線：BZ、CB1→MC1、CB2→MC2） ===
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 過載警報蜂鳴器',
    zone: 'output',
    kind: 'BZ',
    physicalComponentId: 'BZ',
    defaultPos: { x: 243, y: 562 },
    pinIds: ['bz_a', 'bz_b'],
  },
  {
    id: 'CB1',
    shortLabel: 'CB1',
    title: 'CB1 #1 輸出確認測試斷路器（1P NC）',
    zone: 'output',
    kind: 'BREAKER',
    physicalComponentId: 'CB1',
    goldenContactType: 'NC',
    defaultPos: { x: 352, y: 454 },
    pinIds: ['cb1_a', 'cb1_b'],
  },
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 #1 抽水機電磁接觸器線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    defaultPos: { x: 352, y: 562 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
  {
    id: 'CB2',
    shortLabel: 'CB2',
    title: 'CB2 #2 輸出確認測試斷路器（1P NC）',
    zone: 'output',
    kind: 'BREAKER',
    physicalComponentId: 'CB2',
    goldenContactType: 'NC',
    defaultPos: { x: 456, y: 454 },
    pinIds: ['cb2_a', 'cb2_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 #2 抽水機電磁接觸器線圈',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC2',
    defaultPos: { x: 456, y: 562 },
    pinIds: ['mc2_a', 'mc2_b'],
  },
];

export const Q2_COMPONENT_BY_ID: Record<string, Q1ComponentCatalogItem> = Object.fromEntries(
  Q2_COMPONENT_CATALOG.map((item) => [item.id, item]),
);

export function createQ2DefaultPlacedComponents(): PlacedComponentState[] {
  return Q2_COMPONENT_CATALOG.map((item) => ({
    id: item.id,
    position: { ...item.defaultPos },
    ...(item.goldenContactType !== undefined &&
    (item.kind === 'PB' || item.kind === 'TH' || item.kind === 'EMS')
      ? { contactType: item.goldenContactType }
      : {}),
  }));
}

/**
 * 建立第 2 題 4 座常駐盤內主體之基礎節點：
 * 1. AC 220V (R1/L, T1/N)
 * 2. 外掛 DC 24V POWER (L/N/G/24V/0V) — 獨立供電給 HMI
 * 3. 人機介面 HMI 電源座 (24V / 0V / G) — 取代第一題安全電驛 XPS-AF
 * 4. 三菱 FX 3G/3U MR PLC 本體（L/N/G、內部 +24V/0V、S/S、X0–X22、C0–C5 / Y0–Y17）
 */
export function createQ2BaseNodes(): WiringNode[] {
  const nodes: WiringNode[] = [
    { id: 'pwr_24v', type: 'POWER_POS' },
    { id: 'pwr_0v', type: 'POWER_GND' },
    { id: 'pwr_ac_l', type: 'POWER_AC_L' },
    { id: 'pwr_ac_n', type: 'POWER_AC_N' },
    { id: 'psu_ac_l', type: 'PSU_AC_L' },
    { id: 'psu_ac_n', type: 'PSU_AC_N' },
    { id: 'psu_dc_pos', type: 'PSU_DC_POS' },
    { id: 'psu_dc_gnd', type: 'PSU_DC_GND' },
    { id: 'hmi_dc_pos', type: 'HMI_DC_POS' },
    { id: 'hmi_dc_gnd', type: 'HMI_DC_GND' },
    { id: 'hmi_dc_g', type: 'HMI_DC_G' },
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

export function createQ2NodesForComponent(
  id: WiringComponentId,
  contactTypeOverride?: 'NO' | 'NC',
): WiringNode[] {
  const item = Q2_COMPONENT_BY_ID[id];
  if (!item) return [];

  if (item.kind === 'TH' || item.kind === 'EMS' || item.kind === 'PB') {
    const cType = contactTypeOverride ?? item.goldenContactType ?? 'NC';
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        contactIndex: 0,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        contactIndex: 0,
        pin: 'B',
      },
    ];
  }
  if (item.kind === 'FLOAT') {
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        contactIndex: 0,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        contactIndex: 0,
        pin: 'B',
      },
    ];
  }
  if (item.kind === 'COS') {
    return [
      { id: item.pinIds[0]!, type: 'CONTACT_PIN', componentId: item.physicalComponentId, contactIndex: 0, pin: 'COM' },
      { id: item.pinIds[1]!, type: 'CONTACT_PIN', componentId: item.physicalComponentId, contactType: 'NC', contactIndex: 0, pin: 'B' },
      { id: item.pinIds[2]!, type: 'CONTACT_PIN', componentId: item.physicalComponentId, contactType: 'NO', contactIndex: 0, pin: 'B' },
    ];
  }
  if (item.kind === 'MC_AUX') {
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        contactIndex: 0,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        contactIndex: 0,
        pin: 'B',
      },
    ];
  }
  if (item.kind === 'BREAKER') {
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NC',
        contactIndex: 0,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NC',
        contactIndex: 0,
        pin: 'B',
      },
    ];
  }
  // MC_COIL / BZ
  return [
    { id: item.pinIds[0]!, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'A' },
    { id: item.pinIds[1]!, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'B' },
  ];
}
