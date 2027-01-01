import type { WiringNode } from '@laddernet/core-wiring';
import {
  FX3U_MR_COMM_COM_GROUPS,
  FX3U_MT_INPUT_ADDRESSES,
  type PlacedComponentState,
  type Q1ComponentCatalogItem,
  type WiringComponentId,
} from './wiringCatalog.js';

/**
 * 工乙 01300 第四題「粉料秤重控制系統」16 顆現場元件目錄（標準電氣符號、無劇透答案）
 * 搭配 6 座常駐盤內主體：
 * 1. AC 220V 控制電源 (pwr_ac_l / pwr_ac_n)
 * 2. 外掛 DC 24V POWER (psu_ac_l/n, psu_dc_pos/gnd)
 * 3. 7 吋 HMI DC 24V 電源座 (hmi_dc_pos/gnd/g)
 * 4. 三菱 FX3U-32MR 混壓通訊型 PLC（內部 +24V/0V, S/S, X0–X17, COM1–COM4 / Y0–Y17 ＋ CH2 RS-485 D+/D-/SG）
 * 5. 永宏 FBs-1HLC5 秤重模組（24V+/24V-, RS-485 D+/D-/SG）
 * 6. 4 位 BCD 指撥開關模組 DSW（資料線 1/2/4/8, 選位線 10^-1 / 10^0 / 10^1 / 10^2）
 *
 * FX3U-32MR 定位於 { x: 130, y: 255 }，上排每格 50px（+24V=227, 0V=277, S/S=327,
 * X0=377, X1=427, X2=477, X3=527, X4=577, X5=627, X6=677, X7=727, X10=777, X11=827, X12=877,
 * X13=927, X14–X17=977..1127）；下排 COM1–COM4 每格 48px（Y0=275, Y1=323, Y2=371, Y3=419, Y4=515, Y5=563）。
 */
export const Q4_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入端現場元件（DC 24V 藍線，對齊 X0–X12 保留寬敞垂直走線走廊） ===
  {
    id: 'LT1',
    shortLabel: 'LT1',
    title: 'COS1 (LT1 高位準偵測器：1 滿位 / 2 空位)',
    zone: 'input',
    kind: 'LEVEL_SW',
    physicalComponentId: 'LT1',
    defaultPos: { x: 353, y: 42 },
    pinIds: ['lt1_a', 'lt1_b'],
  },
  {
    id: 'LT2',
    shortLabel: 'LT2',
    title: 'COS2 (LT2 中位準偵測器：1 滿位 / 2 空位)',
    zone: 'input',
    kind: 'LEVEL_SW',
    physicalComponentId: 'LT2',
    defaultPos: { x: 403, y: 42 },
    pinIds: ['lt2_a', 'lt2_b'],
  },
  {
    id: 'LT3',
    shortLabel: 'LT3',
    title: 'COS3 (LT3 低位準偵測器：1 滿位 / 2 空位)',
    zone: 'input',
    kind: 'LEVEL_SW',
    physicalComponentId: 'LT3',
    defaultPos: { x: 453, y: 42 },
    pinIds: ['lt3_a', 'lt3_b'],
  },
  {
    id: 'COS4',
    shortLabel: 'COS4',
    title: 'COS4 三段模式切換開關（1 手動 / 0 BZ停 / 2 自動）',
    zone: 'input',
    kind: 'COS_3POS',
    physicalComponentId: 'COS4',
    cos3PinLabels: ['1手動', '2自動'],
    defaultPos: { x: 506, y: 42 },
    pinIds: ['cos4_1_a', 'cos4_2_a', 'cos4_1_b', 'cos4_2_b'],
  },
  {
    id: 'COS5',
    shortLabel: 'LS-G',
    title: 'COS5 (LS-G 出料閘門限位開關，支援 a / b 接點選擇)',
    zone: 'input',
    kind: 'LIMIT_SW',
    physicalComponentId: 'COS5',
    goldenContactType: 'NC',
    defaultPos: { x: 603, y: 42 },
    pinIds: ['cos5_a', 'cos5_b'],
  },
  {
    id: 'PB1',
    shortLabel: 'PB1',
    title: 'PB1 自動計量按鈕（支援 a / b 自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB1',
    goldenContactType: 'NO',
    defaultPos: { x: 653, y: 42 },
    pinIds: ['pb1_a', 'pb1_b'],
  },
  {
    id: 'PB2',
    shortLabel: 'PB2',
    title: 'PB2 手動計量按鈕（支援 a / b 自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB2',
    goldenContactType: 'NO',
    defaultPos: { x: 703, y: 42 },
    pinIds: ['pb2_a', 'pb2_b'],
  },
  {
    id: 'PB3',
    shortLabel: 'PB3',
    title: 'PB3 手動出料按鈕（支援 a / b 自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB3',
    goldenContactType: 'NO',
    defaultPos: { x: 753, y: 42 },
    pinIds: ['pb3_a', 'pb3_b'],
  },
  {
    id: 'PB4',
    shortLabel: 'PB4',
    title: 'PB4 (EMS 緊急停止按鈕，支援 a / b 自選)',
    zone: 'input',
    kind: 'EMS',
    physicalComponentId: 'PB4',
    goldenContactType: 'NC',
    defaultPos: { x: 803, y: 42 },
    pinIds: ['pb4_a', 'pb4_b'],
  },
  {
    id: 'TH',
    shortLabel: 'TH',
    title: 'TH 下料馬達積熱電驛 15A（支援 a / b 自選）',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH',
    goldenContactType: 'NC',
    defaultPos: { x: 853, y: 42 },
    pinIds: ['th_a', 'th_b'],
  },

  // === 輸出端現場負載（AC 220V 黃線，對齊 COM1 Y0–Y3 與 COM2 Y4–Y5，拉寬下方母線空間） ===
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 異常／過載警報蜂鳴器（AC 220V）',
    zone: 'output',
    kind: 'BZ',
    physicalComponentId: 'BZ',
    defaultPos: { x: 247, y: 556 },
    pinIds: ['bz_a', 'bz_b'],
  },
  {
    id: 'PL1',
    shortLabel: 'PL1',
    title: 'PL1 下料中指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL1',
    defaultPos: { x: 300, y: 556 },
    pinIds: ['pl1_a', 'pl1_b'],
  },
  {
    id: 'PL2',
    shortLabel: 'PL2',
    title: 'PL2 出料中指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL2',
    defaultPos: { x: 348, y: 556 },
    pinIds: ['pl2_a', 'pl2_b'],
  },
  {
    id: 'PL3',
    shortLabel: 'PL3',
    title: 'PL3 警報指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL3',
    defaultPos: { x: 396, y: 556 },
    pinIds: ['pl3_a', 'pl3_b'],
  },
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 下料電動機 M1 電磁接觸器線圈（AC 220V）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    defaultPos: { x: 492, y: 556 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 出料氣壓缸電磁閥接觸器線圈（AC 220V）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC2',
    defaultPos: { x: 540, y: 556 },
    pinIds: ['mc2_a', 'mc2_b'],
  },
];

