import type { WiringNode } from '@laddernet/core-wiring';
import {
  FX3U_32MR_COM_GROUPS,
  FX3U_MT_INPUT_ADDRESSES,
  type PlacedComponentState,
  type Q1ComponentCatalogItem,
  type WiringComponentId,
} from './wiringCatalog.js';

/**
 * 工乙 01300 第六題「污水池排放控制」（01300-10802106）22 顆直式現場電氣符號目錄：
 * 搭配 4 座常駐盤內主體（無 HMI、無外掛 PSU）：
 * 1. AC 220V 控制電源（pwr_ac_l / pwr_ac_n）
 * 2. 三菱 FX3U-32MR PLC（L/N/G、內建 +24V/0V/S/S、X0–X17、COM1–COM3 AC 黃端 ＋ COM4 變頻器乾接點藍端）
 * 3. 緩啟動器 SMC（smc_bypass_a/b、smc_ol_a/b、smc_start_a/b）
 * 4. 變頻器 INV（inv_ol_a/b、inv_com / inv_fwd / inv_sps 獨立低壓乾接點）
 *
 * 端點對齊與寬敞走廊設計：
 * - 上排輸入 13 顆：COS（3 段 1手/0停/2自）＋ PB1–PB6 ＋ PXS1–PXS6（3 線 PNP/NPN 近接開關，56px 寬距直落 X11–X16）
 * - 下排輸出 9 顆：BZ、PL1–PL3（PL3 虛線標註 SV 代替）、PL4–PL6、MC1、MC2（單列齊底構成平整 AC N 共母線）
 */
