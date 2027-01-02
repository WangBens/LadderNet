import Graph from 'graphology';
import type {
  Netlist,
  WiringDiagnostic,
  WiringNode,
} from './types.js';

export const DEFAULT_COM_GROUP = 'COM0';

export interface ContactPinPair {
  componentId: string;
  contactType: 'NO' | 'NC';
  contactIndex: number;
  pinA?: string;
  pinB?: string;
}

export interface LoadPinPair {
  pinA?: string;
  pinB?: string;
}

export interface BfsResult {
  visited: Set<string>;
  parent: Map<string, string | null>;
}

export interface ActiveDcDomain {
  name: 'PSU' | 'PLC';
  pos: Set<string>;
  gnd: Set<string>;
}

export function bfsFromSources(
  graph: Graph,
  sourceIds: ReadonlyArray<string>,
): BfsResult {
  const visited = new Set<string>();
  const parent = new Map<string, string | null>();
  const queue: string[] = [];

  for (const id of sourceIds) {
    if (graph.hasNode(id) && !visited.has(id)) {
      visited.add(id);
      parent.set(id, null);
      queue.push(id);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    if (current === undefined) break;
    for (const neighbor of graph.neighbors(current)) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        parent.set(neighbor, current);
        queue.push(neighbor);
      }
    }
  }

  return { visited, parent };
}

export function reconstructPath(
  parent: Map<string, string | null>,
  targetId: string,
): string[] {
  const path: string[] = [];
  let cursor: string | null | undefined = targetId;
  while (cursor !== null && cursor !== undefined) {
    path.push(cursor);
    cursor = parent.get(cursor);
  }
  path.reverse();
  return path;
}

export function canonicalEdgeKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

