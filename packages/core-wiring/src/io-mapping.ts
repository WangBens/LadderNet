import Graph from 'graphology';
import { normalizeOctalAddress } from './address.js';
import type { Netlist, PowerDomain, WireColor, WiringNode } from './types.js';

export type InputPolarity = 'SINK' | 'SOURCE' | 'UNWIRED' | 'CONFLICT';

export interface IoContactRef {
  componentId: string;
  contactType: 'NO' | 'NC';
  contactIndex: number;
  /** 3 腳單刀雙擲開關（如 COS：位置1/NC、位置2/NO） */
  isSpdt?: boolean;
}

export interface IoInputMappingEntry {
  address: string;
  wired: boolean;
  contacts: IoContactRef[];
  chainLabel: string;
}

export type ComPowerSource =
  | 'POWER_POS'
  | 'POWER_GND'
  | 'PSU_DC_POS'
  | 'PSU_DC_GND'
  | 'POWER_AC_L'
  | 'POWER_AC_N'
  | 'NONE';

export interface ComGroupMappingEntry {
  comGroup: string;
  powerSource: ComPowerSource;
  powerDomain: PowerDomain;
  seriesContacts: IoContactRef[];
  label: string;
}

export interface IoOutputMappingEntry {
  address: string;
  comGroup: string;
  powerDomain: PowerDomain;
  wireColors: WireColor[];
  wired: boolean;
  loadIds: string[];
  seriesContacts: IoContactRef[];
  comContacts: IoContactRef[];
  chainLabel: string;
}

export interface IoMappingReport {
  polarity: InputPolarity;
  polarityLabel: string;
  plcAcPowered: boolean;
  psuAcPowered: boolean;
  srDcPowered: boolean;
  srPoweredByPsu: boolean;
  srPolarityReversed: boolean;
  hmiDcPowered: boolean;
  hmiPoweredByPsu: boolean;
  hmiPolarityReversed: boolean;
  usesPlcInternalDc24v: boolean;
  usesExternalPsuDc24v: boolean;
  inputs: IoInputMappingEntry[];
  comGroups: ComGroupMappingEntry[];
  outputs: IoOutputMappingEntry[];
}

const DEFAULT_COM_GROUP = 'COM0';

interface TraceEdge {
  to: string;
  contact?: IoContactRef;
  wireColor?: WireColor;
}

interface LoadEntry {
  componentId: string;
  pinA: string;
  pinB: string;
}

function octalValue(addr: string): number {
  return Number.parseInt(addr.slice(1), 8);
}

function formatContactRef(ref: IoContactRef): string {
  if (ref.isSpdt === true) {
    return ref.contactType === 'NC'
      ? `${ref.componentId} (位置1/NC)`
      : `${ref.componentId} (位置2/NO)`;
  }
  return `${ref.componentId} (${ref.contactType})`;
}

function formatCompactContactRef(ref: IoContactRef): string {
  if (ref.isSpdt === true) {
    return ref.contactType === 'NC'
      ? `${ref.componentId}(1/NC)`
      : `${ref.componentId}(2/NO)`;
  }
  return `${ref.componentId}(${ref.contactType})`;
}