export const Q6_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入端現場元件（13 顆，DC 24V 藍線，支援 PNP 源型 / NPN 漏型自選） ===
  {
    id: 'COS',
    shortLabel: 'COS',
    title: 'COS 三段選擇開關（1 手動 / 0 停機 / 2 自動）',
    zone: 'input',
    kind: 'COS_3POS',
    physicalComponentId: 'COS',
    cos3PinLabels: ['1手動', '2自動'],
    defaultPos: { x: 326, y: 44 },
    pinIds: ['cos_1_a', 'cos_1_b', 'cos_2_a', 'cos_2_b'],
  },
  {
    id: 'PB1',
    shortLabel: 'PB1',
    title: 'PB1 手動／自動開始運轉按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB1',
    goldenContactType: 'NO',
    defaultPos: { x: 403, y: 46 },
    pinIds: ['pb1_a', 'pb1_b'],
  },
  {
    id: 'PB2',
    shortLabel: 'PB2',
    title: 'PB2 手動進水電磁閥 SV 交替按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB2',
    goldenContactType: 'NO',
    defaultPos: { x: 453, y: 46 },
    pinIds: ['pb2_a', 'pb2_b'],
  },
  {
    id: 'PB3',
    shortLabel: 'PB3',
    title: 'PB3 手動 M1 泵浦交替啟停按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB3',
    goldenContactType: 'NO',
    defaultPos: { x: 503, y: 46 },
    pinIds: ['pb3_a', 'pb3_b'],
  },
  {
    id: 'PB4',
    shortLabel: 'PB4',
    title: 'PB4 手動 M2 泵浦低速交替按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB4',
    goldenContactType: 'NO',
    defaultPos: { x: 553, y: 46 },
    pinIds: ['pb4_a', 'pb4_b'],
  },
  {
    id: 'PB5',
    shortLabel: 'PB5',
    title: 'PB5 故障復歸／警報 BZ 消音按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB5',
    goldenContactType: 'NO',
    defaultPos: { x: 603, y: 46 },
    pinIds: ['pb5_a', 'pb5_b'],
  },
  {
    id: 'PB6',
    shortLabel: 'PB6',
    title: 'PB6 緊急停止按鈕 EMS（§六.3 規定 1b 常閉接點，支援 a / b 切換測試）',
    zone: 'input',
    kind: 'EMS',
    physicalComponentId: 'PB6',
    goldenContactType: 'NC',
    defaultPos: { x: 653, y: 46 },
    pinIds: ['pb6_a', 'pb6_b'],
  },
  {
    id: 'PXS1',
    shortLabel: 'PXS1',
    title: 'PXS1 (S1) 3 線式水位近接開關（V+ 棕 / V- 藍 / OUT 黑）',
    zone: 'input',
    kind: 'PROX_3WIRE',
    physicalComponentId: 'PXS1',
    defaultPos: { x: 798, y: 42 },
    pinIds: ['pxs1_vp', 'pxs1_vn', 'pxs1_out'],
  },
  {
    id: 'PXS2',
    shortLabel: 'PXS2',
    title: 'PXS2 (S2) 3 線式水位近接開關（V+ 棕 / V- 藍 / OUT 黑）',
    zone: 'input',
    kind: 'PROX_3WIRE',
    physicalComponentId: 'PXS2',
    defaultPos: { x: 856, y: 42 },
    pinIds: ['pxs2_vp', 'pxs2_vn', 'pxs2_out'],
  },
  {
    id: 'PXS3',
    shortLabel: 'PXS3',
    title: 'PXS3 (S3) 3 線式水位近接開關（V+ 棕 / V- 藍 / OUT 黑）',
    zone: 'input',
    kind: 'PROX_3WIRE',
    physicalComponentId: 'PXS3',
    defaultPos: { x: 914, y: 42 },
    pinIds: ['pxs3_vp', 'pxs3_vn', 'pxs3_out'],
  },
  {
    id: 'PXS4',
    shortLabel: 'PXS4',
    title: 'PXS4 (S4) 3 線式水位近接開關（V+ 棕 / V- 藍 / OUT 黑）',
    zone: 'input',
    kind: 'PROX_3WIRE',
    physicalComponentId: 'PXS4',
    defaultPos: { x: 972, y: 42 },
    pinIds: ['pxs4_vp', 'pxs4_vn', 'pxs4_out'],
  },
  {
    id: 'PXS5',
    shortLabel: 'PXS5',
    title: 'PXS5 (S5) 3 線式水位近接開關（V+ 棕 / V- 藍 / OUT 黑）',
    zone: 'input',
    kind: 'PROX_3WIRE',
    physicalComponentId: 'PXS5',
    defaultPos: { x: 1030, y: 42 },
    pinIds: ['pxs5_vp', 'pxs5_vn', 'pxs5_out'],
  },
  {
    id: 'PXS6',
    shortLabel: 'PXS6',
    title: 'PXS6 (S6) 3 線式水位近接開關（V+ 棕 / V- 藍 / OUT 黑）',
    zone: 'input',
    kind: 'PROX_3WIRE',
    physicalComponentId: 'PXS6',
    defaultPos: { x: 1088, y: 42 },
    pinIds: ['pxs6_vp', 'pxs6_vn', 'pxs6_out'],
  },

  // === 輸出端現場元件（9 顆，AC 220V 黃線，單列齊底對齊 COM1–COM3） ===
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 警報蜂鳴器（S5 高水位 1Hz 斷續響 / 過載恆響，AC 220V）',
    zone: 'output',
    kind: 'BZ',
    physicalComponentId: 'BZ',
    defaultPos: { x: 205, y: 540 },
    pinIds: ['bz_a', 'bz_b'],
  },
  {
    id: 'PL1',
    shortLabel: 'PL1',
    title: 'PL1 M1 泵浦指示燈（緩啟動 3s 閃爍 / 全速恆亮，AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL1',
    defaultPos: { x: 292, y: 540 },
    pinIds: ['pl1_a', 'pl1_b'],
  },
  {
    id: 'PL2',
    shortLabel: 'PL2',
    title: 'PL2 M2 泵浦指示燈（自動 40% 閃、100% 亮 / 手動 40% 恆亮，AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL2',
    defaultPos: { x: 374, y: 540 },
    pinIds: ['pl2_a', 'pl2_b'],
  },
  {
    id: 'PL3',
    shortLabel: 'PL3',
    title: 'PL3 進水電磁閥指示燈（§六.1 以 PL3 代替測試 SV，AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL3',
    subNote: 'SV(代替)',
    defaultPos: { x: 458, y: 540 },
    pinIds: ['pl3_a', 'pl3_b'],
  },
  {
    id: 'PL4',
    shortLabel: 'PL4',
    title: 'PL4 水位訊息碼 [4] 指示燈（異常時 1Hz 閃爍，AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL4',
    defaultPos: { x: 562, y: 540 },
    pinIds: ['pl4_a', 'pl4_b'],
  },
  {
    id: 'PL5',
    shortLabel: 'PL5',
    title: 'PL5 水位訊息碼 [2] 指示燈（異常時 1Hz 閃爍，AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL5',
    defaultPos: { x: 644, y: 540 },
    pinIds: ['pl5_a', 'pl5_b'],
  },
  {
    id: 'PL6',
    shortLabel: 'PL6',
    title: 'PL6 水位訊息碼 [1] 指示燈（異常時 1Hz 閃爍，AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL6',
    defaultPos: { x: 726, y: 540 },
    pinIds: ['pl6_a', 'pl6_b'],
  },
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 緩啟動器 SMC / M1 主電源電磁接觸器（3HP，AC 220V）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    defaultPos: { x: 822, y: 540 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 變頻器 INV / M2 主電源電磁接觸器（1HP，AC 220V）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC2',
    defaultPos: { x: 912, y: 540 },
    pinIds: ['mc2_a', 'mc2_b'],
  },
];

