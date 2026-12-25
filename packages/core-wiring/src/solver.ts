import Graph from 'graphology';
import { normalizeOctalAddress } from './address.js';
import type {
  Netlist,
  WiringDiagnostic,
  WiringNode,
  WiringSolveResult,
} from './types.js';

const DEFAULT_COM_GROUP = 'COM0';

interface ContactPinPair {
  componentId: string;
  contactType: 'NO' | 'NC';
  pinA?: string;
  pinB?: string;
}

interface LoadPinPair {
  pinA?: string;
  pinB?: string;
}

interface BfsResult {
  visited: Set<string>;
  parent: Map<string, string | null>;
}

function bfsFromSources(graph: Graph, sourceIds: string[]): BfsResult {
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
    if (current === undefined) {
      break;
    }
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

function reconstructPath(parent: Map<string, string | null>, targetId: string): string[] {
  const path: string[] = [];
  let cursor: string | null | undefined = targetId;
  while (cursor !== null && cursor !== undefined) {
    path.push(cursor);
    cursor = parent.get(cursor);
  }
  path.reverse();
  return path;
}

/**
 * 動態接線求解純函式：依據 Netlist、外部實體開關狀態與 PLC 輸出狀態，
 * 計算電源短路、Sink/Source 輸入 X 狀態與實體負載導通狀態。
 *
 * 阻抗邊界原則：
 * - `PLC_SS`、`PLC_IN`、`LOAD_PIN` 內部皆不建立無阻抗導通邊。
 */
export function solveWiring(
  netlist: Netlist,
  physicalInputs: Record<string, boolean>,
  plcOutputs: Record<string, boolean>,
): WiringSolveResult {
  const diagnostics: WiringDiagnostic[] = [];
  const normalizedPlcInAddr = new Map<string, string>();
  const normalizedPlcOutAddr = new Map<string, string>();
  const normalizedPlcOutputs: Record<string, boolean> = {};

  // 1. 靜態位址驗證（Netlist 中的 PLC_IN / PLC_OUT 以及傳入之 plcOutputs 鍵值）
  for (const node of netlist.nodes) {
    if (node.type === 'PLC_IN') {
      const normalized =
        node.address !== undefined ? normalizeOctalAddress(node.address, 'X') : null;
      if (normalized === null) {
        diagnostics.push({
          code: 'INVALID_ADDRESS',
          message: `無效的 PLC 輸入八進位位址：${String(node.address)}（合法範圍 X0~X37，禁止 8/9）`,
          involvedNodeIds: [node.id],
        });
      } else {
        normalizedPlcInAddr.set(node.id, normalized);
      }
    } else if (node.type === 'PLC_OUT') {
      const normalized =
        node.address !== undefined ? normalizeOctalAddress(node.address, 'Y') : null;
      if (normalized === null) {
        diagnostics.push({
          code: 'INVALID_ADDRESS',
          message: `無效的 PLC 輸出八進位位址：${String(node.address)}（合法範圍 Y0~Y37，禁止 8/9）`,
          involvedNodeIds: [node.id],
        });
      } else {
        normalizedPlcOutAddr.set(node.id, normalized);
      }
    }
  }

  for (const [rawAddr, state] of Object.entries(plcOutputs)) {
    const normalized = normalizeOctalAddress(rawAddr, 'Y');
    if (normalized === null) {
      diagnostics.push({
        code: 'INVALID_ADDRESS',
        message: `plcOutputs 包含無效的八進位輸出位址：${rawAddr}（合法範圍 Y0~Y37，禁止 8/9）`,
      });
    } else {
      normalizedPlcOutputs[normalized] = state;
    }
  }

  if (diagnostics.length > 0) {
    return {
      ok: false,
      shortCircuit: false,
      diagnostics,
      plcInputs: {},
      plantLoads: {},
    };
  }

  // 2. 建立動態開關無向圖（嚴格不含 LOAD_PIN、PLC_SS、PLC_IN 之任何內部無阻抗邊）
  const graph = new Graph({ type: 'undirected', allowSelfLoops: false, multi: false });

  const powerPosIds: string[] = [];
  const powerGndIds: string[] = [];
  const plcSsIds: string[] = [];
  const plcInNodes: WiringNode[] = [];
  const plcOutNodes: WiringNode[] = [];
  const plcComByGroup = new Map<string, string[]>();
  const contactGroups = new Map<string, ContactPinPair>();
  const loadGroups = new Map<string, LoadPinPair>();

  for (const node of netlist.nodes) {
    if (!graph.hasNode(node.id)) {
      graph.addNode(node.id);
    }

    switch (node.type) {
      case 'POWER_POS':
        powerPosIds.push(node.id);
        break;
      case 'POWER_GND':
        powerGndIds.push(node.id);
        break;
      case 'PLC_SS':
        plcSsIds.push(node.id);
        break;
      case 'PLC_IN':
        plcInNodes.push(node);
        break;
      case 'PLC_COM': {
        const group = node.comGroup ?? DEFAULT_COM_GROUP;
        const list = plcComByGroup.get(group) ?? [];
        list.push(node.id);
        plcComByGroup.set(group, list);
        break;
      }
      case 'PLC_OUT':
        plcOutNodes.push(node);
        break;
      case 'CONTACT_PIN': {
        if (node.componentId !== undefined && node.contactType !== undefined) {
          const contactIndex = node.contactIndex ?? 0;
          const groupKey = `${node.componentId}::${node.contactType}::${contactIndex}`;
          const pair = contactGroups.get(groupKey) ?? {
            componentId: node.componentId,
            contactType: node.contactType,
          };
          if (node.pin === 'A') {
            pair.pinA = node.id;
          } else if (node.pin === 'B') {
            pair.pinB = node.id;
          }
          contactGroups.set(groupKey, pair);
        }
        break;
      }
      case 'LOAD_PIN': {
        if (node.componentId !== undefined) {
          const pair = loadGroups.get(node.componentId) ?? {};
          if (node.pin === 'A') {
            pair.pinA = node.id;
          } else if (node.pin === 'B') {
            pair.pinB = node.id;
          }
          loadGroups.set(node.componentId, pair);
        }
        break;
      }
    }
  }

  // 加入使用者導線
  for (const edge of netlist.edges) {
    if (
      edge.from !== edge.to &&
      graph.hasNode(edge.from) &&
      graph.hasNode(edge.to)
    ) {
      graph.mergeEdge(edge.from, edge.to);
    }
  }

  // 加入閉合外部開關接點動態邊（依 (componentId, contactType, contactIndex ?? 0) 分組）
  for (const pair of contactGroups.values()) {
    if (pair.pinA === undefined || pair.pinB === undefined || pair.pinA === pair.pinB) {
      continue;
    }
    const isActuated = physicalInputs[pair.componentId] ?? false;
    const isClosed = pair.contactType === 'NO' ? isActuated : !isActuated;
    if (isClosed) {
      graph.mergeEdge(pair.pinA, pair.pinB);
    }
  }

  // 加入導通的 PLC 繼電器輸出動態邊（PLC_OUT <-> 同 comGroup 之 PLC_COM）
  for (const outNode of plcOutNodes) {
    const addr = normalizedPlcOutAddr.get(outNode.id);
    if (addr === undefined || normalizedPlcOutputs[addr] !== true) {
      continue;
    }
    const group = outNode.comGroup ?? DEFAULT_COM_GROUP;
    const comIds = plcComByGroup.get(group);
    if (comIds === undefined) {
      continue;
    }
    for (const comId of comIds) {
      if (outNode.id !== comId) {
        graph.mergeEdge(outNode.id, comId);
      }
    }
  }

  // 3. 短路偵測（最高優先權）：於無負載阻抗子圖中檢查 24V+ 是否直通 0V
  const posBfs = bfsFromSources(graph, powerPosIds);
  for (const gndId of powerGndIds) {
    if (posBfs.visited.has(gndId)) {
      return {
        ok: false,
        shortCircuit: true,
        diagnostics: [
          {
            code: 'SHORT_CIRCUIT',
            message: '電源短路警報：DC 24V+ 未經負載直接連通至 0V，已鎖定中止模擬',
            involvedNodeIds: reconstructPath(posBfs.parent, gndId),
          },
        ],
        plcInputs: {},
        plantLoads: {},
      };
    }
  }

  const gndBfs = bfsFromSources(graph, powerGndIds);

  // 4. 輸入迴路判定（支援 Sink 漏型 / Source 源型，不可混用）
  const plcInputs: Record<string, boolean> = {};
  for (const inNode of plcInNodes) {
    const addr = normalizedPlcInAddr.get(inNode.id);
    if (addr !== undefined) {
      plcInputs[addr] = false;
    }
  }

  if (plcSsIds.length > 0 || plcInNodes.length > 0) {
    const ssConnectedPos = plcSsIds.filter((id) => posBfs.visited.has(id));
    const ssConnectedGnd = plcSsIds.filter((id) => gndBfs.visited.has(id));

    if (ssConnectedPos.length > 0 && ssConnectedGnd.length > 0) {
      diagnostics.push({
        code: 'POLARITY_MISMATCH',
        message: 'PLC 輸入共用端 S/S 同時混接 24V+（漏型）與 0V（源型），同單元不可混用極性',
        involvedNodeIds: [...ssConnectedPos, ...ssConnectedGnd],
      });
    } else if (ssConnectedPos.length === 0 && ssConnectedGnd.length === 0) {
      diagnostics.push({
        code: 'MISSING_SS_POWER',
        message: 'PLC 輸入共用端 S/S 未連接至 DC 24V+ 或 0V，所有輸入點 X 無法導通',
        involvedNodeIds: plcSsIds.length > 0 ? [...plcSsIds] : undefined,
      });
    } else if (ssConnectedPos.length > 0) {
      // 漏型（Sink，對應 NPN）：S/S 接 24V+，X 接 0V 導通
      for (const inNode of plcInNodes) {
        const addr = normalizedPlcInAddr.get(inNode.id);
        if (addr === undefined) {
          continue;
        }
        if (gndBfs.visited.has(inNode.id)) {
          plcInputs[addr] = true;
        } else if (posBfs.visited.has(inNode.id)) {
          plcInputs[addr] = false;
          diagnostics.push({
            code: 'POLARITY_MISMATCH',
            message: `極性不符：S/S 為漏型（接 24V+），但輸入點 ${addr} 連通至 24V+ 而非 0V`,
            involvedNodeIds: [inNode.id, ...ssConnectedPos],
          });
        }
      }
    } else {
      // 源型（Source，對應 PNP）：S/S 接 0V，X 接 24V+ 導通
      for (const inNode of plcInNodes) {
        const addr = normalizedPlcInAddr.get(inNode.id);
        if (addr === undefined) {
          continue;
        }
        if (posBfs.visited.has(inNode.id)) {
          plcInputs[addr] = true;
        } else if (gndBfs.visited.has(inNode.id)) {
          plcInputs[addr] = false;
          diagnostics.push({
            code: 'POLARITY_MISMATCH',
            message: `極性不符：S/S 為源型（接 0V），但輸入點 ${addr} 連通至 0V 而非 24V+`,
            involvedNodeIds: [inNode.id, ...ssConnectedGnd],
          });
        }
      }
    }
  }

  // 5. 輸出負載判定（線圈兩端分別連通 24V+ 與 0V 即導通）
  const plantLoads: Record<string, boolean> = {};
  for (const [componentId, pair] of loadGroups.entries()) {
    if (pair.pinA === undefined || pair.pinB === undefined) {
      plantLoads[componentId] = false;
      continue;
    }
    const energizedAB =
      posBfs.visited.has(pair.pinA) && gndBfs.visited.has(pair.pinB);
    const energizedBA =
      posBfs.visited.has(pair.pinB) && gndBfs.visited.has(pair.pinA);
    plantLoads[componentId] = energizedAB || energizedBA;
  }

  return {
    ok: diagnostics.length === 0,
    shortCircuit: false,
    diagnostics,
    plcInputs,
    plantLoads,
  };
}