export function describeNode(
  node: WiringNode | undefined,
  fallbackId: string,
): string {
  if (!node) return fallbackId;
  switch (node.type) {
    case 'POWER_POS':
      return 'PLC 內部 DC 24V+';
    case 'POWER_GND':
      return 'PLC 內部 DC 0V';
    case 'POWER_AC_L':
      return 'AC 220V L';
    case 'POWER_AC_N':
      return 'AC 220V N';
    case 'PSU_AC_L':
      return 'PSU AC L';
    case 'PSU_AC_N':
      return 'PSU AC N';
    case 'PSU_DC_POS':
      return 'PSU DC 24V+';
    case 'PSU_DC_GND':
      return 'PSU DC 0V';
    case 'SR_DC_POS':
      return 'SR DC 24V+';
    case 'SR_DC_GND':
      return 'SR DC 0V';
    case 'HMI_DC_POS':
      return 'HMI DC 24V+';
    case 'HMI_DC_GND':
      return 'HMI DC 0V';
    case 'HMI_DC_G':
      return 'HMI G';
    case 'PLC_AC_L':
      return 'PLC L';
    case 'PLC_AC_N':
      return 'PLC N';
    case 'PLC_AC_G':
      return 'PLC G';
    case 'PLC_SS':
      return 'PLC S/S';
    case 'PLC_IN':
      return node.address ?? fallbackId;
    case 'PLC_COM':
      return node.comGroup ?? 'COM';
    case 'PLC_OUT':
      return node.address ?? fallbackId;
    case 'CONTACT_PIN': {
      const comp = node.componentId ?? fallbackId;
      if (node.pin === 'COM') return `${comp}(COM)`;
      if (node.contactType === 'NO') return `${comp}(NO)`;
      if (node.contactType === 'NC') return `${comp}(NC)`;
      return comp;
    }
    case 'LOAD_PIN':
      return node.componentId ?? fallbackId;
    case 'SERVO_OPC':
      return '伺服 OPC (CN1-7)';
    case 'SERVO_SG':
      return '伺服 SG (CN1-24)';
    case 'SERVO_PP':
      return '伺服 PP (CN1-8)';
    case 'SERVO_NP':
      return '伺服 NP (CN1-6)';
    case 'SERVO_SON':
      return '伺服 SON (CN1-14)';
    case 'SERVO_RDY':
      return '伺服 RDY (CN1-45)';
    case 'SENSOR_VPOS':
      return `${node.componentId ?? '光電'} V+`;
    case 'SENSOR_VNEG':
      return `${node.componentId ?? '光電'} V-`;
    case 'SENSOR_L':
      return `${node.componentId ?? '光電'} L`;
    case 'SENSOR_OUT':
      return `${node.componentId ?? '光電'} OUT`;
    case 'MPG_VPOS':
      return 'MPG V+';
    case 'MPG_VNEG':
      return 'MPG 0V';
    case 'MPG_A':
      return 'MPG A';
    case 'MPG_B':
      return 'MPG B';
    case 'LOADCELL_VPOS':
      return '秤重模組 24V+';
    case 'LOADCELL_VNEG':
      return '秤重模組 0V';
    case 'RS485_D_POS':
      return `${node.componentId === 'PLC' ? 'PLC CH2' : '秤重模組'} D+`;
    case 'RS485_D_NEG':
      return `${node.componentId === 'PLC' ? 'PLC CH2' : '秤重模組'} D-`;
    case 'RS485_SG':
      return `${node.componentId === 'PLC' ? 'PLC CH2' : '秤重模組'} SG`;
    case 'DSW_BIT_1':
      return '指撥 BIT 1';
    case 'DSW_BIT_2':
      return '指撥 BIT 2';
    case 'DSW_BIT_4':
      return '指撥 BIT 4';
    case 'DSW_BIT_8':
      return '指撥 BIT 8';
    case 'DSW_DIG_0':
      return '指撥 10^-1';
    case 'DSW_DIG_1':
      return '指撥 10^0';
    case 'DSW_DIG_2':
      return '指撥 10^1';
    case 'DSW_DIG_3':
      return '指撥 10^2';
    case 'PROX_VPOS':
      return `${node.componentId ?? '近接'} V+`;
    case 'PROX_VNEG':
      return `${node.componentId ?? '近接'} V-`;
    case 'PROX_OUT':
      return `${node.componentId ?? '近接'} OUT`;
    case 'INV_COM':
      return '變頻器 COM';
    case 'INV_FWD':
      return '變頻器 FWD';
    case 'INV_SPS':
      return '變頻器 SPS';
  }
}

export interface WireColorAnalysisOptions {
  /** 設為 true 時，位於 AC/DC 電源域內但未標記 wireColor 的導線也視為違規（供第 1 關審核用） */
  requireExplicitColor?: boolean;
}

/**
 * 交直流線色分析（涵蓋串聯中段靜態浮空導線，例如 Y4 → MC1-a）：
 * 建立「全開關接點 ＋ 全 COM↔Y 繼電器 ＋ 全負載閉合」之拓樸域圖，
 * 精準判定每條導線歸屬於 DC 域（應為 DC_BLUE）或 AC 域（應為 AC_YELLOW）。
 */
