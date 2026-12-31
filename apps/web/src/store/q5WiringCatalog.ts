import type { WiringNode } from '@laddernet/core-wiring';
import {
  FX3U_32MR_COM_GROUPS,
  FX3U_MT_INPUT_ADDRESSES,
  type PlacedComponentState,
  type Q1ComponentCatalogItem,
  type WiringComponentId,
} from './wiringCatalog.js';

/**
 * 工乙 01300 第五題「自動門開閉控制」（01300-10802105）25 顆直式現場電氣符號目錄：
 * 搭配僅 2 座常駐盤內主體（無 HMI、無外掛 PSU）：
 * 1. AC 220V 控制電源 (pwr_ac_l / pwr_ac_n)
 * 2. 三菱 FX3U-32MR 純交流繼電器型 PLC（L/N/G、內建 +24V/0V/S/S、X0–X17、COM1–COM4 / Y0–Y17）
 *
 * 端點對齊與寬敞走廊設計：
 * - PLC 定位於 { x: 130, y: 245 }，上排每格 50px（X0=377 .. X10=777 .. X15=1027）
 * - 輸入區 10 顆直落對齊 X0–X7、X10、X15（零折線直達）
 * - 輸出區 15 顆採 3 層垂直對齊分支（寬鬆水平間距 82–120px，杜絕平行軌與跳線擁擠）：
 *   * 上層 y=468：MC1a-2 / MC1b-2（間距 82px）、MC2a-2 / MC2b-2（間距 82px）、CB1、CB2（間距 120px）
 *   * 中層 y=582：MC2b-1（直落 CB1）、MC1b-1（直落 CB2）
 *   * 底層 y=696：BZ、PL1、PL2、PL3、PL4、MC1、MC2（全數齊底構成單一平整 AC N 共母線）
 */
