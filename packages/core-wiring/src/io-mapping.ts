import Graph from 'graphology';
import { normalizeOctalAddress } from './address.js';
import type { Netlist, WiringNode } from './types.js';

export type InputPolarity = 'SINK' | 'SOURCE' | 'UNWIRED' | 'CONFLICT';

export interface IoContactRef {
  componentId: string;
  contactType: 'NO' | 'NC';
  contactIndex: number;
}

export interface IoInputMappingEntry {
  address: string;
  wired: boolean;
  contacts: IoContactRef[];
  chainLabel: string;
}

export interface ComGroupMappingEntry {
  comGroup: string;
  powerSource: 'POWER_POS' | 'POWER_GND' | 'NONE';
  seriesContacts: IoContactRef[];
  label: string;
}

export interface IoOutputMappingEntry {
  address: string;
  comGroup: string;
  wired: boolean;
  loadIds: string[];
  seriesContacts: IoContactRef[];
  comContacts: IoContactRef[];
  chainLabel: string;
}

export interface IoMappingReport {
  polarity: InputPolarity;
  polarityLabel: string;
  inputs: IoInputMappingEntry[];
  comGroups: ComGroupMappingEntry[];
  outputs: IoOutputMappingEntry[];
}

const DEFAULT_COM_GROUP = 'COM0';

interface TraceEdge {
  to: string;
  contact?: IoContactRef;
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
  return `${ref.componentId} (${ref.contactType})`;
}

function formatCompactContactRef(ref: IoContactRef): string {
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
  }
  // 狀態鍵區分 (nodeId, hasContact) 以支援 requireContact 優先避開 0-接點直短路
  const visited = new Set<string>();
  const queue: QueueNode[] = [{ nodeId: startId, contacts: [] }];
  visited.add(`${startId}|0`);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === undefined) break;

    if (cur.nodeId !== startId && targetIds.has(cur.nodeId)) {
      if (!requireContact || cur.contacts.length > 0) {
        return { reachedNode: cur.nodeId, contacts: cur.contacts };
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
      const stateKey = `${edge.to}|${nextContacts.length > 0 ? '1' : '0'}`;
      if (visited.has(stateKey)) continue;
      visited.add(stateKey);
      queue.push({ nodeId: edge.to, contacts: nextContacts });
    }
  }

  return null;
}

/**
 * 不綁定固定 X/Y 位址，透過無向圖拓樸自動反推：
 * 1. S/S 極性（Sink 漏型 / Source 源型 / 未接 S/S / 極性衝突）；
 * 2. 每個 PLC 輸入點 X0–X22 實際串接之外部開關與接點型態（NO/NC）；
 * 3. 每個 PLC 輸出共用端 COM 與輸出點 Y0–Y17 實際驅動之負載與串接鏈（如 MC1(NO) → PL1）。
 */