export function analyzeWireColors(
  netlist: Netlist,
  options?: WireColorAnalysisOptions,
): WiringDiagnostic[] {
  const requireExplicit = options?.requireExplicitColor === true;
  const nodeById = new Map<string, WiringNode>();
  const domainGraph = new Graph({ type: 'undirected', allowSelfLoops: false, multi: false });

  const dcSeeds: string[] = [];
  const acSeeds: string[] = [];
  const plcComByGroup = new Map<string, string[]>();
  const plcOutRaw: Array<{ id: string; comGroup: string }> = [];
  const comPinByGroup = new Map<string, string>();
  const contactGroupMap = new Map<string, ContactPinPair>();
  const loadGroupMap = new Map<string, LoadPinPair>();

  for (const node of netlist.nodes) {
    nodeById.set(node.id, node);
    if (!domainGraph.hasNode(node.id)) {
      domainGraph.addNode(node.id);
    }

    switch (node.type) {
      case 'POWER_POS':
      case 'POWER_GND':
      case 'PSU_DC_POS':
      case 'PSU_DC_GND':
      case 'SR_DC_POS':
      case 'SR_DC_GND':
      case 'HMI_DC_POS':
      case 'HMI_DC_GND':
      case 'PLC_SS':
      case 'PLC_IN':
      case 'SERVO_OPC':
      case 'SERVO_SG':
      case 'SERVO_PP':
      case 'SERVO_NP':
      case 'SERVO_SON':
      case 'SERVO_RDY':
      case 'SENSOR_VPOS':
      case 'SENSOR_VNEG':
      case 'SENSOR_L':
      case 'SENSOR_OUT':
      case 'MPG_VPOS':
      case 'MPG_VNEG':
      case 'MPG_A':
      case 'MPG_B':
      case 'LOADCELL_VPOS':
      case 'LOADCELL_VNEG':
      case 'RS485_D_POS':
      case 'RS485_D_NEG':
      case 'RS485_SG':
      case 'DSW_BIT_1':
      case 'DSW_BIT_2':
      case 'DSW_BIT_4':
      case 'DSW_BIT_8':
      case 'DSW_DIG_0':
      case 'DSW_DIG_1':
      case 'DSW_DIG_2':
      case 'DSW_DIG_3':
      case 'PROX_VPOS':
      case 'PROX_VNEG':
      case 'PROX_OUT':
      case 'INV_COM':
      case 'INV_FWD':
      case 'INV_SPS':
        dcSeeds.push(node.id);
        break;
      case 'HMI_DC_G':
        break;
      case 'POWER_AC_L':
      case 'POWER_AC_N':
      case 'PSU_AC_L':
      case 'PSU_AC_N':
      case 'PLC_AC_L':
      case 'PLC_AC_N':
      case 'PLC_AC_G':
        acSeeds.push(node.id);
        break;
      case 'PLC_COM': {
        const group = node.comGroup ?? DEFAULT_COM_GROUP;
        const list = plcComByGroup.get(group) ?? [];
        list.push(node.id);
        plcComByGroup.set(group, list);
        break;
      }
      case 'PLC_OUT': {
        plcOutRaw.push({ id: node.id, comGroup: node.comGroup ?? DEFAULT_COM_GROUP });
        break;
      }
      case 'CONTACT_PIN': {
        if (node.componentId !== undefined) {
          const contactIndex = node.contactIndex ?? 0;
          if (node.pin === 'COM') {
            comPinByGroup.set(`${node.componentId}::${contactIndex}`, node.id);
          } else if (node.contactType !== undefined) {
            const key = `${node.componentId}::${node.contactType}::${contactIndex}`;
            const pair = contactGroupMap.get(key) ?? {
              componentId: node.componentId,
              contactType: node.contactType,
              contactIndex,
            };
            if (node.pin === 'A') pair.pinA = node.id;
            else if (node.pin === 'B') pair.pinB = node.id;
            contactGroupMap.set(key, pair);
          }
        }
        break;
      }
      case 'LOAD_PIN': {
        if (node.componentId !== undefined) {
          const pair = loadGroupMap.get(node.componentId) ?? {};
          if (node.pin === 'A') pair.pinA = node.id;
          else if (node.pin === 'B') pair.pinB = node.id;
          loadGroupMap.set(node.componentId, pair);
        }
        break;
      }
    }
  }

  for (const pair of contactGroupMap.values()) {
    if (pair.pinA === undefined) {
      const comId = comPinByGroup.get(`${pair.componentId}::${pair.contactIndex}`);
      if (comId !== undefined) pair.pinA = comId;
    }
    if (pair.pinA !== undefined && pair.pinB !== undefined && pair.pinA !== pair.pinB) {
      domainGraph.mergeEdge(pair.pinA, pair.pinB);
    }
  }

  for (const out of plcOutRaw) {
    for (const comId of plcComByGroup.get(out.comGroup) ?? []) {
      if (comId !== out.id) domainGraph.mergeEdge(out.id, comId);
    }
  }

  for (const load of loadGroupMap.values()) {
    if (load.pinA !== undefined && load.pinB !== undefined && load.pinA !== load.pinB) {
      domainGraph.mergeEdge(load.pinA, load.pinB);
    }
  }

  for (const edge of netlist.edges) {
    if (
      edge.from !== edge.to &&
      domainGraph.hasNode(edge.from) &&
      domainGraph.hasNode(edge.to)
    ) {
      domainGraph.mergeEdge(edge.from, edge.to);
    }
  }

  const dcDomain = bfsFromSources(domainGraph, dcSeeds).visited;
  const acDomain = bfsFromSources(domainGraph, acSeeds).visited;

  const diagnostics: WiringDiagnostic[] = [];
  for (const edge of netlist.edges) {
    if (!requireExplicit && edge.wireColor === undefined) continue;
    const inDc = dcDomain.has(edge.from) || dcDomain.has(edge.to);
    const inAc = acDomain.has(edge.from) || acDomain.has(edge.to);
    if (!inDc && !inAc) continue;
    if (inDc && inAc) continue;

    const fromLbl = describeNode(nodeById.get(edge.from), edge.from);
    const toLbl = describeNode(nodeById.get(edge.to), edge.to);

    if (inDc && edge.wireColor !== 'DC_BLUE') {
      diagnostics.push({
        code: 'WIRE_COLOR_MISMATCH',
        message: `DC 直流迴路（${fromLbl} ↔ ${toLbl}）${
          edge.wireColor === 'AC_YELLOW' ? '誤用交流黃線' : '未指定直流藍線'
        }，請改用直流藍線`,
        involvedNodeIds: [edge.from, edge.to],
        involvedEdgeIds: [edge.id],
      });
    } else if (inAc && edge.wireColor !== 'AC_YELLOW') {
      diagnostics.push({
        code: 'WIRE_COLOR_MISMATCH',
        message: `AC 交流迴路（${fromLbl} ↔ ${toLbl}）${
          edge.wireColor === 'DC_BLUE' ? '誤用直流藍線' : '未指定交流黃線'
        }，請改用交流黃線`,
        involvedNodeIds: [edge.from, edge.to],
        involvedEdgeIds: [edge.id],
      });
    }
  }

  return diagnostics;
}