export const Q5_COMPONENT_CATALOG: ReadonlyArray<Q1ComponentCatalogItem> = [
  // === 輸入端現場元件（10 顆，DC 24V 藍線，由 PLC 內建 +24V/0V 供電） ===
  {
    id: 'COS',
    shortLabel: 'COS',
    title: 'COS 二段模式切換開關（1 手動關門 / 2 自動關門）',
    zone: 'input',
    kind: 'COS',
    physicalComponentId: 'COS',
    cosPinLabels: ['1手動', '2自動'],
    defaultPos: { x: 305, y: 52 },
    pinIds: ['cos_com', 'cos_1', 'cos_2'],
  },
  {
    id: 'PB1',
    shortLabel: 'PB1',
    title: 'PB1 開門按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB1',
    goldenContactType: 'NO',
    defaultPos: { x: 403, y: 52 },
    pinIds: ['pb1_a', 'pb1_b'],
  },
  {
    id: 'PB2',
    shortLabel: 'PB2',
    title: 'PB2 關門按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB2',
    goldenContactType: 'NO',
    defaultPos: { x: 453, y: 52 },
    pinIds: ['pb2_a', 'pb2_b'],
  },
  {
    id: 'PB3',
    shortLabel: 'PB3',
    title: 'PB3 警報復歸按鈕（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'PB',
    physicalComponentId: 'PB3',
    goldenContactType: 'NO',
    defaultPos: { x: 503, y: 52 },
    pinIds: ['pb3_a', 'pb3_b'],
  },
  {
    id: 'LS1',
    shortLabel: 'LS1',
    title: 'LS1 門全開極限開關（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'LIMIT_SW',
    physicalComponentId: 'LS1',
    goldenContactType: 'NC',
    defaultPos: { x: 553, y: 52 },
    pinIds: ['ls1_a', 'ls1_b'],
  },
  {
    id: 'LS2',
    shortLabel: 'LS2',
    title: 'LS2 門全閉極限開關（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'LIMIT_SW',
    physicalComponentId: 'LS2',
    goldenContactType: 'NC',
    defaultPos: { x: 603, y: 52 },
    pinIds: ['ls2_a', 'ls2_b'],
  },
  {
    id: 'PH',
    shortLabel: 'PH',
    title: 'PH 對照型紅外線活體感測器（1a 接點符號）',
    zone: 'input',
    kind: 'PHOTO_CONTACT',
    physicalComponentId: 'PH',
    goldenContactType: 'NO',
    defaultPos: { x: 653, y: 52 },
    pinIds: ['ph_a', 'ph_b'],
  },
  {
    id: 'MC1_FB',
    shortLabel: 'MC1a-1',
    title: 'MC1 輔助常開接點 1a（13-14，供 §6.5 輸出確認回饋）',
    zone: 'input',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    goldenContactType: 'NO',
    auxContactIndex: 0,
    defaultPos: { x: 704, y: 56 },
    pinIds: ['mc1_fb_a', 'mc1_fb_b'],
  },
  {
    id: 'MC2_FB',
    shortLabel: 'MC2a-1',
    title: 'MC2 輔助常開接點 1a（13-14，供 §6.5 輸出確認回饋）',
    zone: 'input',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    goldenContactType: 'NO',
    auxContactIndex: 0,
    defaultPos: { x: 754, y: 56 },
    pinIds: ['mc2_fb_a', 'mc2_fb_b'],
  },
  {
    id: 'TH',
    shortLabel: 'TH',
    title: 'TH 電動門馬達積熱電驛 9A（支援 a / b 接點自選）',
    zone: 'input',
    kind: 'TH',
    physicalComponentId: 'TH',
    goldenContactType: 'NC',
    defaultPos: { x: 1003, y: 52 },
    pinIds: ['th_a', 'th_b'],
  },

  // === 輸出端現場元件（15 顆，AC 220V 黃線：上層輔點/斷路器 → 中層互鎖 → 底層負載齊平） ===
  {
    id: 'BZ',
    shortLabel: 'BZ',
    title: 'BZ 過載／活體防夾警報蜂鳴器（AC 220V）',
    zone: 'output',
    kind: 'BZ',
    physicalComponentId: 'BZ',
    defaultPos: { x: 176, y: 696 },
    pinIds: ['bz_a', 'bz_b'],
  },
  {
    id: 'MC1_NO2',
    shortLabel: 'MC1a-2',
    title: 'MC1 第二組常開接點 2a（33-34，§6.1 運轉指示接點）',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    goldenContactType: 'NO',
    auxContactIndex: 1,
    defaultPos: { x: 268, y: 468 },
    pinIds: ['mc1_no2_a', 'mc1_no2_b'],
  },
  {
    id: 'MC1_NC2',
    shortLabel: 'MC1b-2',
    title: 'MC1 第二組常閉接點 2b（41-42，§6.1 停止全開指示接點）',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    goldenContactType: 'NC',
    auxContactIndex: 1,
    defaultPos: { x: 356, y: 468 },
    pinIds: ['mc1_nc2_a', 'mc1_nc2_b'],
  },
  {
    id: 'PL1',
    shortLabel: 'PL1',
    title: 'PL1 正轉閃爍／門全開指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL1',
    defaultPos: { x: 312, y: 696 },
    pinIds: ['pl1_a', 'pl1_b'],
  },
  {
    id: 'MC2_NO2',
    shortLabel: 'MC2a-2',
    title: 'MC2 第二組常開接點 2a（33-34，§6.1 反轉指示接點）',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    goldenContactType: 'NO',
    auxContactIndex: 1,
    defaultPos: { x: 458, y: 468 },
    pinIds: ['mc2_no2_a', 'mc2_no2_b'],
  },
  {
    id: 'MC2_NC2',
    shortLabel: 'MC2b-2',
    title: 'MC2 第二組常閉接點 2b（41-42，§6.1 停止全閉指示接點）',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    goldenContactType: 'NC',
    auxContactIndex: 1,
    defaultPos: { x: 546, y: 468 },
    pinIds: ['mc2_nc2_a', 'mc2_nc2_b'],
  },
  {
    id: 'PL2',
    shortLabel: 'PL2',
    title: 'PL2 反轉閃爍／門全閉指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL2',
    defaultPos: { x: 502, y: 696 },
    pinIds: ['pl2_a', 'pl2_b'],
  },
  {
    id: 'PL3',
    shortLabel: 'PL3',
    title: 'PL3 自動模式／10s 預告指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL3',
    defaultPos: { x: 642, y: 696 },
    pinIds: ['pl3_a', 'pl3_b'],
  },
  {
    id: 'PL4',
    shortLabel: 'PL4',
    title: 'PL4 故障警報消音閃爍指示燈（AC 220V）',
    zone: 'output',
    kind: 'PL',
    physicalComponentId: 'PL4',
    defaultPos: { x: 726, y: 696 },
    pinIds: ['pl4_a', 'pl4_b'],
  },
  {
    id: 'CB1',
    shortLabel: 'CB1',
    title: 'CB1 1P 輸出確認測試斷路器（串接於 MC1 線圈迴路）',
    zone: 'output',
    kind: 'BREAKER',
    physicalComponentId: 'CB1',
    goldenContactType: 'NC',
    defaultPos: { x: 830, y: 468 },
    pinIds: ['cb1_a', 'cb1_b'],
  },
  {
    id: 'MC2_IL',
    shortLabel: 'MC2b-1',
    title: 'MC2 常閉互鎖接點 1b（21-22，§6.2 串接保護 MC1 線圈）',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC2',
    goldenContactType: 'NC',
    auxContactIndex: 0,
    defaultPos: { x: 830, y: 582 },
    pinIds: ['mc2_il_a', 'mc2_il_b'],
  },
  {
    id: 'MC1',
    shortLabel: 'MC1',
    title: 'MC1 正轉開門電磁接觸器線圈（3HP AC 220V）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC1',
    defaultPos: { x: 830, y: 696 },
    pinIds: ['mc1_a', 'mc1_b'],
  },
  {
    id: 'CB2',
    shortLabel: 'CB2',
    title: 'CB2 1P 輸出確認測試斷路器（串接於 MC2 線圈迴路）',
    zone: 'output',
    kind: 'BREAKER',
    physicalComponentId: 'CB2',
    goldenContactType: 'NC',
    defaultPos: { x: 954, y: 468 },
    pinIds: ['cb2_a', 'cb2_b'],
  },
  {
    id: 'MC1_IL',
    shortLabel: 'MC1b-1',
    title: 'MC1 常閉互鎖接點 1b（21-22，§6.2 串接保護 MC2 線圈）',
    zone: 'output',
    kind: 'MC_AUX',
    physicalComponentId: 'MC1',
    goldenContactType: 'NC',
    auxContactIndex: 0,
    defaultPos: { x: 954, y: 582 },
    pinIds: ['mc1_il_a', 'mc1_il_b'],
  },
  {
    id: 'MC2',
    shortLabel: 'MC2',
    title: 'MC2 反轉關門電磁接觸器線圈（3HP AC 220V）',
    zone: 'output',
    kind: 'MC_COIL',
    physicalComponentId: 'MC2',
    defaultPos: { x: 954, y: 696 },
    pinIds: ['mc2_a', 'mc2_b'],
  },
];