export const Q6_COMPONENT_BY_ID: Readonly<Record<string, Q1ComponentCatalogItem>> =
  Object.fromEntries(Q6_COMPONENT_CATALOG.map((item) => [item.id, item]));

/**
 * 第 6 題常駐硬體網表基礎節點（AC 220V ＋ FX3U-32MR 內建 DC 24V ＋ 緩啟動器 SMC ＋ 變頻器 INV，共 55 節點）。
 */
export function createQ6BaseNodes(): WiringNode[] {
  const nodes: WiringNode[] = [
    { id: 'pwr_ac_l', type: 'POWER_AC_L' },
    { id: 'pwr_ac_n', type: 'POWER_AC_N' },
    { id: 'plc_ac_l', type: 'PLC_AC_L' },
    { id: 'plc_ac_n', type: 'PLC_AC_N' },
    { id: 'plc_ac_g', type: 'PLC_AC_G' },
    { id: 'pwr_24v', type: 'POWER_POS' },
    { id: 'pwr_0v', type: 'POWER_GND' },
    { id: 'plc_ss', type: 'PLC_SS' },
  ];

  for (const addr of FX3U_MT_INPUT_ADDRESSES) {
    nodes.push({ id: `plc_${addr.toLowerCase()}`, type: 'PLC_IN', address: addr });
  }
  for (const grp of FX3U_32MR_COM_GROUPS) {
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

  // 常駐主體：緩啟動器 SMC（BYPASS 常開、Tc-Tb 1b 過載、R/START 啟動線圈）
  nodes.push(
    {
      id: 'smc_bypass_a',
      type: 'CONTACT_PIN',
      componentId: 'SMC_BYPASS',
      contactType: 'NO',
      pin: 'A',
    },
    {
      id: 'smc_bypass_b',
      type: 'CONTACT_PIN',
      componentId: 'SMC_BYPASS',
      contactType: 'NO',
      pin: 'B',
    },
    {
      id: 'smc_ol_a',
      type: 'CONTACT_PIN',
      componentId: 'SMC_OL',
      contactType: 'NC',
      pin: 'A',
    },
    {
      id: 'smc_ol_b',
      type: 'CONTACT_PIN',
      componentId: 'SMC_OL',
      contactType: 'NC',
      pin: 'B',
    },
    { id: 'smc_start_a', type: 'LOAD_PIN', componentId: 'SMC_START', pin: 'A' },
    { id: 'smc_start_b', type: 'LOAD_PIN', componentId: 'SMC_START', pin: 'B' },
  );

  // 常駐主體：變頻器 INV（Tc-Tb 1b 過載 ＋ 獨立無電壓邏輯端 COM / FWD / SPS）
  nodes.push(
    {
      id: 'inv_ol_a',
      type: 'CONTACT_PIN',
      componentId: 'INV_OL',
      contactType: 'NC',
      pin: 'A',
    },
    {
      id: 'inv_ol_b',
      type: 'CONTACT_PIN',
      componentId: 'INV_OL',
      contactType: 'NC',
      pin: 'B',
    },
    { id: 'inv_com', type: 'INV_COM', componentId: 'INV' },
    { id: 'inv_fwd', type: 'INV_FWD', componentId: 'INV' },
    { id: 'inv_sps', type: 'INV_SPS', componentId: 'INV' },
  );

  return nodes;
}

export function createQ6DefaultPlacedComponents(): PlacedComponentState[] {
  return Q6_COMPONENT_CATALOG.map((item) => {
    const supportsAb =
      item.kind === 'PB' ||
      item.kind === 'TH' ||
      item.kind === 'EMS' ||
      item.kind === 'LIMIT_SW';
    return {
      id: item.id,
      position: { ...item.defaultPos },
      ...(supportsAb ? { contactType: item.goldenContactType ?? 'NO' } : {}),
    };
  });
}

export function createQ6NodesForComponent(
  id: WiringComponentId,
  contactTypeOverride?: 'NO' | 'NC',
  sensorPolarity: 'PNP' | 'NPN' = 'PNP',
): WiringNode[] {
  const spec = Q6_COMPONENT_BY_ID[id];
  if (!spec) return [];

  if (spec.kind === 'COS_3POS') {
    const [p1a, p1b, p2a, p2b] = spec.pinIds;
    return [
      {
        id: p1a!,
        type: 'CONTACT_PIN',
        componentId: 'COS_1',
        contactType: 'NO',
        pin: 'A',
      },
      {
        id: p1b!,
        type: 'CONTACT_PIN',
        componentId: 'COS_1',
        contactType: 'NO',
        pin: 'B',
      },
      {
        id: p2a!,
        type: 'CONTACT_PIN',
        componentId: 'COS_2',
        contactType: 'NO',
        pin: 'A',
      },
      {
        id: p2b!,
        type: 'CONTACT_PIN',
        componentId: 'COS_2',
        contactType: 'NO',
        pin: 'B',
      },
    ];
  }

  if (spec.kind === 'PROX_3WIRE') {
    const [vp, vn, out] = spec.pinIds;
    return [
      {
        id: vp!,
        type: 'PROX_VPOS',
        componentId: spec.physicalComponentId,
        sensorPolarity,
      },
      {
        id: vn!,
        type: 'PROX_VNEG',
        componentId: spec.physicalComponentId,
        sensorPolarity,
      },
      {
        id: out!,
        type: 'PROX_OUT',
        componentId: spec.physicalComponentId,
        sensorPolarity,
      },
    ];
  }

  if (spec.kind === 'PB' || spec.kind === 'EMS' || spec.kind === 'TH') {
    const cType = contactTypeOverride ?? spec.goldenContactType ?? 'NO';
    const [pinA, pinB] = spec.pinIds;
    return [
      {
        id: pinA!,
        type: 'CONTACT_PIN',
        componentId: spec.physicalComponentId,
        contactType: cType,
        pin: 'A',
      },
      {
        id: pinB!,
        type: 'CONTACT_PIN',
        componentId: spec.physicalComponentId,
        contactType: cType,
        pin: 'B',
      },
    ];
  }

  // AC 220V 輸出負載：BZ / PL1–PL6 / MC1 / MC2
  const [pinA, pinB] = spec.pinIds;
  return [
    { id: pinA!, type: 'LOAD_PIN', componentId: spec.physicalComponentId, pin: 'A' },
    { id: pinB!, type: 'LOAD_PIN', componentId: spec.physicalComponentId, pin: 'B' },
  ];
}