function dedupeContacts(list: ReadonlyArray<IoContactRef>): IoContactRef[] {
  const seen = new Set<string>();
  const out: IoContactRef[] = [];
  for (const c of list) {
    const k = `${c.componentId}:${c.contactType}:${c.contactIndex}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(c);
    }
  }
  return out;
}

function dedupeColors(list: ReadonlyArray<WireColor>): WireColor[] {
  const out: WireColor[] = [];
  for (const c of list) {
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

function bfsReachable(graph: Graph, starts: ReadonlyArray<string>): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const s of starts) {
    if (graph.hasNode(s) && !visited.has(s)) {
      visited.add(s);
      queue.push(s);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === undefined) break;
    for (const next of graph.neighbors(cur)) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

interface PathResult {
  reachedNode: string;
  contacts: IoContactRef[];
  colors: WireColor[];
}

/**
 * 在純導線＋開關接點圖（不跨越負載與不穿越阻隔節點）上搜尋最短路徑至目標節點集合。
 */
function findShortestContactPath(
  adj: ReadonlyMap<string, TraceEdge[]>,
  startId: string,
  targetIds: ReadonlySet<string>,
  blockedIds: ReadonlySet<string>,
  requireContact = false,
): PathResult | null {
  interface QueueNode {
    nodeId: string;
    contacts: IoContactRef[];
    colors: WireColor[];
  }
  const visited = new Set<string>();
  const queue: QueueNode[] = [{ nodeId: startId, contacts: [], colors: [] }];
  visited.add(`${startId}|0`);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === undefined) break;

    if (cur.nodeId !== startId && targetIds.has(cur.nodeId)) {
      if (!requireContact || cur.contacts.length > 0) {
        return {
          reachedNode: cur.nodeId,
          contacts: cur.contacts,
          colors: cur.colors,
        };
      }
      continue;
    }

    for (const edge of adj.get(cur.nodeId) ?? []) {
      const isTarget = targetIds.has(edge.to);
      if (!isTarget && blockedIds.has(edge.to)) {
        continue;
      }
      const nextContacts =
        edge.contact !== undefined ? [...cur.contacts, edge.contact] : cur.contacts;
      const nextColors =
        edge.wireColor !== undefined ? [...cur.colors, edge.wireColor] : cur.colors;
      const stateKey = `${edge.to}|${nextContacts.length > 0 ? '1' : '0'}`;
      if (visited.has(stateKey)) continue;
      visited.add(stateKey);
      queue.push({ nodeId: edge.to, contacts: nextContacts, colors: nextColors });
    }
  }

  return null;
}

/**
 * 不綁定固定 X/Y 位址，透過無向圖拓樸自動反推：
 * 1. S/S 極性（Sink 漏型 / Source 源型 / 未接 S/S / 極性衝突）與 PLC 交流受電狀態；
 * 2. 每個 PLC 輸入點 X0–X22 實際串接之外部開關與接點型態（含 3 腳 COS 位置1/NC、位置2/NO）；
 * 3. 每個 PLC 輸出共用端 COM 與輸出點 Y0–Y17 實際驅動之負載、電源域（AC / DC）、線色與串接鏈。
 */
export function extractIoMapping(netlist: Netlist): IoMappingReport {
  const nodeById = new Map<string, WiringNode>();
  const powerPosIds = new Set<string>();
  const powerGndIds = new Set<string>();
  const psuDcPosIds = new Set<string>();
  const psuDcGndIds = new Set<string>();
  const psuAcLIds: string[] = [];
  const psuAcNIds: string[] = [];
  const srDcPosIds: string[] = [];
  const srDcGndIds: string[] = [];
  const hmiDcPosIds: string[] = [];
  const hmiDcGndIds: string[] = [];
  const powerAcLIds = new Set<string>();
  const powerAcNIds = new Set<string>();
  const allDcPowerIds = new Set<string>();
  const allPowerIds = new Set<string>();
  const plcAcLIds: string[] = [];
  const plcAcNIds: string[] = [];
  const plcAcGIds: string[] = [];
  const plcSsIds: string[] = [];
  const plcInNodes: Array<{ id: string; address: string }> = [];
  const plcOutNodes: Array<{ id: string; address: string; comGroup: string }> = [];
  const plcComGroups = new Map<string, string[]>();

  const comPinByGroup = new Map<string, string>();
  const contactPairs = new Map<
    string,
    {
      componentId: string;
      contactType: 'NO' | 'NC';
      contactIndex: number;
      pinA?: string;
      pinB?: string;
    }
  >();
  const loadPairs = new Map<string, { componentId: string; pinA?: string; pinB?: string }>();

  const wireGraph = new Graph({ type: 'undirected', allowSelfLoops: false, multi: false });

  for (const node of netlist.nodes) {
    nodeById.set(node.id, node);
    if (!wireGraph.hasNode(node.id)) {
      wireGraph.addNode(node.id);
    }

    switch (node.type) {
      case 'POWER_POS':
        powerPosIds.add(node.id);
        allDcPowerIds.add(node.id);
        allPowerIds.add(node.id);
        break;
      case 'POWER_GND':
        powerGndIds.add(node.id);
        allDcPowerIds.add(node.id);
        allPowerIds.add(node.id);
        break;
      case 'PSU_DC_POS':
        psuDcPosIds.add(node.id);
        allDcPowerIds.add(node.id);
        allPowerIds.add(node.id);
        break;
      case 'PSU_DC_GND':
        psuDcGndIds.add(node.id);
        allDcPowerIds.add(node.id);
        allPowerIds.add(node.id);
        break;
      case 'PSU_AC_L':
        psuAcLIds.push(node.id);
        break;
      case 'PSU_AC_N':
        psuAcNIds.push(node.id);
        break;
      case 'SR_DC_POS':
        srDcPosIds.push(node.id);
        break;
      case 'SR_DC_GND':
        srDcGndIds.push(node.id);
        break;
      case 'HMI_DC_POS':
        hmiDcPosIds.push(node.id);
        break;
      case 'HMI_DC_GND':
        hmiDcGndIds.push(node.id);
        break;
      case 'HMI_DC_G':
        break;
      case 'POWER_AC_L':
        powerAcLIds.add(node.id);
        allPowerIds.add(node.id);
        break;
      case 'POWER_AC_N':
        powerAcNIds.add(node.id);
        allPowerIds.add(node.id);
        break;
      case 'PLC_AC_L':
        plcAcLIds.push(node.id);
        break;
      case 'PLC_AC_N':
        plcAcNIds.push(node.id);
        break;
      case 'PLC_AC_G':
        plcAcGIds.push(node.id);
        break;
      case 'PLC_SS':
        plcSsIds.push(node.id);
        break;
      case 'PLC_IN': {
        const norm =
          node.address !== undefined ? normalizeOctalAddress(node.address, 'X') : null;
        if (norm !== null) {
          plcInNodes.push({ id: node.id, address: norm });
        }
        break;
      }
      case 'PLC_COM': {
        const group = node.comGroup ?? DEFAULT_COM_GROUP;
        const list = plcComGroups.get(group) ?? [];
        list.push(node.id);
        plcComGroups.set(group, list);
        break;
      }
      case 'PLC_OUT': {
        const norm =
          node.address !== undefined ? normalizeOctalAddress(node.address, 'Y') : null;
        if (norm !== null) {
          const group = node.comGroup ?? DEFAULT_COM_GROUP;
          plcOutNodes.push({ id: node.id, address: norm, comGroup: group });
          if (!plcComGroups.has(group)) {
            plcComGroups.set(group, []);
          }
        }
        break;
      }
      case 'CONTACT_PIN': {
        if (node.componentId !== undefined) {
          const idx = node.contactIndex ?? 0;
          if (node.pin === 'COM') {
            comPinByGroup.set(`${node.componentId}::${idx}`, node.id);
          } else if (node.contactType !== undefined) {
            const key = `${node.componentId}::${node.contactType}::${idx}`;
            const pair = contactPairs.get(key) ?? {
              componentId: node.componentId,
              contactType: node.contactType,
              contactIndex: idx,
            };
            if (node.pin === 'A') pair.pinA = node.id;
            else if (node.pin === 'B') pair.pinB = node.id;
            contactPairs.set(key, pair);
          }
        }
        break;
      }
      case 'LOAD_PIN': {
        if (node.componentId !== undefined) {
          const pair = loadPairs.get(node.componentId) ?? { componentId: node.componentId };
          if (node.pin === 'A') pair.pinA = node.id;
          else if (node.pin === 'B') pair.pinB = node.id;
          loadPairs.set(node.componentId, pair);
        }
        break;
      }
    }
  }

  // 建立純導線無向圖與導線＋開關接點鄰接表（不跨負載）
  const adj = new Map<string, TraceEdge[]>();
  const addAdj = (u: string, v: string, contact?: IoContactRef, wireColor?: WireColor): void => {
    const listU = adj.get(u) ?? [];
    listU.push({
      to: v,
      ...(contact !== undefined ? { contact } : {}),
      ...(wireColor !== undefined ? { wireColor } : {}),
    });
    adj.set(u, listU);
    const listV = adj.get(v) ?? [];
    listV.push({
      to: u,
      ...(contact !== undefined ? { contact } : {}),
      ...(wireColor !== undefined ? { wireColor } : {}),
    });
    adj.set(v, listV);
  };

  for (const edge of netlist.edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to) || edge.from === edge.to) {
      continue;
    }
    if (!wireGraph.hasEdge(edge.from, edge.to)) {
      wireGraph.addEdge(edge.from, edge.to);
    }
    addAdj(edge.from, edge.to, undefined, edge.wireColor);
  }

  for (const pair of contactPairs.values()) {
    const comPinId = comPinByGroup.get(`${pair.componentId}::${pair.contactIndex}`);
    const resolvedPinA = pair.pinA ?? comPinId;
    const isSpdt = pair.pinA === undefined && comPinId !== undefined;
    if (resolvedPinA !== undefined && pair.pinB !== undefined) {
      addAdj(resolvedPinA, pair.pinB, {
        componentId: pair.componentId,
        contactType: pair.contactType,
        contactIndex: pair.contactIndex,
        ...(isSpdt ? { isSpdt: true } : {}),
      });
    }
  }

  const loads: LoadEntry[] = [];
  for (const pair of loadPairs.values()) {
    if (pair.pinA !== undefined && pair.pinB !== undefined) {
      loads.push({ componentId: pair.componentId, pinA: pair.pinA, pinB: pair.pinB });
    }
  }

  // 1. 偵測 PLC 交流受電、外掛 PSU 受電、安全電驛 SR DC 24V 極性與 S/S 極性
  const posWireReach = bfsReachable(wireGraph, [...powerPosIds]);
  const gndWireReach = bfsReachable(wireGraph, [...powerGndIds]);
  const psuPosWireReach = bfsReachable(wireGraph, [...psuDcPosIds]);
  const psuGndWireReach = bfsReachable(wireGraph, [...psuDcGndIds]);
  const acLWireReach = bfsReachable(wireGraph, [...powerAcLIds]);
  const acNWireReach = bfsReachable(wireGraph, [...powerAcNIds]);

  const plcAcPowered =
    plcAcLIds.length === 0 || plcAcNIds.length === 0
      ? true
      : (plcAcLIds.some((id) => acLWireReach.has(id)) &&
          plcAcNIds.some((id) => acNWireReach.has(id))) ||
        (plcAcLIds.some((id) => acNWireReach.has(id)) &&
          plcAcNIds.some((id) => acLWireReach.has(id)));

  const hasPsu =
    psuAcLIds.length > 0 &&
    psuAcNIds.length > 0 &&
    psuDcPosIds.size > 0 &&
    psuDcGndIds.size > 0;
  const psuAcPowered = !hasPsu
    ? true
    : (psuAcLIds.some((id) => acLWireReach.has(id)) &&
        psuAcNIds.some((id) => acNWireReach.has(id))) ||
      (psuAcLIds.some((id) => acNWireReach.has(id)) &&
        psuAcNIds.some((id) => acLWireReach.has(id)));

  const usesPlcInternalDc24v = netlist.edges.some(
    (e) =>
      powerPosIds.has(e.from) ||
      powerPosIds.has(e.to) ||
      powerGndIds.has(e.from) ||
      powerGndIds.has(e.to),
  );
  const usesExternalPsuDc24v = netlist.edges.some(
    (e) =>
      psuDcPosIds.has(e.from) ||
      psuDcPosIds.has(e.to) ||
      psuDcGndIds.has(e.from) ||
      psuDcGndIds.has(e.to),
  );

  const hasSrDc = srDcPosIds.length > 0 && srDcGndIds.length > 0;
  const srOnPsuCorrect =
    psuAcPowered &&
    psuDcPosIds.size > 0 &&
    psuDcGndIds.size > 0 &&
    srDcPosIds.some((id) => psuPosWireReach.has(id)) &&
    srDcGndIds.some((id) => psuGndWireReach.has(id));
  const srOnPsuReversed =
    psuAcPowered &&
    psuDcPosIds.size > 0 &&
    psuDcGndIds.size > 0 &&
    srDcPosIds.some((id) => psuGndWireReach.has(id)) &&
    srDcGndIds.some((id) => psuPosWireReach.has(id));
  const srOnIntCorrect =
    powerPosIds.size > 0 &&
    powerGndIds.size > 0 &&
    srDcPosIds.some((id) => posWireReach.has(id)) &&
    srDcGndIds.some((id) => gndWireReach.has(id));
  const srOnIntReversed =
    powerPosIds.size > 0 &&
    powerGndIds.size > 0 &&
    srDcPosIds.some((id) => gndWireReach.has(id)) &&
    srDcGndIds.some((id) => posWireReach.has(id));

  const srDcPowered = !hasSrDc || srOnPsuCorrect || srOnIntCorrect;
  const srPoweredByPsu = !hasSrDc || srOnPsuCorrect;
  const srPolarityReversed = hasSrDc && !srDcPowered && (srOnPsuReversed || srOnIntReversed);

  const hasHmiDc = hmiDcPosIds.length > 0 && hmiDcGndIds.length > 0;
  const hmiOnPsuCorrect =
    psuAcPowered &&
    psuDcPosIds.size > 0 &&
    psuDcGndIds.size > 0 &&
    hmiDcPosIds.some((id) => psuPosWireReach.has(id)) &&
    hmiDcGndIds.some((id) => psuGndWireReach.has(id));
  const hmiOnPsuReversed =
    psuAcPowered &&
    psuDcPosIds.size > 0 &&
    psuDcGndIds.size > 0 &&
    hmiDcPosIds.some((id) => psuGndWireReach.has(id)) &&
    hmiDcGndIds.some((id) => psuPosWireReach.has(id));
  const hmiOnIntCorrect =
    powerPosIds.size > 0 &&
    powerGndIds.size > 0 &&
    hmiDcPosIds.some((id) => posWireReach.has(id)) &&
    hmiDcGndIds.some((id) => gndWireReach.has(id));
  const hmiOnIntReversed =
    powerPosIds.size > 0 &&
    powerGndIds.size > 0 &&
    hmiDcPosIds.some((id) => gndWireReach.has(id)) &&
    hmiDcGndIds.some((id) => posWireReach.has(id));

  const hmiDcPowered = !hasHmiDc || hmiOnPsuCorrect || hmiOnIntCorrect;
  const hmiPoweredByPsu = !hasHmiDc || hmiOnPsuCorrect;
  const hmiPolarityReversed =
    hasHmiDc && !hmiDcPowered && (hmiOnPsuReversed || hmiOnIntReversed);

  const ssOnPsuPos = psuAcPowered && plcSsIds.some((id) => psuPosWireReach.has(id));
  const ssOnPsuGnd = psuAcPowered && plcSsIds.some((id) => psuGndWireReach.has(id));
  const ssOnIntPos = plcSsIds.some((id) => posWireReach.has(id));
  const ssOnIntGnd = plcSsIds.some((id) => gndWireReach.has(id));

  const ssHitCount =
    (ssOnPsuPos ? 1 : 0) +
    (ssOnPsuGnd ? 1 : 0) +
    (ssOnIntPos ? 1 : 0) +
    (ssOnIntGnd ? 1 : 0);

  const ssOnPsu = ssOnPsuPos || ssOnPsuGnd;
  const ssOnPos = ssOnPsuPos || ssOnIntPos;
  const ssOnGnd = ssOnPsuGnd || ssOnIntGnd;
  const dcSourceTag = ssOnPsu ? 'PSU ' : 'PLC ';

  let polarity: InputPolarity;
  let polarityLabel: string;
  if (ssHitCount > 1) {
    polarity = 'CONFLICT';
    polarityLabel = '極性衝突（S/S 同時混接不同極性或不同直流電源）';
  } else if (ssOnPos) {
    polarity = 'SINK';
    polarityLabel = `Sink 漏型（S/S → ${dcSourceTag}24V+，外部開關接 ${dcSourceTag}0V）`;
  } else if (ssOnGnd) {
    polarity = 'SOURCE';
    polarityLabel = `Source 源型（S/S → ${dcSourceTag}0V，外部開關接 ${dcSourceTag}24V+）`;
  } else {
    polarity = 'UNWIRED';
    polarityLabel =
      hasPsu && !psuAcPowered ? '未接 S/S 電源（PSU 尚未受電）' : '未接 S/S 電源';
  }

  // 通用阻隔節點：禁止路徑跨越其他電源極，並避免經由無關之 PLC X/Y 訊號端折返；
  // 允許經由外部螺絲端子（COM1→COM2→COM3、PLC L→PSU L、SR 0V→開關 0V 等）正常逐點串接（Daisy-Chain）！
  const allPlcTerminalIds = new Set<string>([
    ...plcInNodes.map((n) => n.id),
    ...plcOutNodes.map((n) => n.id),
    ...allPowerIds,
  ]);

  // 2. 反推所有 X 輸入點（八進位排序）— 嚴格鎖定與 S/S 相同之獨立直流電源域（禁止跨電源假導通）
  const inputReturnRail =
    ssOnPsuPos
      ? psuDcGndIds
      : ssOnPsuGnd
        ? psuDcPosIds
        : ssOnIntPos
          ? powerGndIds
          : ssOnIntGnd
            ? powerPosIds
            : allDcPowerIds;

  const sortedInputs = [...plcInNodes].sort(
    (a, b) => octalValue(a.address) - octalValue(b.address),
  );

  // 收集主動式感測器／伺服 RDY／手搖輪靜態連接之 PLC_IN 標記（供第 3 題 I/O 對照表顯示）
  const activeInputLabels = new Map<string, string[]>();
  const activeInputContacts = new Map<string, IoContactRef[]>();
  const tagInputReach = (
    nodeId: string,
    label: string,
    contact?: IoContactRef,
  ): void => {
    const reached = bfsReachable(wireGraph, [nodeId]);
    for (const inNode of plcInNodes) {
      if (reached.has(inNode.id)) {
        const list = activeInputLabels.get(inNode.address) ?? [];
        if (!list.includes(label)) list.push(label);
        activeInputLabels.set(inNode.address, list);
        if (contact !== undefined) {
          const cList = activeInputContacts.get(inNode.address) ?? [];
          if (!cList.some((c) => c.componentId === contact.componentId)) {
            cList.push(contact);
          }
          activeInputContacts.set(inNode.address, cList);
        }
      }
    }
  };
  const sensorLConnected = new Map<string, boolean>();
  for (const node of netlist.nodes) {
    if (node.type === 'SENSOR_L' && node.componentId !== undefined) {
      const lReach = bfsReachable(wireGraph, [node.id]);
      const tiedToPos =
        [...psuDcPosIds].some((id) => lReach.has(id)) ||
        [...powerPosIds].some((id) => lReach.has(id));
      sensorLConnected.set(node.componentId, tiedToPos);
    }
  }
  for (const node of netlist.nodes) {
    if (node.type === 'SENSOR_OUT' && node.componentId !== undefined) {
      const isNc = sensorLConnected.get(node.componentId) === true;
      tagInputReach(
        node.id,
        `${node.componentId} (${isNc ? 'Light-ON/NC' : 'Dark-ON/NO'})`,
        { componentId: node.componentId, contactType: isNc ? 'NC' : 'NO', contactIndex: 0 },
      );
    } else if (node.type === 'PROX_OUT' && node.componentId !== undefined) {
      const pol = node.sensorPolarity ?? 'PNP';
      tagInputReach(
        node.id,
        `${node.componentId} (3線 ${pol})`,
        { componentId: node.componentId, contactType: 'NO', contactIndex: 0 },
      );
    } else if (node.type === 'SERVO_RDY') {
      tagInputReach(node.id, 'RDY (伺服備妥 CN1-45)');
    } else if (node.type === 'MPG_A') {
      tagInputReach(node.id, 'MPG-A (手搖輪 A相)');
    } else if (node.type === 'MPG_B') {
      tagInputReach(node.id, 'MPG-B (手搖輪 B相)');
    } else if (node.type === 'DSW_BIT_1') {
      tagInputReach(node.id, '指撥 DSW BIT 1');
    } else if (node.type === 'DSW_BIT_2') {
      tagInputReach(node.id, '指撥 DSW BIT 2');
    } else if (node.type === 'DSW_BIT_4') {
      tagInputReach(node.id, '指撥 DSW BIT 4');
    } else if (node.type === 'DSW_BIT_8') {
      tagInputReach(node.id, '指撥 DSW BIT 8');
    }
  }

  const inputs: IoInputMappingEntry[] = sortedInputs.map((entry) => {
    const specialLabels = activeInputLabels.get(entry.address);
    if (specialLabels !== undefined && specialLabels.length > 0) {
      return {
        address: entry.address,
        wired: true,
        contacts: activeInputContacts.get(entry.address) ?? [],
        chainLabel: specialLabels.join(' / '),
      };
    }
    const pathWithContact = findShortestContactPath(
      adj,
      entry.id,
      inputReturnRail,
      allPlcTerminalIds,
      true,
    );
    if (pathWithContact !== null) {
      const contacts = dedupeContacts(pathWithContact.contacts);
      return {
        address: entry.address,
        wired: true,
        contacts,
        chainLabel: contacts.map(formatContactRef).join(' → '),
      };
    }
    const directPath = findShortestContactPath(
      adj,
      entry.id,
      inputReturnRail,
      allPlcTerminalIds,
      false,
    );
    if (directPath !== null) {
      return {
        address: entry.address,
        wired: true,
        contacts: [],
        chainLabel: '直連電源（無外部開關）',
      };
    }
    return {
      address: entry.address,
      wired: false,
      contacts: [],
      chainLabel: '未接線',
    };
  });

  // 3. 反推每個 COM 共用端群組之供電來源（AC 優先，向下相容 DC）與串聯安全接點
  const sortedComNames = [...plcComGroups.keys()].sort((a, b) => a.localeCompare(b));
  const comInfoMap = new Map<string, ComGroupMappingEntry & { colors: WireColor[] }>();
  const comGroups: ComGroupMappingEntry[] = [];

  for (const comGroup of sortedComNames) {
    const comNodeIds = plcComGroups.get(comGroup) ?? [];
    let powerSource: ComPowerSource = 'NONE';
    let powerDomain: PowerDomain = 'NONE';
    let seriesContacts: IoContactRef[] = [];
    let comColors: WireColor[] = [];

    for (const comId of comNodeIds) {
      const toAcL = findShortestContactPath(adj, comId, powerAcLIds, allPlcTerminalIds, false);
      if (toAcL !== null) {
        powerSource = 'POWER_AC_L';
        powerDomain = 'AC';
        seriesContacts = dedupeContacts(toAcL.contacts);
        comColors = dedupeColors(toAcL.colors);
        break;
      }
      const toAcN = findShortestContactPath(adj, comId, powerAcNIds, allPlcTerminalIds, false);
      if (toAcN !== null) {
        powerSource = 'POWER_AC_N';
        powerDomain = 'AC';
        seriesContacts = dedupeContacts(toAcN.contacts);
        comColors = dedupeColors(toAcN.colors);
        break;
      }
      if (psuAcPowered && psuDcPosIds.size > 0) {
        const toPsuPos = findShortestContactPath(adj, comId, psuDcPosIds, allPlcTerminalIds, false);
        if (toPsuPos !== null) {
          powerSource = 'PSU_DC_POS';
          powerDomain = 'DC';
          seriesContacts = dedupeContacts(toPsuPos.contacts);
          comColors = dedupeColors(toPsuPos.colors);
          break;
        }
      }
      if (psuAcPowered && psuDcGndIds.size > 0) {
        const toPsuGnd = findShortestContactPath(adj, comId, psuDcGndIds, allPlcTerminalIds, false);
        if (toPsuGnd !== null) {
          powerSource = 'PSU_DC_GND';
          powerDomain = 'DC';
          seriesContacts = dedupeContacts(toPsuGnd.contacts);
          comColors = dedupeColors(toPsuGnd.colors);
          break;
        }
      }
      const toPos = findShortestContactPath(adj, comId, powerPosIds, allPlcTerminalIds, false);
      if (toPos !== null) {
        powerSource = 'POWER_POS';
        powerDomain = 'DC';
        seriesContacts = dedupeContacts(toPos.contacts);
        comColors = dedupeColors(toPos.colors);
        break;
      }
      const toGnd = findShortestContactPath(adj, comId, powerGndIds, allPlcTerminalIds, false);
      if (toGnd !== null) {
        powerSource = 'POWER_GND';
        powerDomain = 'DC';
        seriesContacts = dedupeContacts(toGnd.contacts);
        comColors = dedupeColors(toGnd.colors);
        break;
      }
    }

    const invComIds = netlist.nodes
      .filter((n) => n.type === 'INV_COM')
      .map((n) => n.id);
    const comReach =
      powerSource === 'NONE' && invComIds.length > 0
        ? bfsReachable(wireGraph, comNodeIds)
        : null;
    const isInvDryCom =
      comReach !== null && invComIds.some((id) => comReach.has(id));
    if (isInvDryCom) {
      powerDomain = 'DC';
    }

    const powerText =
      powerSource === 'POWER_AC_L'
        ? 'AC L'
        : powerSource === 'POWER_AC_N'
          ? 'AC N'
          : powerSource === 'PSU_DC_POS'
            ? 'PSU 24V+'
            : powerSource === 'PSU_DC_GND'
              ? 'PSU 0V'
              : powerSource === 'POWER_POS'
                ? '24V+'
                : powerSource === 'POWER_GND'
                  ? '0V'
                  : isInvDryCom
                    ? '變頻器邏輯共點 (INV COM)'
                    : '未接電源';
    const label =
      powerSource === 'NONE' && !isInvDryCom
        ? '未接電源'
        : seriesContacts.length > 0
          ? `${powerText} 經 ${seriesContacts.map(formatCompactContactRef).join(' → ')}`
          : powerText;

    const info: ComGroupMappingEntry = {
      comGroup,
      powerSource,
      powerDomain,
      seriesContacts,
      label,
    };
    comInfoMap.set(comGroup, { ...info, colors: comColors });
    comGroups.push(info);
  }

  // 4. 反推所有 Y 輸出點驅動的實體負載、所屬電源域、線色與串接輔助接點鏈
  const sortedOutputs = [...plcOutNodes].sort(
    (a, b) => octalValue(a.address) - octalValue(b.address),
  );

  // 收集伺服 CN1 輸出訊號（PP / NP / SON）靜態連接之 PLC_OUT 標記
  const activeOutputLabels = new Map<string, Array<{ id: string; label: string }>>();
  const tagOutputReach = (nodeId: string, loadId: string, label: string): void => {
    const reached = bfsReachable(wireGraph, [nodeId]);
    for (const outNode of plcOutNodes) {
      if (reached.has(outNode.id)) {
        const list = activeOutputLabels.get(outNode.address) ?? [];
        if (!list.some((x) => x.id === loadId)) list.push({ id: loadId, label });
        activeOutputLabels.set(outNode.address, list);
      }
    }
  };
  for (const node of netlist.nodes) {
    if (node.type === 'SERVO_PP') tagOutputReach(node.id, 'SERVO_PP', '伺服 PP (CN1-8)');
    else if (node.type === 'SERVO_NP') tagOutputReach(node.id, 'SERVO_NP', '伺服 NP (CN1-6)');
    else if (node.type === 'SERVO_SON') tagOutputReach(node.id, 'SERVO_SON', '伺服 SON (CN1-14)');
    else if (node.type === 'DSW_DIG_0') tagOutputReach(node.id, 'DSW_DIG_0', '指撥選位 10^-1');
    else if (node.type === 'DSW_DIG_1') tagOutputReach(node.id, 'DSW_DIG_1', '指撥選位 10^0');
    else if (node.type === 'DSW_DIG_2') tagOutputReach(node.id, 'DSW_DIG_2', '指撥選位 10^1');
    else if (node.type === 'DSW_DIG_3') tagOutputReach(node.id, 'DSW_DIG_3', '指撥選位 10^2');
    else if (node.type === 'INV_FWD') tagOutputReach(node.id, 'INV_FWD', '變頻器 FWD (正轉)');
    else if (node.type === 'INV_SPS') tagOutputReach(node.id, 'INV_SPS', '變頻器 SPS (40% 低速)');
  }

  const outputs: IoOutputMappingEntry[] = sortedOutputs.map((entry) => {
    const comInfo = comInfoMap.get(entry.comGroup);
    const comContacts = comInfo?.seriesContacts ?? [];
    const powerDomain: PowerDomain = comInfo?.powerDomain ?? 'NONE';
    const loadReturnRail =
      comInfo?.powerSource === 'POWER_AC_L'
        ? powerAcNIds
        : comInfo?.powerSource === 'POWER_AC_N'
          ? powerAcLIds
          : comInfo?.powerSource === 'PSU_DC_POS'
            ? psuDcGndIds
            : comInfo?.powerSource === 'PSU_DC_GND'
              ? psuDcPosIds
              : comInfo?.powerSource === 'POWER_POS'
                ? powerGndIds
                : comInfo?.powerSource === 'POWER_GND'
                  ? powerPosIds
                  : allPowerIds;

    const drivenLoadIds: string[] = [];
    const collectedSeriesContacts: IoContactRef[] = [];
    const collectedColors: WireColor[] = [...(comInfo?.colors ?? [])];
    const perLoadSegments: string[] = [];

    for (const load of loads) {
      const fromYtoA = findShortestContactPath(
        adj,
        entry.id,
        new Set([load.pinA]),
        allPlcTerminalIds,
        false,
      );
      const fromBtoRail =
        fromYtoA !== null
          ? findShortestContactPath(adj, load.pinB, loadReturnRail, allPlcTerminalIds, false)
          : null;

      let upstreamContacts: IoContactRef[] | null = null;
      let returnContacts: IoContactRef[] | null = null;
      if (fromYtoA !== null && fromBtoRail !== null) {
        upstreamContacts = dedupeContacts(fromYtoA.contacts);
        returnContacts = dedupeContacts(fromBtoRail.contacts);
        collectedColors.push(...fromYtoA.colors, ...fromBtoRail.colors);
      } else {
        const fromYtoB = findShortestContactPath(
          adj,
          entry.id,
          new Set([load.pinB]),
          allPlcTerminalIds,
          false,
        );
        const fromAtoRail =
          fromYtoB !== null
            ? findShortestContactPath(adj, load.pinA, loadReturnRail, allPlcTerminalIds, false)
            : null;
        if (fromYtoB !== null && fromAtoRail !== null) {
          upstreamContacts = dedupeContacts(fromYtoB.contacts);
          returnContacts = dedupeContacts(fromAtoRail.contacts);
          collectedColors.push(...fromYtoB.colors, ...fromAtoRail.colors);
        }
      }

      if (upstreamContacts !== null && returnContacts !== null) {
        const matchedContacts = dedupeContacts([...upstreamContacts, ...returnContacts]);
        drivenLoadIds.push(load.componentId);
        collectedSeriesContacts.push(...matchedContacts);
        const parts: string[] = [];
        if (upstreamContacts.length > 0) {
          parts.push(...upstreamContacts.map(formatCompactContactRef));
        }
        parts.push(load.componentId);
        if (returnContacts.length > 0) {
          parts.push(...returnContacts.map(formatCompactContactRef));
        }
        perLoadSegments.push(parts.join(' → '));
      }
    }

    const specialOuts = activeOutputLabels.get(entry.address) ?? [];
    for (const sOut of specialOuts) {
      if (!drivenLoadIds.includes(sOut.id)) {
        drivenLoadIds.push(sOut.id);
        perLoadSegments.push(sOut.label);
      }
    }

    const seriesContacts = dedupeContacts(collectedSeriesContacts);
    const wireColors = dedupeColors(collectedColors);
    const wired = drivenLoadIds.length > 0;
    const chainLabel = wired ? perLoadSegments.join(' / ') : '未接線';

    return {
      address: entry.address,
      comGroup: entry.comGroup,
      powerDomain: wired ? powerDomain : 'NONE',
      wireColors,
      wired,
      loadIds: drivenLoadIds,
      seriesContacts,
      comContacts,
      chainLabel,
    };
  });

  return {
    polarity,
    polarityLabel,
    plcAcPowered,
    psuAcPowered,
    srDcPowered,
    srPoweredByPsu,
    srPolarityReversed,
    hmiDcPowered,
    hmiPoweredByPsu,
    hmiPolarityReversed,
    usesPlcInternalDc24v,
    usesExternalPsuDc24v,
    inputs,
    comGroups,
    outputs,
  };
}
