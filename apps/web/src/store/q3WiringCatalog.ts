import type { WiringNode } from '@laddernet/core-wiring';
import {
  FX3U_MT_COM_GROUPS,
  FX3U_MT_INPUT_ADDRESSES,
  type PlacedComponentState,
  type Q1ComponentCatalogItem,
  type WiringComponentId,
} from './wiringCatalog.js';

/**
 * 工乙 01300 第三題「多段行程教導運轉定位與顯示控制」8 顆現場元件目錄
 * （搭配 5 座常駐盤內主體：AC 220V、DC 24V PSU、HMI 電源座、FX3U-32MT 電晶體 PLC、士林 SDE-010A2 伺服驅動器）。
 *
 * FX3U-32MT 定位於 { x: 130, y: 245 }，隱藏內部 +24V/0V，上排直接為 S/S + X0–X17（每格 50px）：
 * S/S=225, X0=275, X1=325, X2=375, X3=425, X4=475, X5=525(保留), X6=575, X7=625,
 * X10=675, X11=725, X12=775, X13=825, X14=875, X15=925, X16=975, X17=1025。
 * 下排 COM1–COM3 (DC 0V)：Y0=273, Y1=321, Y4=521, Y5=569, Y10=769, Y13=913。
 */
export const Q3_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入端元件（全數位於 PLC 上排，DC 24V 藍線 Sink 迴路） ===
  {
    id: 'DOG',
    shortLabel: 'DOG',
    title: 'DOG 原點槽型光電感測器（四端子 V+/L/OUT/V-）',
    zone: 'input',
    kind: 'PHOTO_SENSOR',
    physicalComponentId: 'DOG',
    defaultPos: { x: 268, y: 26 },
    pinIds: ['dog_vpos', 'dog_l', 'dog_vneg', 'dog_out'],
  },
  {
    id: 'MPG',
    shortLabel: 'MPG',
    title: 'MPG 電子手搖輪（V+/0V/A/B，A→X3、B→X4、X5 保留）',
    zone: 'input',
    kind: 'MPG',
    physicalComponentId: 'MPG',
    defaultPos: { x: 382, y: 26 },
    pinIds: ['mpg_vpos', 'mpg_vneg', 'mpg_a', 'mpg_b'],
  },
  {
    id: 'LSL',
    shortLabel: 'LSL',
    title: 'LSL 左極限槽型光電感測器（四端子 V+/L/OUT/V-）',
    zone: 'input',
    kind: 'PHOTO_SENSOR',
    physicalComponentId: 'LSL',
    defaultPos: { x: 506, y: 26 },
    pinIds: ['lsl_vpos', 'lsl_l', 'lsl_vneg', 'lsl_out'],
  },
  {
    id: 'LSR',
    shortLabel: 'LSR',
    title: 'LSR 右極限槽型光電感測器（四端子 V+/L/OUT/V-）',
    zone: 'input',
    kind: 'PHOTO_SENSOR',
    physicalComponentId: 'LSR',
    defaultPos: { x: 618, y: 26 },
    pinIds: ['lsr_vpos', 'lsr_l', 'lsr_vneg', 'lsr_out'],
  },
  {
    id: 'COS1',
    shortLabel: 'COS1',
    title: 'COS1 三段模式切換開關（1 連續 / 0 單步 / 2 定點）',
    zone: 'input',
    kind: 'COS_3POS',
    physicalComponentId: 'COS1',
    cos3PinLabels: ['1連續', '2定點'],
    defaultPos: { x: 794, y: 34 },
    pinIds: ['cos1_1_a', 'cos1_2_a', 'cos1_1_b', 'cos1_2_b'],
  },
  {
    id: 'COS2',
    shortLabel: 'COS2',
    title: 'COS2 三段手搖輪倍率開關（1 ×1 / 0 ×10 / 2 ×100）',
    zone: 'input',
    kind: 'COS_3POS',
    physicalComponentId: 'COS2',
    cos3PinLabels: ['1×1', '2×100'],
    defaultPos: { x: 914, y: 34 },
    pinIds: ['cos2_1_a', 'cos2_2_a', 'cos2_1_b', 'cos2_2_b'],
  },
  {
    id: 'EMS',
    shortLabel: 'EMS',
    title: 'EMS 緊急停止按鈕（a / b 自選，§9 要求 1b NC）',
    zone: 'input',
    kind: 'EMS',
    physicalComponentId: 'EMS',
    goldenContactType: 'NC',
    defaultPos: { x: 1030, y: 34 },
    pinIds: ['ems_a', 'ems_b'],
  },

  // === 輸出端元件（DC 24V 汲極負載：MC1 位於 Y13 下方並保留寬敞走線走廊） ===
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 伺服主電源電磁接觸器（DC 24V 直流線圈 A1+/A2-）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    coilVoltage: 'DC24V',
    defaultPos: { x: 930, y: 554 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
];