export const Q4_COMPONENT_BY_ID: Record<string, Q1ComponentCatalogItem> =
  Object.fromEntries(Q4_COMPONENT_CATALOG.map((item) => [item.id, item]));

export function createQ4DefaultPlacedComponents(): PlacedComponentState[] {
  return Q4_COMPONENT_CATALOG.map((item) => ({
    id: item.id,
    position: { ...item.defaultPos },
    ...(item.goldenContactType !== undefined &&
    (item.kind === 'PB' ||
      item.kind === 'TH' ||
      item.kind === 'EMS' ||
      item.kind === 'LIMIT_SW')
      ? { contactType: item.goldenContactType }
      : {}),
  }));
}

/**
 * 建立第 4 題 6 座常駐盤內主體之全部基礎節點（與 data/questions/q4/golden-netlist.json 100% 一致零懸空）：
 * 1. 控制電源 AC 220V (pwr_ac_l / pwr_ac_n)
 * 2. 外掛直流電源供應器 DC 24V POWER (psu_ac_l/n, psu_dc_pos/gnd)
 * 3. 7 吋 HMI DC 24V 電源座 (hmi_dc_pos/gnd/g)
 * 4. 永宏 FBs-1HLC5 秤重模組 (lc_24v/0v, lc_dp/dn/sg)
 * 5. 4 位 BCD 指撥開關模組 DSW (dsw_b1/b2/b4/b8, dsw_d0/d1/d2/d3)
 * 6. 三菱 FX3U-32MR 混壓通訊型 PLC (plc_ac_l/n/g, pwr_24v/0v, plc_ss, plc_dp/dn/sg, X0–X17, COM1–COM4 / Y0–Y17)
 */