export function extractIoMapping(netlist: Netlist): IoMappingReport {
  const nodeById = new Map<string, WiringNode>();
  const powerPosIds = new Set<string>();
  const powerGndIds = new Set<string>();
  const allPowerIds = new Set<string>();
  const plcSsIds: string[] = [];
  const plcInNodes: Array<{ id: string; address: string }> = [];
  const plcOutNodes: Array<{ id: string; address: string; comGroup: string }> = [];
  const plcComGroups = new Map<string, string[]>();

  const contactPairs = new Map<
    string,
    { componentId: string; contactType: 'NO' | 'NC'; contactIndex: number; pinA?: string; pinB?: string }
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
        allPowerIds.add(node.id);
        break;
      case 'POWER_GND':
        powerGndIds.add(node.id);
        allPowerIds.add(node.id);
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
        if (node.componentId !== undefined && node.contactType !== undefined) {
          const idx = node.contactIndex ?? 0;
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

  // 建立純導線無向圖（判斷 S/S 接至何極）與導線＋開關接點鄰接表（不跨負載）
  const adj = new Map<string, TraceEdge[]>();
  const addAdj = (u: string, v: string, contact?: IoContactRef): void => {
    const listU = adj.get(u) ?? [];
    listU.push(contact !== undefined ? { to: v, contact } : { to: v });
    adj.set(u, listU);
    const listV = adj.get(v) ?? [];
    listV.push(contact !== undefined ? { to: u, contact } : { to: u });
    adj.set(v, listV);
  };

  for (const edge of netlist.edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to) || edge.from === edge.to) {
      continue;
    }
    if (!wireGraph.hasEdge(edge.from, edge.to)) {
      wireGraph.addEdge(edge.from, edge.to);
    }
    addAdj(edge.from, edge.to);
  }

  for (const pair of contactPairs.values()) {
    if (pair.pinA !== undefined && pair.pinB !== undefined) {
      addAdj(pair.pinA, pair.pinB, {
        componentId: pair.componentId,
        contactType: pair.contactType,
        contactIndex: pair.contactIndex,
      });
    }
  }

  const loads: LoadEntry[] = [];
  for (const pair of loadPairs.values()) {
    if (pair.pinA !== undefined && pair.pinB !== undefined) {
      loads.push({ componentId: pair.componentId, pinA: pair.pinA, pinB: pair.pinB });
    }
  }

  // 1. 偵測 S/S 極性（純導線直連）
  const posWireReach = bfsReachable(wireGraph, [...powerPosIds]);
  const gndWireReach = bfsReachable(wireGraph, [...powerGndIds]);
  const ssOnPos = plcSsIds.some((id) => posWireReach.has(id));
  const ssOnGnd = plcSsIds.some((id) => gndWireReach.has(id));

  let polarity: InputPolarity;
  let polarityLabel: string;
  if (ssOnPos && ssOnGnd) {
    polarity = 'CONFLICT';
    polarityLabel = '極性衝突（S/S 同時連通 24V+ 與 0V）';
  } else if (ssOnPos) {
    polarity = 'SINK';
    polarityLabel = 'Sink 漏型（S/S → 24V+，外部開關接 0V）';
  } else if (ssOnGnd) {
    polarity = 'SOURCE';
    polarityLabel = 'Source 源型（S/S → 0V，外部開關接 24V+）';
  } else {
    polarity = 'UNWIRED';
    polarityLabel = '未接 S/S 電源';
  }

  // 通用阻隔節點：不允許路徑穿越 PLC 內部端子與其他電源端
  const allPlcTerminalIds = new Set<string>([
    ...plcSsIds,
    ...plcInNodes.map((n) => n.id),
    ...plcOutNodes.map((n) => n.id),
    ...[...plcComGroups.values()].flat(),
    ...allPowerIds,
  ]);

  // 2. 反推所有 X 輸入點（八進位排序）
  const inputReturnRail =
    polarity === 'SINK'
      ? powerGndIds
      : polarity === 'SOURCE'
        ? powerPosIds
        : allPowerIds;

  const sortedInputs = [...plcInNodes].sort(
    (a, b) => octalValue(a.address) - octalValue(b.address),
  );

  const inputs: IoInputMappingEntry[] = sortedInputs.map((entry) => {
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

  // 3. 反推每個 COM 共用端群組之供電來源與串聯安全接點
  const sortedComNames = [...plcComGroups.keys()].sort((a, b) => a.localeCompare(b));
  const comInfoMap = new Map<string, ComGroupMappingEntry>();
  const comGroups: ComGroupMappingEntry[] = [];

  for (const comGroup of sortedComNames) {
    const comNodeIds = plcComGroups.get(comGroup) ?? [];
    let powerSource: 'POWER_POS' | 'POWER_GND' | 'NONE' = 'NONE';
    let seriesContacts: IoContactRef[] = [];

    for (const comId of comNodeIds) {
      const toPos = findShortestContactPath(adj, comId, powerPosIds, allPlcTerminalIds, false);
      if (toPos !== null) {
        powerSource = 'POWER_POS';
        seriesContacts = dedupeContacts(toPos.contacts);
        break;
      }
      const toGnd = findShortestContactPath(adj, comId, powerGndIds, allPlcTerminalIds, false);
      if (toGnd !== null) {
        powerSource = 'POWER_GND';
        seriesContacts = dedupeContacts(toGnd.contacts);
        break;
      }
    }

    const powerText =
      powerSource === 'POWER_POS'
        ? '24V+'
        : powerSource === 'POWER_GND'
          ? '0V'
          : '未接電源';
    const label =
      powerSource === 'NONE'
        ? '未接電源'
        : seriesContacts.length > 0
          ? `${powerText} 經 ${seriesContacts.map(formatCompactContactRef).join(' → ')}`
          : powerText;

    const info: ComGroupMappingEntry = {
      comGroup,
      powerSource,
      seriesContacts,
      label,
    };
    comInfoMap.set(comGroup, info);
    comGroups.push(info);
  }

  // 4. 反推所有 Y 輸出點驅動的實體負載與串接輔助接點鏈（嚴格跨 LOAD 邊判定，免疫共地串線誤判）
  const sortedOutputs = [...plcOutNodes].sort(
    (a, b) => octalValue(a.address) - octalValue(b.address),
  );

  const outputs: IoOutputMappingEntry[] = sortedOutputs.map((entry) => {
    const comInfo = comInfoMap.get(entry.comGroup);
    const comContacts = comInfo?.seriesContacts ?? [];
    const loadReturnRail =
      comInfo?.powerSource === 'POWER_POS'
        ? powerGndIds
        : comInfo?.powerSource === 'POWER_GND'
          ? powerPosIds
          : allPowerIds;

    const drivenLoadIds: string[] = [];
    const collectedSeriesContacts: IoContactRef[] = [];
    const perLoadSegments: string[] = [];

    for (const load of loads) {
      // 嘗試 A 進 B 出，或 B 進 A 出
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

      let matchedContacts: IoContactRef[] | null = null;
      if (fromYtoA !== null && fromBtoRail !== null) {
        matchedContacts = dedupeContacts([...fromYtoA.contacts, ...fromBtoRail.contacts]);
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
          matchedContacts = dedupeContacts([...fromYtoB.contacts, ...fromAtoRail.contacts]);
        }
      }

      if (matchedContacts !== null) {
        drivenLoadIds.push(load.componentId);
        collectedSeriesContacts.push(...matchedContacts);
        const seg =
          matchedContacts.length > 0
            ? `${matchedContacts.map(formatCompactContactRef).join(' → ')} → ${load.componentId}`
            : load.componentId;
        perLoadSegments.push(seg);
      }
    }

    const seriesContacts = dedupeContacts(collectedSeriesContacts);
    const wired = drivenLoadIds.length > 0;
    const chainLabel = wired ? perLoadSegments.join(' / ') : '未接線';

    return {
      address: entry.address,
      comGroup: entry.comGroup,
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
    inputs,
    comGroups,
    outputs,
  };
}