export interface PowerDomainChecksInput {
  graph: Graph;
  powerPosIds: ReadonlyArray<string>;
  powerGndIds: ReadonlyArray<string>;
  psuDcPosIds: ReadonlyArray<string>;
  psuDcGndIds: ReadonlyArray<string>;
  powerAcLIds: ReadonlyArray<string>;
  powerAcNIds: ReadonlyArray<string>;
  plcAcLIds: ReadonlyArray<string>;
  plcAcNIds: ReadonlyArray<string>;
  psuAcLIds: ReadonlyArray<string>;
  psuAcNIds: ReadonlyArray<string>;
  dcOnlyTerminals: ReadonlyArray<string>;
  loadEntries: ReadonlyArray<{ componentId: string; pinA?: string; pinB?: string }>;
}

export interface PowerDomainChecksResult {
  shortDiagnostic: WiringDiagnostic | null;
  intPosBfs: BfsResult;
  intGndBfs: BfsResult;
  psuPosBfs: BfsResult;
  psuGndBfs: BfsResult;
  acLBfs: BfsResult;
  acNBfs: BfsResult;
}

/**
 * 執行 3A / 3A-2 / 3B / 3C / 3D 全電源域短路、雙直流衝突與交直流混接偵測。
 */
export function evaluatePowerDomainShorts(
  input: PowerDomainChecksInput,
): PowerDomainChecksResult {
  const {
    graph,
    powerPosIds,
    powerGndIds,
    psuDcPosIds,
    psuDcGndIds,
    powerAcLIds,
    powerAcNIds,
    plcAcLIds,
    plcAcNIds,
    psuAcLIds,
    psuAcNIds,
    dcOnlyTerminals,
    loadEntries,
  } = input;

  const emptyBfs: BfsResult = { visited: new Set(), parent: new Map() };
  const intPosBfs = bfsFromSources(graph, powerPosIds);
  for (const gndId of powerGndIds) {
    if (intPosBfs.visited.has(gndId)) {
      return {
        shortDiagnostic: {
          code: 'SHORT_CIRCUIT',
          message: '直流電源短路警報：PLC 內部 DC 24V+ 未經負載直接連通至 0V，已鎖定中止模擬',
          involvedNodeIds: reconstructPath(intPosBfs.parent, gndId),
        },
        intPosBfs,
        intGndBfs: emptyBfs,
        psuPosBfs: emptyBfs,
        psuGndBfs: emptyBfs,
        acLBfs: emptyBfs,
        acNBfs: emptyBfs,
      };
    }
  }
  const intGndBfs = bfsFromSources(graph, powerGndIds);

  const psuPosBfs = bfsFromSources(graph, psuDcPosIds);
  for (const psuGndId of psuDcGndIds) {
    if (psuPosBfs.visited.has(psuGndId)) {
      return {
        shortDiagnostic: {
          code: 'SHORT_CIRCUIT',
          message: '直流電源短路警報：外掛電源供應器 PSU DC 24V+ 未經負載直接連通至 0V，已鎖定中止模擬',
          involvedNodeIds: reconstructPath(psuPosBfs.parent, psuGndId),
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs: emptyBfs,
        acLBfs: emptyBfs,
        acNBfs: emptyBfs,
      };
    }
  }
  const psuGndBfs = bfsFromSources(graph, psuDcGndIds);

  // 3A-2. 雙直流電源並聯衝突偵測
  for (const intDcId of [...powerPosIds, ...powerGndIds]) {
    if (psuPosBfs.visited.has(intDcId)) {
      return {
        shortDiagnostic: {
          code: 'DC_SOURCE_CONFLICT',
          message:
            '直流電源衝突警報：外掛電源供應器（PSU）DC 24V+ 不可與 PLC 內部 24V/0V 並聯相接，已鎖定中止模擬',
          involvedNodeIds: reconstructPath(psuPosBfs.parent, intDcId),
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs: emptyBfs,
        acNBfs: emptyBfs,
      };
    }
    if (psuGndBfs.visited.has(intDcId)) {
      return {
        shortDiagnostic: {
          code: 'DC_SOURCE_CONFLICT',
          message:
            '直流電源衝突警報：外掛電源供應器（PSU）DC 0V 不可與 PLC 內部 24V/0V 並聯相接，已鎖定中止模擬',
          involvedNodeIds: reconstructPath(psuGndBfs.parent, intDcId),
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs: emptyBfs,
        acNBfs: emptyBfs,
      };
    }
  }

  // 3B. AC 220V 短路偵測
  const acLBfs = bfsFromSources(graph, powerAcLIds);
  for (const acNId of powerAcNIds) {
    if (acLBfs.visited.has(acNId)) {
      return {
        shortDiagnostic: {
          code: 'AC_SHORT_CIRCUIT',
          message: '交流電源短路警報：AC 220V 相線 L 未經負載直接短接至中性線 N，已鎖定中止模擬',
          involvedNodeIds: reconstructPath(acLBfs.parent, acNId),
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs,
        acNBfs: emptyBfs,
      };
    }
  }
  const acNBfs = bfsFromSources(graph, powerAcNIds);

  const allDcBfsList: Array<{ label: string; bfs: BfsResult }> = [
    { label: 'PLC 內部 DC 24V+', bfs: intPosBfs },
    { label: 'PLC 內部 DC 0V', bfs: intGndBfs },
    { label: 'PSU DC 24V+', bfs: psuPosBfs },
    { label: 'PSU DC 0V', bfs: psuGndBfs },
  ];

  // 3C. 交直流混接偵測
  const acTerminalsForMixCheck = [
    ...powerAcLIds,
    ...powerAcNIds,
    ...plcAcLIds,
    ...plcAcNIds,
    ...psuAcLIds,
    ...psuAcNIds,
  ];
  for (const acId of acTerminalsForMixCheck) {
    for (const dc of allDcBfsList) {
      if (dc.bfs.visited.has(acId)) {
        return {
          shortDiagnostic: {
            code: 'AC_DC_MIXED',
            message: `交直流混接危險警報：${dc.label} 與 AC 220V 迴路直接相連，已鎖定中止模擬`,
            involvedNodeIds: reconstructPath(dc.bfs.parent, acId),
          },
          intPosBfs,
          intGndBfs,
          psuPosBfs,
          psuGndBfs,
          acLBfs,
          acNBfs,
        };
      }
    }
  }

  for (const dcTermId of dcOnlyTerminals) {
    if (acLBfs.visited.has(dcTermId)) {
      return {
        shortDiagnostic: {
          code: 'AC_DC_MIXED',
          message:
            '交直流混接危險警報：AC 220V (L) 誤接至直流迴路端子（S/S、X、PSU DC、SR DC 或 HMI DC），已鎖定中止模擬',
          involvedNodeIds: reconstructPath(acLBfs.parent, dcTermId),
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs,
        acNBfs,
      };
    }
    if (acNBfs.visited.has(dcTermId)) {
      return {
        shortDiagnostic: {
          code: 'AC_DC_MIXED',
          message:
            '交直流混接危險警報：AC 220V (N) 誤接至直流迴路端子（S/S、X、PSU DC、SR DC 或 HMI DC），已鎖定中止模擬',
          involvedNodeIds: reconstructPath(acNBfs.parent, dcTermId),
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs,
        acNBfs,
      };
    }
  }

  // 3D. 單一負載跨接交直流或跨接雙直流電源檢查
  for (const load of loadEntries) {
    if (load.pinA === undefined || load.pinB === undefined) continue;
    const aIntDc = intPosBfs.visited.has(load.pinA) || intGndBfs.visited.has(load.pinA);
    const bIntDc = intPosBfs.visited.has(load.pinB) || intGndBfs.visited.has(load.pinB);
    const aPsuDc = psuPosBfs.visited.has(load.pinA) || psuGndBfs.visited.has(load.pinA);
    const bPsuDc = psuPosBfs.visited.has(load.pinB) || psuGndBfs.visited.has(load.pinB);
    const aDc = aIntDc || aPsuDc;
    const bDc = bIntDc || bPsuDc;
    const aAc = acLBfs.visited.has(load.pinA) || acNBfs.visited.has(load.pinA);
    const bAc = acLBfs.visited.has(load.pinB) || acNBfs.visited.has(load.pinB);
    if ((aDc && bAc) || (aAc && bDc)) {
      return {
        shortDiagnostic: {
          code: 'AC_DC_MIXED',
          message: `交直流混接危險警報：負載 ${load.componentId} 兩端同時跨接交流與直流電源，已鎖定中止模擬`,
          involvedNodeIds: [load.pinA, load.pinB],
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs,
        acNBfs,
      };
    }
    if ((aIntDc && bPsuDc) || (aPsuDc && bIntDc)) {
      return {
        shortDiagnostic: {
          code: 'DC_SOURCE_CONFLICT',
          message: `直流電源衝突警報：負載 ${load.componentId} 兩端跨接 PLC 內部 DC 與外掛 PSU DC，已鎖定中止模擬`,
          involvedNodeIds: [load.pinA, load.pinB],
        },
        intPosBfs,
        intGndBfs,
        psuPosBfs,
        psuGndBfs,
        acLBfs,
        acNBfs,
      };
    }
  }

  return {
    shortDiagnostic: null,
    intPosBfs,
    intGndBfs,
    psuPosBfs,
    psuGndBfs,
    acLBfs,
    acNBfs,
  };
}