export function createQ4BaseNodes(): WiringNode[] {
  const nodes: WiringNode[] = [
    { id: 'pwr_ac_l', type: 'POWER_AC_L' },
    { id: 'pwr_ac_n', type: 'POWER_AC_N' },
    { id: 'psu_ac_l', type: 'PSU_AC_L' },
    { id: 'psu_ac_n', type: 'PSU_AC_N' },
    { id: 'psu_dc_pos', type: 'PSU_DC_POS' },
    { id: 'psu_dc_gnd', type: 'PSU_DC_GND' },
    { id: 'hmi_dc_pos', type: 'HMI_DC_POS' },
    { id: 'hmi_dc_gnd', type: 'HMI_DC_GND' },
    { id: 'hmi_dc_g', type: 'HMI_DC_G' },

    // 永宏 FBs-1HLC5 秤重模組（預接 VR 荷重元電橋）
    { id: 'lc_24v', type: 'LOADCELL_VPOS', componentId: 'LOADCELL' },
    { id: 'lc_0v', type: 'LOADCELL_VNEG', componentId: 'LOADCELL' },
    { id: 'lc_dp', type: 'RS485_D_POS', componentId: 'LOADCELL' },
    { id: 'lc_dn', type: 'RS485_D_NEG', componentId: 'LOADCELL' },
    { id: 'lc_sg', type: 'RS485_SG', componentId: 'LOADCELL' },

    // 4 位 BCD 指撥開關模組 DSW
    { id: 'dsw_b1', type: 'DSW_BIT_1', componentId: 'DSW' },
    { id: 'dsw_b2', type: 'DSW_BIT_2', componentId: 'DSW' },
    { id: 'dsw_b4', type: 'DSW_BIT_4', componentId: 'DSW' },
    { id: 'dsw_b8', type: 'DSW_BIT_8', componentId: 'DSW' },
    { id: 'dsw_d0', type: 'DSW_DIG_0', componentId: 'DSW' },
    { id: 'dsw_d1', type: 'DSW_DIG_1', componentId: 'DSW' },
    { id: 'dsw_d2', type: 'DSW_DIG_2', componentId: 'DSW' },
    { id: 'dsw_d3', type: 'DSW_DIG_3', componentId: 'DSW' },

    // FX3U-32MR PLC 本體（受電、內部 DC 24V/0V、S/S 與 CH2 RS-485）
    { id: 'plc_ac_l', type: 'PLC_AC_L' },
    { id: 'plc_ac_n', type: 'PLC_AC_N' },
    { id: 'plc_ac_g', type: 'PLC_AC_G' },
    { id: 'pwr_24v', type: 'POWER_POS' },
    { id: 'pwr_0v', type: 'POWER_GND' },
    { id: 'plc_ss', type: 'PLC_SS' },
    { id: 'plc_dp', type: 'RS485_D_POS', componentId: 'PLC' },
    { id: 'plc_dn', type: 'RS485_D_NEG', componentId: 'PLC' },
    { id: 'plc_sg', type: 'RS485_SG', componentId: 'PLC' },
  ];

  for (const addr of FX3U_MT_INPUT_ADDRESSES) {
    nodes.push({ id: `plc_${addr.toLowerCase()}`, type: 'PLC_IN', address: addr });
  }
  for (const grp of FX3U_MR_COMM_COM_GROUPS) {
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

export function createQ4NodesForComponent(
  id: WiringComponentId,
  contactTypeOverride?: 'NO' | 'NC',
): WiringNode[] {
  const item = Q4_COMPONENT_BY_ID[id];
  if (!item) return [];

  if (item.kind === 'LEVEL_SW') {
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: 'NO',
        pin: 'B',
      },
    ];
  }

  if (item.kind === 'COS_3POS') {
    return [
      { id: 'cos4_1_a', type: 'CONTACT_PIN', componentId: 'COS4_1', contactType: 'NO', pin: 'A' },
      { id: 'cos4_1_b', type: 'CONTACT_PIN', componentId: 'COS4_1', contactType: 'NO', pin: 'B' },
      { id: 'cos4_2_a', type: 'CONTACT_PIN', componentId: 'COS4_2', contactType: 'NO', pin: 'A' },
      { id: 'cos4_2_b', type: 'CONTACT_PIN', componentId: 'COS4_2', contactType: 'NO', pin: 'B' },
    ];
  }

  if (
    item.kind === 'PB' ||
    item.kind === 'TH' ||
    item.kind === 'EMS' ||
    item.kind === 'LIMIT_SW'
  ) {
    const cType = contactTypeOverride ?? item.goldenContactType ?? 'NO';
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        pin: 'B',
      },
    ];
  }

  // AC 220V 輸出負載：BZ / PL1–PL3 / MC1 / MC2
  return [
    { id: item.pinIds[0]!, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'A' },
    { id: item.pinIds[1]!, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'B' },
  ];
}