export const Q5_COMPONENT_BY_ID: Record<string, Q1ComponentCatalogItem> =
  Object.fromEntries(Q5_COMPONENT_CATALOG.map((item) => [item.id, item]));

export function createQ5DefaultPlacedComponents(): PlacedComponentState[] {
  return Q5_COMPONENT_CATALOG.map((item) => ({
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
 * 建立第 5 題 2 座常駐盤內主體之全部基礎節點（44 節點，與 data/questions/q5/golden-netlist.json 100% 1:1 對應）：
 * 1. 控制電源 AC 220V (pwr_ac_l / pwr_ac_n)
 * 2. 三菱 FX3U-32MR 純交流繼電器型 PLC (plc_ac_l/n/g, pwr_24v/0v, plc_ss, X0–X17, COM1–COM4 / Y0–Y17)
 */
export function createQ5BaseNodes(): WiringNode[] {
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
  return nodes;
}

export function createQ5NodesForComponent(
  id: WiringComponentId,
  contactTypeOverride?: 'NO' | 'NC',
): WiringNode[] {
  const item = Q5_COMPONENT_BY_ID[id];
  if (!item) return [];

  if (item.kind === 'COS') {
    return [
      { id: 'cos_com', type: 'CONTACT_PIN', componentId: 'COS', pin: 'COM' },
      { id: 'cos_1', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NC', pin: 'B' },
      { id: 'cos_2', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NO', pin: 'B' },
    ];
  }

  if (
    item.kind === 'PB' ||
    item.kind === 'TH' ||
    item.kind === 'LIMIT_SW' ||
    item.kind === 'EMS'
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

  if (item.kind === 'PHOTO_CONTACT' || item.kind === 'BREAKER') {
    const cType = item.goldenContactType ?? (item.kind === 'BREAKER' ? 'NC' : 'NO');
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

  if (item.kind === 'MC_AUX') {
    const cType = item.goldenContactType ?? 'NO';
    const cIdx = item.auxContactIndex ?? 0;
    return [
      {
        id: item.pinIds[0]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        contactIndex: cIdx,
        pin: 'A',
      },
      {
        id: item.pinIds[1]!,
        type: 'CONTACT_PIN',
        componentId: item.physicalComponentId,
        contactType: cType,
        contactIndex: cIdx,
        pin: 'B',
      },
    ];
  }

  // AC 220V 輸出負載：BZ / PL1–PL4 / MC1 / MC2
  return [
    { id: item.pinIds[0]!, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'A' },
    { id: item.pinIds[1]!, type: 'LOAD_PIN', componentId: item.physicalComponentId, pin: 'B' },
  ];
}
