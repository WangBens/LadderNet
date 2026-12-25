import Graph from 'graphology';
import { normalizeOctalAddress } from './address.js';
import type {
  Netlist,
  WiringDiagnostic,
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

export interface WiringSolver {
  solve(
    physicalInputs: Record<string, boolean>,
    plcOutputs: Record<string, boolean>,
  ): WiringSolveResult;
}

function canonicalEdgeKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

function cloneSolveResult(res: WiringSolveResult): WiringSolveResult {
  return {
    ok: res.ok,
    shortCircuit: res.shortCircuit,
    diagnostics: res.diagnostics.map((d) => ({
      ...d,
      ...(d.involvedNodeIds !== undefined
        ? { involvedNodeIds: [...d.involvedNodeIds] }
        : {}),
    })),
    plcInputs: { ...res.plcInputs },
    plantLoads: { ...res.plantLoads },
  };
}

/**
 * 建立預編譯的 Graphology 動態接線求解器（適用於高頻即時模擬與 Headless 批改）。
 * 僅在建立時驗證靜態位址與建構靜態圖，每次 solve() 僅差量切換動態接點邊，
 * 若動態開關狀態與上一次完全一致則直接命中穩態快取。
 */
export function createWiringSolver(netlist: Netlist): WiringSolver {
  const staticDiagnostics: WiringDiagnostic[] = [];
  const normalizedPlcInAddr = new Map<string, string>();
  const normalizedPlcOutAddr = new Map<string, string>();

  for (const node of netlist.nodes) {
    if (node.type === 'PLC_IN') {
      const normalized =
        node.address !== undefined ? normalizeOctalAddress(node.address, 'X') : null;
      if (normalized === null) {
        staticDiagnostics.push({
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
        staticDiagnostics.push({
          code: 'INVALID_ADDRESS',
          message: `無效的 PLC 輸出八進位位址：${String(node.address)}（合法範圍 Y0~Y37，禁止 8/9）`,
          involvedNodeIds: [node.id],
        });
      } else {
        normalizedPlcOutAddr.set(node.id, normalized);
      }
    }
  }

  // 預建靜態無向圖（嚴格不含 LOAD_PIN、PLC_SS、PLC_IN 內部無阻抗邊）
  const graph = new Graph({ type: 'undirected', allowSelfLoops: false, multi: false });
  const staticEdgeKeys = new Set<string>();

  const powerPosIds: string[] = [];
  const powerGndIds: string[] = [];
  const plcSsIds: string[] = [];
  const plcInEntries: Array<{ id: string; addr: string }> = [];
  const plcOutEntries: Array<{ id: string; addr: string; comIds: string[] }> = [];
  const plcOutRaw: Array<{ id: string; addr: string; comGroup: string }> = [];
  const plcComByGroup = new Map<string, string[]>();
  const contactGroupMap = new Map<string, ContactPinPair>();
  const loadGroupMap = new Map<string, LoadPinPair>();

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
      case 'PLC_IN': {
        const addr = normalizedPlcInAddr.get(node.id);
        if (addr !== undefined) {
          plcInEntries.push({ id: node.id, addr });
        }
        break;
      }
      case 'PLC_COM': {
        const group = node.comGroup ?? DEFAULT_COM_GROUP;
        const list = plcComByGroup.get(group) ?? [];
        list.push(node.id);
        plcComByGroup.set(group, list);
        break;
      }
      case 'PLC_OUT': {
        const addr = normalizedPlcOutAddr.get(node.id);
        if (addr !== undefined) {
          plcOutRaw.push({
            id: node.id,
            addr,
            comGroup: node.comGroup ?? DEFAULT_COM_GROUP,
          });
        }
        break;
      }
      case 'CONTACT_PIN': {
        if (node.componentId !== undefined && node.contactType !== undefined) {
          const contactIndex = node.contactIndex ?? 0;
          const groupKey = `${node.componentId}::${node.contactType}::${contactIndex}`;
          const pair = contactGroupMap.get(groupKey) ?? {
            componentId: node.componentId,
            contactType: node.contactType,
          };
          if (node.pin === 'A') {
            pair.pinA = node.id;
          } else if (node.pin === 'B') {
            pair.pinB = node.id;
          }
          contactGroupMap.set(groupKey, pair);
        }
        break;
      }
      case 'LOAD_PIN': {
        if (node.componentId !== undefined) {
          const pair = loadGroupMap.get(node.componentId) ?? {};
          if (node.pin === 'A') {
            pair.pinA = node.id;
          } else if (node.pin === 'B') {
            pair.pinB = node.id;
          }
          loadGroupMap.set(node.componentId, pair);
        }
        break;
      }
    }
  }

  for (const rawOut of plcOutRaw) {
    const comIds = (plcComByGroup.get(rawOut.comGroup) ?? []).filter(
      (cid) => cid !== rawOut.id,
    );
    plcOutEntries.push({ id: rawOut.id, addr: rawOut.addr, comIds });
  }

  for (const edge of netlist.edges) {
    if (
      edge.from !== edge.to &&
      graph.hasNode(edge.from) &&
      graph.hasNode(edge.to)
    ) {
      graph.mergeEdge(edge.from, edge.to);
      staticEdgeKeys.add(canonicalEdgeKey(edge.from, edge.to));
    }
  }

  const activeContactPairs: Array<{
    componentId: string;
    contactType: 'NO' | 'NC';
    pinA: string;
    pinB: string;
    edgeKey: string;
  }> = [];
  for (const pair of contactGroupMap.values()) {
    if (pair.pinA !== undefined && pair.pinB !== undefined && pair.pinA !== pair.pinB) {
      activeContactPairs.push({
        componentId: pair.componentId,
        contactType: pair.contactType,
        pinA: pair.pinA,
        pinB: pair.pinB,
        edgeKey: canonicalEdgeKey(pair.pinA, pair.pinB),
      });
    }
  }

  const loadEntries: Array<{ componentId: string; pinA?: string; pinB?: string }> = [];
  for (const [componentId, pair] of loadGroupMap.entries()) {
    loadEntries.push({ componentId, pinA: pair.pinA, pinB: pair.pinB });
  }

  // 記錄目前掛載於 graph 上的動態邊與上一次求解快取
  let mountedDynamicEdges: Array<[string, string]> = [];
  let lastStateKey: string | null = null;
  let lastResult: WiringSolveResult | null = null;

  const normalizedYCache = new Map<string, string | null>();
  const getNormalizedY = (raw: string): string | null => {
    let cached = normalizedYCache.get(raw);
    if (cached === undefined) {
      cached = normalizeOctalAddress(raw, 'Y');
      normalizedYCache.set(raw, cached);
    }
    return cached;
  };

  return {
    solve(
      physicalInputs: Record<string, boolean>,
      plcOutputs: Record<string, boolean>,
    ): WiringSolveResult {
      const diagnostics: WiringDiagnostic[] =
        staticDiagnostics.length > 0 ? [...staticDiagnostics] : [];
      const normalizedPlcOutputs: Record<string, boolean> = {};

      for (const [rawAddr, state] of Object.entries(plcOutputs)) {
        const normalized = getNormalizedY(rawAddr);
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

      // 計算動態開關狀態指紋（完全相同則直接返回快取結果）
      let stateKey = '';
      for (let i = 0; i < activeContactPairs.length; i += 1) {
        const pair = activeContactPairs[i]!;
        const isActuated = physicalInputs[pair.componentId] === true;
        const isClosed = pair.contactType === 'NO' ? isActuated : !isActuated;
        stateKey += isClosed ? '1' : '0';
      }
      stateKey += '|';
      for (let i = 0; i < plcOutEntries.length; i += 1) {
        const outEntry = plcOutEntries[i]!;
        stateKey += normalizedPlcOutputs[outEntry.addr] === true ? '1' : '0';
      }

      if (stateKey === lastStateKey && lastResult !== null) {
        return cloneSolveResult(lastResult);
      }

      // 卸載舊動態邊（不觸碰靜態導線）
      for (const [a, b] of mountedDynamicEdges) {
        if (graph.hasEdge(a, b)) {
          graph.dropEdge(a, b);
        }
      }
      mountedDynamicEdges = [];

      // 掛載本次閉合之外部開關動態邊
      for (let i = 0; i < activeContactPairs.length; i += 1) {
        const pair = activeContactPairs[i]!;
        const isActuated = physicalInputs[pair.componentId] === true;
        const isClosed = pair.contactType === 'NO' ? isActuated : !isActuated;
        if (isClosed && !staticEdgeKeys.has(pair.edgeKey) && !graph.hasEdge(pair.pinA, pair.pinB)) {
          graph.addEdge(pair.pinA, pair.pinB);
          mountedDynamicEdges.push([pair.pinA, pair.pinB]);
        }
      }

      // 掛載本次導通之 PLC 輸出繼電器動態邊
      for (let i = 0; i < plcOutEntries.length; i += 1) {
        const outEntry = plcOutEntries[i]!;
        if (normalizedPlcOutputs[outEntry.addr] !== true) {
          continue;
        }
        for (const comId of outEntry.comIds) {
          const key = canonicalEdgeKey(outEntry.id, comId);
          if (!staticEdgeKeys.has(key) && !graph.hasEdge(outEntry.id, comId)) {
            graph.addEdge(outEntry.id, comId);
            mountedDynamicEdges.push([outEntry.id, comId]);
          }
        }
      }

      // 3. 短路偵測（最高優先權）
      const posBfs = bfsFromSources(graph, powerPosIds);
      for (const gndId of powerGndIds) {
        if (posBfs.visited.has(gndId)) {
          const shortRes: WiringSolveResult = {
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
          lastStateKey = stateKey;
          lastResult = shortRes;
          return cloneSolveResult(shortRes);
        }
      }

      const gndBfs = bfsFromSources(graph, powerGndIds);

      // 4. 輸入迴路判定（Sink / Source）
      const plcInputs: Record<string, boolean> = {};
      for (const inEntry of plcInEntries) {
        plcInputs[inEntry.addr] = false;
      }

      if (plcSsIds.length > 0 || plcInEntries.length > 0) {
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
          for (const inEntry of plcInEntries) {
            if (gndBfs.visited.has(inEntry.id)) {
              plcInputs[inEntry.addr] = true;
            } else if (posBfs.visited.has(inEntry.id)) {
              plcInputs[inEntry.addr] = false;
              diagnostics.push({
                code: 'POLARITY_MISMATCH',
                message: `極性不符：S/S 為漏型（接 24V+），但輸入點 ${inEntry.addr} 連通至 24V+ 而非 0V`,
                involvedNodeIds: [inEntry.id, ...ssConnectedPos],
              });
            }
          }
        } else {
          for (const inEntry of plcInEntries) {
            if (posBfs.visited.has(inEntry.id)) {
              plcInputs[inEntry.addr] = true;
            } else if (gndBfs.visited.has(inEntry.id)) {
              plcInputs[inEntry.addr] = false;
              diagnostics.push({
                code: 'POLARITY_MISMATCH',
                message: `極性不符：S/S 為源型（接 0V），但輸入點 ${inEntry.addr} 連通至 0V 而非 24V+`,
                involvedNodeIds: [inEntry.id, ...ssConnectedGnd],
              });
            }
          }
        }
      }

      // 5. 輸出負載判定
      const plantLoads: Record<string, boolean> = {};
      for (const load of loadEntries) {
        if (load.pinA === undefined || load.pinB === undefined) {
          plantLoads[load.componentId] = false;
          continue;
        }
        const energizedAB =
          posBfs.visited.has(load.pinA) && gndBfs.visited.has(load.pinB);
        const energizedBA =
          posBfs.visited.has(load.pinB) && gndBfs.visited.has(load.pinA);
        plantLoads[load.componentId] = energizedAB || energizedBA;
      }

      const solved: WiringSolveResult = {
        ok: diagnostics.length === 0,
        shortCircuit: false,
        diagnostics,
        plcInputs,
        plantLoads,
      };
      lastStateKey = stateKey;
      lastResult = solved;
      return cloneSolveResult(solved);
    },
  };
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
  return createWiringSolver(netlist).solve(physicalInputs, plcOutputs);
}