export const Q3_COMPONENT_BY_ID: Record<string, Q1ComponentCatalogItem> =
  Object.fromEntries(Q3_COMPONENT_CATALOG.map((item) => [item.id, item]));

export function createQ3DefaultPlacedComponents(): PlacedComponentState[] {
  return Q3_COMPONENT_CATALOG.map((item) => ({
    id: item.id,
    position: { ...item.defaultPos },
    ...(item.kind === 'EMS' && item.goldenContactType !== undefined
      ? { contactType: item.goldenContactType }
      : {}),
  }));
}

/**
 * 建立第 3 題 5 座常駐盤內大型主體之全部基礎節點（與 data/questions/q3/golden-netlist.json 100% 一致零懸空）：
 * 1. 控制電源 AC 220V (pwr_ac_l / pwr_ac_n)
 * 2. 外掛直流電源供應器 DC 24V POWER (psu_ac_l/n, psu_dc_pos/gnd)
 * 3. 7 吋 HMI DC 24V 電源端子座 (hmi_dc_pos/gnd/g)
 * 4. 三菱 FX3U-32MT 電晶體汲極 PLC（隱藏內部 +24V/0V；L/G/N, S/S, X0–X17, COM1–COM3 / Y0–Y13）
 * 5. 士林 SDE-010A2 伺服驅動器 CN1 端子組（sv_opc / sv_sg / sv_pp / sv_np / sv_son / sv_rdy）
 */
export function createQ3BaseNodes(): WiringNode[] {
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
    { id: 'plc_ac_l', type: 'PLC_AC_L' },
    { id: 'plc_ac_n', type: 'PLC_AC_N' },
    { id: 'plc_ac_g', type: 'PLC_AC_G' },
    { id: 'plc_ss', type: 'PLC_SS' },
  ];

  for (const addr of FX3U_MT_INPUT_ADDRESSES) {
    nodes.push({ id: `plc_${addr.toLowerCase()}`, type: 'PLC_IN', address: addr });
  }
  for (const grp of FX3U_MT_COM_GROUPS) {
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

  // 士林 SDE-010A2 CN1 端子（與 golden-netlist.json 完全對齊）
  nodes.push(
    { id: 'sv_opc', type: 'SERVO_OPC' },
    { id: 'sv_sg', type: 'SERVO_SG' },
    { id: 'sv_pp', type: 'SERVO_PP' },
    { id: 'sv_np', type: 'SERVO_NP' },
    { id: 'sv_son', type: 'SERVO_SON' },
    { id: 'sv_rdy', type: 'SERVO_RDY' },
  );

  return nodes;
}

export function createQ3NodesForComponent(
  id: WiringComponentId,
  contactTypeOverride?: 'NO' | 'NC',
): WiringNode[] {
  const item = Q3_COMPONENT_BY_ID[id];
  if (!item) return [];

  if (item.kind === 'PHOTO_SENSOR') {
    const compId = item.physicalComponentId;
    const p = compId.toLowerCase();
    return [
      { id: `${p}_vpos`, type: 'SENSOR_VPOS', componentId: compId },
      { id: `${p}_vneg`, type: 'SENSOR_VNEG', componentId: compId },
      { id: `${p}_l`, type: 'SENSOR_L', componentId: compId },
      { id: `${p}_out`, type: 'SENSOR_OUT', componentId: compId },
    ];
  }

  if (item.kind === 'MPG') {
    return [
      { id: 'mpg_vpos', type: 'MPG_VPOS' },
      { id: 'mpg_vneg', type: 'MPG_VNEG' },
      { id: 'mpg_a', type: 'MPG_A' },
      { id: 'mpg_b', type: 'MPG_B' },
    ];
  }

  if (item.kind === 'COS_3POS') {
    const p = item.physicalComponentId.toLowerCase();
    const base = item.physicalComponentId;
    return [
      { id: `${p}_1_a`, type: 'CONTACT_PIN', componentId: `${base}_1`, contactType: 'NO', pin: 'A' },
      { id: `${p}_1_b`, type: 'CONTACT_PIN', componentId: `${base}_1`, contactType: 'NO', pin: 'B' },
      { id: `${p}_2_a`, type: 'CONTACT_PIN', componentId: `${base}_2`, contactType: 'NO', pin: 'A' },
      { id: `${p}_2_b`, type: 'CONTACT_PIN', componentId: `${base}_2`, contactType: 'NO', pin: 'B' },
    ];
  }

  if (item.kind === 'EMS') {
    const cType = contactTypeOverride ?? item.goldenContactType ?? 'NC';
    return [
      { id: 'ems_a', type: 'CONTACT_PIN', componentId: 'EMS', contactType: cType, pin: 'A' },
      { id: 'ems_b', type: 'CONTACT_PIN', componentId: 'EMS', contactType: cType, pin: 'B' },
    ];
  }

  // MC1 DC 24V 線圈
  return [
    { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
    { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
  ];
}
