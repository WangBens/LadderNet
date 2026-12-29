import Graph from 'graphology';
import { normalizeOctalAddress } from './address.js';
import type {
  Netlist,
  PhotoSensorMode,
  ServoWiringStatus,
  WiringDiagnostic,
  WiringNode,
  WiringSolveResult,
} from './types.js';

const DEFAULT_COM_GROUP = 'COM0';

interface ContactPinPair {
  componentId: string;
  contactType: 'NO' | 'NC';
  contactIndex: number;
  pinA?: string;
  pinB?: string;
}

interface LoadPinPair {
  pinA?: string;
  pinB?: string;
}

interface PhotoSensorPins {
  componentId: string;
  vPos?: string;
  vNeg?: string;
  pinL?: string;
  pinOut?: string;
}

interface BfsResult {
  visited: Set<string>;
  parent: Map<string, string | null>;
}

function bfsFromSources(graph: Graph, sourceIds: ReadonlyArray<string>): BfsResult {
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
  const servoCopy =
    res.servoChannel !== undefined
      ? {
          ...res.servoChannel,
          sensorModes: { ...res.servoChannel.sensorModes },
        }
      : undefined;
  if (res.diagnostics.length === 0) {
    return {
      ok: res.ok,
      shortCircuit: res.shortCircuit,
      diagnostics: [],
      plcInputs: { ...res.plcInputs },
      plantLoads: { ...res.plantLoads },
      ...(servoCopy !== undefined ? { servoChannel: servoCopy } : {}),
    };
  }
  return {
    ok: res.ok,
    shortCircuit: res.shortCircuit,
    diagnostics: res.diagnostics.map((d) => ({
      ...d,
      ...(d.involvedNodeIds !== undefined
        ? { involvedNodeIds: [...d.involvedNodeIds] }
        : {}),
      ...(d.involvedEdgeIds !== undefined
        ? { involvedEdgeIds: [...d.involvedEdgeIds] }
        : {}),
    })),
    plcInputs: { ...res.plcInputs },
    plantLoads: { ...res.plantLoads },
    ...(servoCopy !== undefined ? { servoChannel: servoCopy } : {}),
  };
}

function describeNode(node: WiringNode | undefined, fallbackId: string): string {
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
  }
}

export interface WireColorAnalysisOptions {
  /** 設為 true 時，位於 AC/DC 電源域內但未標記 wireColor 的導線也視為違規（供第 1 關審核用） */
  requireExplicitColor?: boolean;
}

/**
 * Phase 2.9 交直流線色分析（涵蓋串聯中段靜態浮空導線，例如 Y4 → MC1-a）：
 * 建立「全開關接點（各乾接點獨立絕緣）＋ 全 COM↔Y 繼電器 ＋ 全負載閉合」之拓樸域圖，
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
  const servoOpcIds: string[] = [];
  const servoSgIds: string[] = [];
  const servoPpIds: string[] = [];
  const servoNpIds: string[] = [];
  const servoSonIds: string[] = [];
  const servoRdyIds: string[] = [];
  const sensorGroupMap = new Map<string, PhotoSensorPins>();
  const mpgVposIds: string[] = [];
  const mpgVnegIds: string[] = [];
  const mpgAIds: string[] = [];
  const mpgBIds: string[] = [];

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
      if (comId !== undefined) {
        pair.pinA = comId;
      }
    }
    if (pair.pinA !== undefined && pair.pinB !== undefined && pair.pinA !== pair.pinB) {
      domainGraph.mergeEdge(pair.pinA, pair.pinB);
    }
  }

  for (const out of plcOutRaw) {
    for (const comId of plcComByGroup.get(out.comGroup) ?? []) {
      if (comId !== out.id) {
        domainGraph.mergeEdge(out.id, comId);
      }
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
    if (!requireExplicit && edge.wireColor === undefined) {
      continue;
    }
    const inDc = dcDomain.has(edge.from) || dcDomain.has(edge.to);
    const inAc = acDomain.has(edge.from) || acDomain.has(edge.to);
    if (!inDc && !inAc) continue;
    if (inDc && inAc) continue; // 交直流混接已由 AC_DC_MIXED 主診斷處理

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

/**
 * 建立預編譯的 Graphology 動態接線求解器（支援 DC 24V 與 AC 220V 雙電源域獨立求解）。
 * 嚴格阻抗邊界：
 * - `PLC_SS`、`PLC_IN`、`PLC_AC_L`、`PLC_AC_N`、`PLC_AC_G`、`LOAD_PIN` 內部皆不建立無阻抗邊。
 * - `SR` 與各外部器具之不同 `(componentId, contactType, contactIndex)` 乾接點完全電氣隔離。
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

  // 預建靜態無向圖（嚴格不含 LOAD_PIN、PLC_SS、PLC_IN、PLC_AC_L/N/G 內部無阻抗邊）
  const graph = new Graph({ type: 'undirected', allowSelfLoops: false, multi: false });
  const staticEdgeKeys = new Set<string>();

  const powerPosIds: string[] = [];
  const powerGndIds: string[] = [];
  const powerAcLIds: string[] = [];
  const powerAcNIds: string[] = [];
  const psuAcLIds: string[] = [];
  const psuAcNIds: string[] = [];
  const psuDcPosIds: string[] = [];
  const psuDcGndIds: string[] = [];
  const srDcPosIds: string[] = [];
  const srDcGndIds: string[] = [];
  const hmiDcPosIds: string[] = [];
  const hmiDcGndIds: string[] = [];
  const plcAcLIds: string[] = [];
  const plcAcNIds: string[] = [];
  const plcSsIds: string[] = [];
  const plcInEntries: Array<{ id: string; addr: string }> = [];
  const plcOutEntries: Array<{ id: string; addr: string; comIds: string[] }> = [];
  const plcOutRaw: Array<{ id: string; addr: string; comGroup: string }> = [];
  const plcComByGroup = new Map<string, string[]>();
  const comPinByGroup = new Map<string, string>();
  const contactGroupMap = new Map<string, ContactPinPair>();
  const loadGroupMap = new Map<string, LoadPinPair>();
  const servoOpcIds: string[] = [];
  const servoSgIds: string[] = [];
  const servoPpIds: string[] = [];
  const servoNpIds: string[] = [];
  const servoSonIds: string[] = [];
  const servoRdyIds: string[] = [];
  const sensorGroupMap = new Map<string, PhotoSensorPins>();
  const mpgVposIds: string[] = [];
  const mpgVnegIds: string[] = [];
  const mpgAIds: string[] = [];
  const mpgBIds: string[] = [];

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
      case 'POWER_AC_L':
        powerAcLIds.push(node.id);
        break;
      case 'POWER_AC_N':
        powerAcNIds.push(node.id);
        break;
      case 'PSU_AC_L':
        psuAcLIds.push(node.id);
        break;
      case 'PSU_AC_N':
        psuAcNIds.push(node.id);
        break;
      case 'PSU_DC_POS':
        psuDcPosIds.push(node.id);
        break;
      case 'PSU_DC_GND':
        psuDcGndIds.push(node.id);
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
      case 'PLC_AC_L':
        plcAcLIds.push(node.id);
        break;
      case 'PLC_AC_N':
        plcAcNIds.push(node.id);
        break;
      case 'PLC_AC_G':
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
        if (node.componentId !== undefined) {
          const contactIndex = node.contactIndex ?? 0;
          if (node.pin === 'COM') {
            comPinByGroup.set(`${node.componentId}::${contactIndex}`, node.id);
          } else if (node.contactType !== undefined) {
            const groupKey = `${node.componentId}::${node.contactType}::${contactIndex}`;
            const pair = contactGroupMap.get(groupKey) ?? {
              componentId: node.componentId,
              contactType: node.contactType,
              contactIndex,
            };
            if (node.pin === 'A') {
              pair.pinA = node.id;
            } else if (node.pin === 'B') {
              pair.pinB = node.id;
            }
            contactGroupMap.set(groupKey, pair);
          }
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
      case 'SERVO_OPC':
        servoOpcIds.push(node.id);
        break;
      case 'SERVO_SG':
        servoSgIds.push(node.id);
        break;
      case 'SERVO_PP':
        servoPpIds.push(node.id);
        break;
      case 'SERVO_NP':
        servoNpIds.push(node.id);
        break;
      case 'SERVO_SON':
        servoSonIds.push(node.id);
        break;
      case 'SERVO_RDY':
        servoRdyIds.push(node.id);
        break;
      case 'SENSOR_VPOS':
      case 'SENSOR_VNEG':
      case 'SENSOR_L':
      case 'SENSOR_OUT': {
        if (node.componentId !== undefined) {
          const entry = sensorGroupMap.get(node.componentId) ?? {
            componentId: node.componentId,
          };
          if (node.type === 'SENSOR_VPOS') entry.vPos = node.id;
          else if (node.type === 'SENSOR_VNEG') entry.vNeg = node.id;
          else if (node.type === 'SENSOR_L') entry.pinL = node.id;
          else entry.pinOut = node.id;
          sensorGroupMap.set(node.componentId, entry);
        }
        break;
      }
      case 'MPG_VPOS':
        mpgVposIds.push(node.id);
        break;
      case 'MPG_VNEG':
        mpgVnegIds.push(node.id);
        break;
      case 'MPG_A':
        mpgAIds.push(node.id);
        break;
      case 'MPG_B':
        mpgBIds.push(node.id);
        break;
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

  // 解析 3 腳 SPDT（如 COS）之共用腳 COM 配對
  const activeContactPairs: Array<{
    componentId: string;
    contactType: 'NO' | 'NC';
    pinA: string;
    pinB: string;
    edgeKey: string;
  }> = [];
  for (const pair of contactGroupMap.values()) {
    const resolvedPinA =
      pair.pinA ?? comPinByGroup.get(`${pair.componentId}::${pair.contactIndex}`);
    if (resolvedPinA !== undefined && pair.pinB !== undefined && resolvedPinA !== pair.pinB) {
      activeContactPairs.push({
        componentId: pair.componentId,
        contactType: pair.contactType,
        pinA: resolvedPinA,
        pinB: pair.pinB,
        edgeKey: canonicalEdgeKey(resolvedPinA, pair.pinB),
      });
    }
  }

  const loadEntries: Array<{ componentId: string; pinA?: string; pinB?: string }> = [];
  for (const [componentId, pair] of loadGroupMap.entries()) {
    loadEntries.push({ componentId, pinA: pair.pinA, pinB: pair.pinB });
  }

  const sensorEntries = Array.from(sensorGroupMap.values()).sort((a, b) =>
    a.componentId.localeCompare(b.componentId),
  );
  const hasServoOrMotionHardware =
    servoOpcIds.length > 0 ||
    servoSgIds.length > 0 ||
    servoPpIds.length > 0 ||
    servoNpIds.length > 0 ||
    servoSonIds.length > 0 ||
    servoRdyIds.length > 0 ||
    sensorEntries.length > 0 ||
    mpgAIds.length > 0 ||
    mpgBIds.length > 0;

  // 靜態拓樸反查（僅純導線圖，不受動態脈波 OFF/ON 影響）：PP/NP 軸別、RDY 輸入點、MPG A/B 與 X5 衝突
  const staticWireGraph = graph.copy();
  const staticServoPpReach = bfsFromSources(staticWireGraph, servoPpIds).visited;
  const staticServoNpReach = bfsFromSources(staticWireGraph, servoNpIds).visited;
  const staticServoRdyReach = bfsFromSources(staticWireGraph, servoRdyIds).visited;
  const staticMpgAReach = bfsFromSources(staticWireGraph, mpgAIds).visited;
  const staticMpgBReach = bfsFromSources(staticWireGraph, mpgBIds).visited;

  let staticRdyInputAddress: string | null = null;
  let staticX5NodeId: string | null = null;
  let staticMpgAWiredX3 = false;
  let staticMpgBWiredX4 = false;
  for (const inEntry of plcInEntries) {
    if (staticServoRdyReach.has(inEntry.id)) {
      staticRdyInputAddress = inEntry.addr;
    }
    if (inEntry.addr === 'X3' && staticMpgAReach.has(inEntry.id)) {
      staticMpgAWiredX3 = true;
    }
    if (inEntry.addr === 'X4' && staticMpgBReach.has(inEntry.id)) {
      staticMpgBWiredX4 = true;
    }
    if (inEntry.addr === 'X5') {
      staticX5NodeId = inEntry.id;
    }
  }
  const staticMpgX5Occupied =
    (mpgAIds.length > 0 || mpgBIds.length > 0) &&
    staticX5NodeId !== null &&
    staticWireGraph.degree(staticX5NodeId) > 0;

  const requiresPlcAcPower =
    plcAcLIds.length > 0 &&
    plcAcNIds.length > 0 &&
    powerAcLIds.length > 0 &&
    powerAcNIds.length > 0;
  const hasExternalPsu =
    psuAcLIds.length > 0 &&
    psuAcNIds.length > 0 &&
    psuDcPosIds.length > 0 &&
    psuDcGndIds.length > 0;
  const hasSrDcPowerPins = srDcPosIds.length > 0 && srDcGndIds.length > 0;
  const hasHmiDcPowerPins = hmiDcPosIds.length > 0 && hmiDcGndIds.length > 0;

  const nonSrContactPairs = activeContactPairs.filter((p) => p.componentId !== 'SR');
  const srContactPairs = activeContactPairs.filter((p) => p.componentId === 'SR');

  let mountedDynamicEdges: Array<[string, string]> = [];
  const resultCache = new Map<string, WiringSolveResult>();
  const MAX_CACHE_SIZE = 512;

  const cacheAndReturn = (key: string, res: WiringSolveResult): WiringSolveResult => {
    if (resultCache.size >= MAX_CACHE_SIZE) {
      resultCache.clear();
    }
    resultCache.set(key, res);
    return cloneSolveResult(res);
  };

  const normalizedYCache = new Map<string, string | null>();
  const canonicalOutAddrs = new Set<string>(plcOutEntries.map((e) => e.addr));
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
      let diagnostics: WiringDiagnostic[] =
        staticDiagnostics.length > 0 ? [...staticDiagnostics] : [];
      let effectivePlcOutputs: Record<string, boolean> = plcOutputs;
      let copiedOutputs = false;

      for (const rawAddr in plcOutputs) {
        if (canonicalOutAddrs.has(rawAddr)) continue;
        const normalized = getNormalizedY(rawAddr);
        if (normalized === null) {
          diagnostics.push({
            code: 'INVALID_ADDRESS',
            message: `plcOutputs 包含無效的八進位輸出位址：${rawAddr}（合法範圍 Y0~Y37，禁止 8/9）`,
          });
        } else if (normalized !== rawAddr) {
          if (!copiedOutputs) {
            effectivePlcOutputs = { ...plcOutputs };
            copiedOutputs = true;
          }
          effectivePlcOutputs[normalized] = Boolean(plcOutputs[rawAddr]);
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

      // 動態狀態指紋快取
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
        stateKey += effectivePlcOutputs[outEntry.addr] === true ? '1' : '0';
      }
      if (hasServoOrMotionHardware) {
        stateKey += '|M:';
        stateKey += physicalInputs['RDY'] === true ? '1' : '0';
        for (let i = 0; i < sensorEntries.length; i += 1) {
          stateKey += physicalInputs[sensorEntries[i]!.componentId] === true ? '1' : '0';
        }
      }

      const cachedResult = resultCache.get(stateKey);
      if (cachedResult !== undefined) {
        return cloneSolveResult(cachedResult);
      }

      // 卸載舊動態邊
      for (const [a, b] of mountedDynamicEdges) {
        if (graph.hasEdge(a, b)) {
          graph.dropEdge(a, b);
        }
      }
      mountedDynamicEdges = [];

      // Pass 1：先掛載非 SR 外部開關與 PLC 輸出繼電器，判斷 PSU 與安全電驛 SR 24VDC 受電與極性
      for (let i = 0; i < nonSrContactPairs.length; i += 1) {
        const pair = nonSrContactPairs[i]!;
        const isActuated = physicalInputs[pair.componentId] === true;
        const isClosed = pair.contactType === 'NO' ? isActuated : !isActuated;
        if (isClosed && !staticEdgeKeys.has(pair.edgeKey) && !graph.hasEdge(pair.pinA, pair.pinB)) {
          graph.addEdge(pair.pinA, pair.pinB);
          mountedDynamicEdges.push([pair.pinA, pair.pinB]);
        }
      }

      for (let i = 0; i < plcOutEntries.length; i += 1) {
        const outEntry = plcOutEntries[i]!;
        if (effectivePlcOutputs[outEntry.addr] !== true) {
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

      let srDcPowered = true;
      let srPolarityReversed = false;
      if (hasSrDcPowerPins) {
        const preAcLBfs = bfsFromSources(graph, powerAcLIds);
        const preAcNBfs = bfsFromSources(graph, powerAcNIds);
        const psuAcPoweredPre =
          !hasExternalPsu ||
          (psuAcLIds.some((id) => preAcLBfs.visited.has(id)) &&
            psuAcNIds.some((id) => preAcNBfs.visited.has(id))) ||
          (psuAcLIds.some((id) => preAcNBfs.visited.has(id)) &&
            psuAcNIds.some((id) => preAcLBfs.visited.has(id)));

        const preIntPosBfs = bfsFromSources(graph, powerPosIds);
        const preIntGndBfs = bfsFromSources(graph, powerGndIds);
        const prePsuPosBfs = bfsFromSources(graph, psuDcPosIds);
        const prePsuGndBfs = bfsFromSources(graph, psuDcGndIds);

        const srOnPsuCorrect =
          psuAcPoweredPre &&
          psuDcPosIds.length > 0 &&
          psuDcGndIds.length > 0 &&
          srDcPosIds.some((id) => prePsuPosBfs.visited.has(id)) &&
          srDcGndIds.some((id) => prePsuGndBfs.visited.has(id));
        const srOnPsuReversed =
          psuAcPoweredPre &&
          psuDcPosIds.length > 0 &&
          psuDcGndIds.length > 0 &&
          srDcPosIds.some((id) => prePsuGndBfs.visited.has(id)) &&
          srDcGndIds.some((id) => prePsuPosBfs.visited.has(id));
        const srOnIntCorrect =
          powerPosIds.length > 0 &&
          powerGndIds.length > 0 &&
          srDcPosIds.some((id) => preIntPosBfs.visited.has(id)) &&
          srDcGndIds.some((id) => preIntGndBfs.visited.has(id));
        const srOnIntReversed =
          powerPosIds.length > 0 &&
          powerGndIds.length > 0 &&
          srDcPosIds.some((id) => preIntGndBfs.visited.has(id)) &&
          srDcGndIds.some((id) => preIntPosBfs.visited.has(id));

        srDcPowered = srOnPsuCorrect || srOnIntCorrect;
        srPolarityReversed = !srDcPowered && (srOnPsuReversed || srOnIntReversed);
      }

      // Pass 2：掛載 SR 乾接點、槽型光電 NPN 輸出與伺服 RDY 開集極輸出
      const effectiveSrActuated = srDcPowered && physicalInputs['SR'] === true;
      for (let i = 0; i < srContactPairs.length; i += 1) {
        const pair = srContactPairs[i]!;
        const isClosed =
          pair.contactType === 'NO' ? effectiveSrActuated : !effectiveSrActuated;
        if (isClosed && !staticEdgeKeys.has(pair.edgeKey) && !graph.hasEdge(pair.pinA, pair.pinB)) {
          graph.addEdge(pair.pinA, pair.pinB);
          mountedDynamicEdges.push([pair.pinA, pair.pinB]);
        }
      }

      // Pass 2B：若含四端子槽型光電感測器或伺服 RDY，於 Pass 1 電源判定後動態掛載 NPN 汲極輸出邊
      const sensorModes: Record<string, PhotoSensorMode> = {};
      if (hasServoOrMotionHardware) {
        const preAcLBfs2 = bfsFromSources(graph, powerAcLIds);
        const preAcNBfs2 = bfsFromSources(graph, powerAcNIds);
        const psuOkPre2 =
          !hasExternalPsu ||
          (psuAcLIds.some((id) => preAcLBfs2.visited.has(id)) &&
            psuAcNIds.some((id) => preAcNBfs2.visited.has(id))) ||
          (psuAcLIds.some((id) => preAcNBfs2.visited.has(id)) &&
            psuAcNIds.some((id) => preAcLBfs2.visited.has(id)));

        const prePsuPos2 = bfsFromSources(graph, psuDcPosIds).visited;
        const prePsuGnd2 = bfsFromSources(graph, psuDcGndIds).visited;
        const preIntPos2 = bfsFromSources(graph, powerPosIds).visited;
        const preIntGnd2 = bfsFromSources(graph, powerGndIds).visited;

        const preDcDomains: Array<{ pos: Set<string>; gnd: Set<string> }> = [];
        if (psuOkPre2 && psuDcPosIds.length > 0 && psuDcGndIds.length > 0) {
          preDcDomains.push({ pos: prePsuPos2, gnd: prePsuGnd2 });
        }
        if (powerPosIds.length > 0 && powerGndIds.length > 0) {
          preDcDomains.push({ pos: preIntPos2, gnd: preIntGnd2 });
        }

        // 四端子槽型光電感測器：L 接同域 24V+ 為 Light-ON（NC 安全失效），懸空為 Dark-ON（NO）
        for (const sensor of sensorEntries) {
          if (sensor.vPos === undefined || sensor.vNeg === undefined || sensor.pinOut === undefined) {
            sensorModes[sensor.componentId] = 'UNPOWERED';
            continue;
          }
          const matchedDomain = preDcDomains.find(
            (d) => d.pos.has(sensor.vPos!) && d.gnd.has(sensor.vNeg!),
          );
          if (matchedDomain === undefined) {
            sensorModes[sensor.componentId] = 'UNPOWERED';
            continue;
          }
          const isLightOnNc =
            sensor.pinL !== undefined && matchedDomain.pos.has(sensor.pinL);
          sensorModes[sensor.componentId] = isLightOnNc ? 'LIGHT_ON_NC' : 'DARK_ON_NO';
          const isBlocked = physicalInputs[sensor.componentId] === true;
          const conducts = isLightOnNc ? !isBlocked : isBlocked;
          if (conducts) {
            const key = canonicalEdgeKey(sensor.pinOut, sensor.vNeg);
            if (!staticEdgeKeys.has(key) && !graph.hasEdge(sensor.pinOut, sensor.vNeg)) {
              graph.addEdge(sensor.pinOut, sensor.vNeg);
              mountedDynamicEdges.push([sensor.pinOut, sensor.vNeg]);
            }
          }
        }

        // 伺服驅動器 RDY（CN1-45）開集極輸出：SG 接妥 0V 且 physicalInputs['RDY'] === true 時導通至 SG
        if (servoRdyIds.length > 0 && servoSgIds.length > 0 && physicalInputs['RDY'] === true) {
          const sgOnGnd = preDcDomains.some((d) => servoSgIds.some((id) => d.gnd.has(id)));
          if (sgOnGnd) {
            const rdyId = servoRdyIds[0]!;
            const sgId = servoSgIds[0]!;
            const key = canonicalEdgeKey(rdyId, sgId);
            if (!staticEdgeKeys.has(key) && !graph.hasEdge(rdyId, sgId)) {
              graph.addEdge(rdyId, sgId);
              mountedDynamicEdges.push([rdyId, sgId]);
            }
          }
        }
      }

      const failShort = (diag: WiringDiagnostic): WiringSolveResult => {
        const shortRes: WiringSolveResult = {
          ok: false,
          shortCircuit: true,
          diagnostics: [diag],
          plcInputs: {},
          plantLoads: {},
        };
        return cacheAndReturn(stateKey, shortRes);
      };

      // 3A. DC 24V 短路偵測（PLC 內部 DC 域與外掛 PSU DC 域分別檢查）
      const intPosBfs = bfsFromSources(graph, powerPosIds);
      for (const gndId of powerGndIds) {
        if (intPosBfs.visited.has(gndId)) {
          return failShort({
            code: 'SHORT_CIRCUIT',
            message: '直流電源短路警報：PLC 內部 DC 24V+ 未經負載直接連通至 0V，已鎖定中止模擬',
            involvedNodeIds: reconstructPath(intPosBfs.parent, gndId),
          });
        }
      }
      const intGndBfs = bfsFromSources(graph, powerGndIds);

      const psuPosBfs = bfsFromSources(graph, psuDcPosIds);
      for (const psuGndId of psuDcGndIds) {
        if (psuPosBfs.visited.has(psuGndId)) {
          return failShort({
            code: 'SHORT_CIRCUIT',
            message: '直流電源短路警報：外掛電源供應器 PSU DC 24V+ 未經負載直接連通至 0V，已鎖定中止模擬',
            involvedNodeIds: reconstructPath(psuPosBfs.parent, psuGndId),
          });
        }
      }
      const psuGndBfs = bfsFromSources(graph, psuDcGndIds);

      // 3A-2. 雙直流電源並聯衝突偵測（禁止 PLC 內部 DC 24V/0V 與外掛 PSU DC 24V/0V 並聯混接）
      for (const intDcId of [...powerPosIds, ...powerGndIds]) {
        if (psuPosBfs.visited.has(intDcId)) {
          return failShort({
            code: 'DC_SOURCE_CONFLICT',
            message:
              '直流電源衝突警報：外掛電源供應器（PSU）DC 24V+ 不可與 PLC 內部 24V/0V 並聯相接，已鎖定中止模擬',
            involvedNodeIds: reconstructPath(psuPosBfs.parent, intDcId),
          });
        }
        if (psuGndBfs.visited.has(intDcId)) {
          return failShort({
            code: 'DC_SOURCE_CONFLICT',
            message:
              '直流電源衝突警報：外掛電源供應器（PSU）DC 0V 不可與 PLC 內部 24V/0V 並聯相接，已鎖定中止模擬',
            involvedNodeIds: reconstructPath(psuGndBfs.parent, intDcId),
          });
        }
      }

      // 3B. AC 220V 短路偵測
      const acLBfs = bfsFromSources(graph, powerAcLIds);
      for (const acNId of powerAcNIds) {
        if (acLBfs.visited.has(acNId)) {
          return failShort({
            code: 'AC_SHORT_CIRCUIT',
            message: '交流電源短路警報：AC 220V 相線 L 未經負載直接短接至中性線 N，已鎖定中止模擬',
            involvedNodeIds: reconstructPath(acLBfs.parent, acNId),
          });
        }
      }
      const acNBfs = bfsFromSources(graph, powerAcNIds);

      const allDcBfsList: Array<{ label: string; bfs: BfsResult }> = [
        { label: 'PLC 內部 DC 24V+', bfs: intPosBfs },
        { label: 'PLC 內部 DC 0V', bfs: intGndBfs },
        { label: 'PSU DC 24V+', bfs: psuPosBfs },
        { label: 'PSU DC 0V', bfs: psuGndBfs },
      ];

      // 3C. 交直流混接偵測（AC ↔ 任一 DC 域直接連通、DC 誤接 PLC/PSU AC 端子、AC 誤接 DC 端子）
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
            return failShort({
              code: 'AC_DC_MIXED',
              message: `交直流混接危險警報：${dc.label} 與 AC 220V 迴路直接相連，已鎖定中止模擬`,
              involvedNodeIds: reconstructPath(dc.bfs.parent, acId),
            });
          }
        }
      }

      const dcOnlyTerminals = [
        ...plcSsIds,
        ...plcInEntries.map((e) => e.id),
        ...srDcPosIds,
        ...srDcGndIds,
        ...hmiDcPosIds,
        ...hmiDcGndIds,
        ...powerPosIds,
        ...powerGndIds,
        ...psuDcPosIds,
        ...psuDcGndIds,
        ...servoOpcIds,
        ...servoSgIds,
        ...servoPpIds,
        ...servoNpIds,
        ...servoSonIds,
        ...servoRdyIds,
        ...sensorEntries.flatMap((s) =>
          [s.vPos, s.vNeg, s.pinL, s.pinOut].filter((x): x is string => x !== undefined),
        ),
        ...mpgVposIds,
        ...mpgVnegIds,
        ...mpgAIds,
        ...mpgBIds,
      ];
      for (const dcTermId of dcOnlyTerminals) {
        if (acLBfs.visited.has(dcTermId)) {
          return failShort({
            code: 'AC_DC_MIXED',
            message: '交直流混接危險警報：AC 220V (L) 誤接至直流迴路端子（S/S、X、PSU DC、SR DC 或 HMI DC），已鎖定中止模擬',
            involvedNodeIds: reconstructPath(acLBfs.parent, dcTermId),
          });
        }
        if (acNBfs.visited.has(dcTermId)) {
          return failShort({
            code: 'AC_DC_MIXED',
            message: '交直流混接危險警報：AC 220V (N) 誤接至直流迴路端子（S/S、X、PSU DC、SR DC 或 HMI DC），已鎖定中止模擬',
            involvedNodeIds: reconstructPath(acNBfs.parent, dcTermId),
          });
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
          return failShort({
            code: 'AC_DC_MIXED',
            message: `交直流混接危險警報：負載 ${load.componentId} 兩端同時跨接交流與直流電源，已鎖定中止模擬`,
            involvedNodeIds: [load.pinA, load.pinB],
          });
        }
        if ((aIntDc && bPsuDc) || (aPsuDc && bIntDc)) {
          return failShort({
            code: 'DC_SOURCE_CONFLICT',
            message: `直流電源衝突警報：負載 ${load.componentId} 兩端跨接 PLC 內部 DC 與外掛 PSU DC，已鎖定中止模擬`,
            involvedNodeIds: [load.pinA, load.pinB],
          });
        }
      }

      // 初始化輸入與負載狀態表
      const plcInputs: Record<string, boolean> = {};
      for (const inEntry of plcInEntries) {
        plcInputs[inEntry.addr] = false;
      }
      const plantLoads: Record<string, boolean> = {};
      for (const load of loadEntries) {
        plantLoads[load.componentId] = false;
      }

      // 4A. PLC 交流受電檢核（僅於 Netlist 含 PLC_AC_L / PLC_AC_N 與 AC 電源座時啟用）
      if (requiresPlcAcPower) {
        const lHasAcL = plcAcLIds.some((id) => acLBfs.visited.has(id));
        const lHasAcN = plcAcLIds.some((id) => acNBfs.visited.has(id));
        const nHasAcL = plcAcNIds.some((id) => acLBfs.visited.has(id));
        const nHasAcN = plcAcNIds.some((id) => acNBfs.visited.has(id));
        const plcPowered = (lHasAcL && nHasAcN) || (lHasAcN && nHasAcL);

        if (!plcPowered) {
          diagnostics.push({
            code: 'MISSING_PLC_AC_POWER',
            message: 'PLC 尚未接入 AC 220V 電源（請將控制電源 L / N 以交流黃線接至 PLC 端子 L / N）',
            involvedNodeIds: [...plcAcLIds, ...plcAcNIds],
          });
          const unpowered: WiringSolveResult = {
            ok: false,
            shortCircuit: false,
            diagnostics,
            plcInputs,
            plantLoads,
          };
          return cacheAndReturn(stateKey, unpowered);
        }
      }

      // 4B. 外掛直流電源供應器 PSU 交流受電檢核（未接 AC L/N 則 PSU DC 24V+/0V 無輸出）
      const psuAcPowered =
        !hasExternalPsu ||
        (psuAcLIds.some((id) => acLBfs.visited.has(id)) &&
          psuAcNIds.some((id) => acNBfs.visited.has(id))) ||
        (psuAcLIds.some((id) => acNBfs.visited.has(id)) &&
          psuAcNIds.some((id) => acLBfs.visited.has(id)));

      if (hasExternalPsu && !psuAcPowered) {
        diagnostics.push({
          code: 'MISSING_PSU_AC_POWER',
          message:
            '外掛直流電源供應器（PSU）尚未接入 AC 220V 電源（L / N），因此無 DC 24V 輸出',
          involvedNodeIds: [...psuAcLIds, ...psuAcNIds],
        });
      }

      // 4C. 安全電驛 SR DC 24V 供電與正負極性檢核
      if (hasSrDcPowerPins && !srDcPowered) {
        diagnostics.push({
          code: 'MISSING_SR_DC_POWER',
          message: srPolarityReversed
            ? '安全電驛（SR）DC 24V 電源極性反接！24V+ 端須接 PSU 24V+、0V 端須接 PSU 0V'
            : hasExternalPsu && !psuAcPowered
              ? '安全電驛（SR）因外掛直流電源供應器（PSU）尚未受電而無 DC 24V 供電'
              : '安全電驛（SR）尚未接入 DC 24V 電源（請以直流藍線連接 PSU 24V+ → SR 24V+、PSU 0V → SR 0V）',
          involvedNodeIds: [...srDcPosIds, ...srDcGndIds],
        });
      }

      // 4D. 人機介面 HMI DC 24V 供電與正負極性檢核
      if (hasHmiDcPowerPins) {
        const hmiOnPsuCorrect =
          psuAcPowered &&
          psuDcPosIds.length > 0 &&
          psuDcGndIds.length > 0 &&
          hmiDcPosIds.some((id) => psuPosBfs.visited.has(id)) &&
          hmiDcGndIds.some((id) => psuGndBfs.visited.has(id));
        const hmiOnPsuReversed =
          psuAcPowered &&
          psuDcPosIds.length > 0 &&
          psuDcGndIds.length > 0 &&
          hmiDcPosIds.some((id) => psuGndBfs.visited.has(id)) &&
          hmiDcGndIds.some((id) => psuPosBfs.visited.has(id));
        const hmiOnIntCorrect =
          powerPosIds.length > 0 &&
          powerGndIds.length > 0 &&
          hmiDcPosIds.some((id) => intPosBfs.visited.has(id)) &&
          hmiDcGndIds.some((id) => intGndBfs.visited.has(id));
        const hmiOnIntReversed =
          powerPosIds.length > 0 &&
          powerGndIds.length > 0 &&
          hmiDcPosIds.some((id) => intGndBfs.visited.has(id)) &&
          hmiDcGndIds.some((id) => intPosBfs.visited.has(id));

        const hmiDcPowered = hmiOnPsuCorrect || hmiOnIntCorrect;
        const hmiPolarityReversed = !hmiDcPowered && (hmiOnPsuReversed || hmiOnIntReversed);

        if (!hmiDcPowered) {
          diagnostics.push({
            code: 'MISSING_HMI_DC_POWER',
            message: hmiPolarityReversed
              ? '人機介面（HMI）DC 24V 電源極性反接！24V+ 端須接 PSU 24V+、0V 端須接 PSU 0V'
              : hasExternalPsu && !psuAcPowered
                ? '人機介面（HMI）因外掛直流電源供應器（PSU）尚未受電而無 DC 24V 供電'
                : '人機介面（HMI）尚未接入 DC 24V 電源（請以直流藍線連接 PSU 24V+ → HMI 24V、PSU 0V → HMI 0V）',
            involvedNodeIds: [...hmiDcPosIds, ...hmiDcGndIds],
          });
        }
      }

      // 5. DC 24V 輸入迴路判定（支援外掛 PSU DC 域或 PLC 內部 DC 域，S/S 與 X 必須屬同一有效直流源）
      interface ActiveDcDomain {
        name: 'PSU' | 'PLC';
        pos: Set<string>;
        gnd: Set<string>;
      }
      const activeDcDomains: ActiveDcDomain[] = [];
      if (psuAcPowered && psuDcPosIds.length > 0 && psuDcGndIds.length > 0) {
        activeDcDomains.push({ name: 'PSU', pos: psuPosBfs.visited, gnd: psuGndBfs.visited });
      }
      if (powerPosIds.length > 0 && powerGndIds.length > 0) {
        activeDcDomains.push({ name: 'PLC', pos: intPosBfs.visited, gnd: intGndBfs.visited });
      }

      if (plcSsIds.length > 0 || plcInEntries.length > 0) {
        const ssHits: Array<{
          domain: ActiveDcDomain;
          pole: 'POS' | 'GND';
          nodeIds: string[];
        }> = [];
        for (const domain of activeDcDomains) {
          const onPos = plcSsIds.filter((id) => domain.pos.has(id));
          const onGnd = plcSsIds.filter((id) => domain.gnd.has(id));
          if (onPos.length > 0) ssHits.push({ domain, pole: 'POS', nodeIds: onPos });
          if (onGnd.length > 0) ssHits.push({ domain, pole: 'GND', nodeIds: onGnd });
        }

        if (ssHits.length > 1) {
          diagnostics.push({
            code: 'POLARITY_MISMATCH',
            message: 'PLC 輸入共用端 S/S 同時混接不同極性或不同直流電源，同單元不可混用',
            involvedNodeIds: ssHits.flatMap((h) => h.nodeIds),
          });
        } else if (ssHits.length === 0) {
          diagnostics.push({
            code: 'MISSING_SS_POWER',
            message: 'PLC 輸入共用端 S/S 未連接至有效的 DC 24V+ 或 0V，所有輸入點 X 無法導通',
            involvedNodeIds: plcSsIds.length > 0 ? [...plcSsIds] : undefined,
          });
        } else {
          const activeHit = ssHits[0]!;
          const targetRail = activeHit.pole === 'POS' ? activeHit.domain.gnd : activeHit.domain.pos;
          const sameRail = activeHit.pole === 'POS' ? activeHit.domain.pos : activeHit.domain.gnd;
          const otherDomains = activeDcDomains.filter((d) => d !== activeHit.domain);

          for (const inEntry of plcInEntries) {
            if (targetRail.has(inEntry.id)) {
              plcInputs[inEntry.addr] = true;
            } else if (sameRail.has(inEntry.id)) {
              plcInputs[inEntry.addr] = false;
              diagnostics.push({
                code: 'POLARITY_MISMATCH',
                message:
                  activeHit.pole === 'POS'
                    ? `極性不符：S/S 為漏型（接 24V+），但輸入點 ${inEntry.addr} 連通至 24V+ 而非 0V`
                    : `極性不符：S/S 為源型（接 0V），但輸入點 ${inEntry.addr} 連通至 0V 而非 24V+`,
                involvedNodeIds: [inEntry.id, ...activeHit.nodeIds],
              });
            } else if (
              otherDomains.some((od) => od.pos.has(inEntry.id) || od.gnd.has(inEntry.id))
            ) {
              plcInputs[inEntry.addr] = false;
              diagnostics.push({
                code: 'POLARITY_MISMATCH',
                message: `輸入點 ${inEntry.addr} 與 S/S 接至不同直流電源（無法形成完整直流迴路）`,
                involvedNodeIds: [inEntry.id, ...activeHit.nodeIds],
              });
            }
          }
        }
      }

      // 6. 雙電源域輸出負載判定（AC 220V L↔N 優先，並支援外掛 PSU DC 與既有 PLC 內部 DC 測試）
      for (const load of loadEntries) {
        if (load.pinA === undefined || load.pinB === undefined) {
          plantLoads[load.componentId] = false;
          continue;
        }
        const acEnergized =
          (acLBfs.visited.has(load.pinA) && acNBfs.visited.has(load.pinB)) ||
          (acLBfs.visited.has(load.pinB) && acNBfs.visited.has(load.pinA));
        const psuDcEnergized =
          psuAcPowered &&
          ((psuPosBfs.visited.has(load.pinA) && psuGndBfs.visited.has(load.pinB)) ||
            (psuPosBfs.visited.has(load.pinB) && psuGndBfs.visited.has(load.pinA)));
        const intDcEnergized =
          (intPosBfs.visited.has(load.pinA) && intGndBfs.visited.has(load.pinB)) ||
          (intPosBfs.visited.has(load.pinB) && intGndBfs.visited.has(load.pinA));
        plantLoads[load.componentId] = acEnergized || psuDcEnergized || intDcEnergized;
      }

      // 6B. Phase 5.1：伺服驅動器 CN1 四迴路、槽型光電與電子手搖輪狀態計算（僅於存在對應節點時啟用）
      let servoChannel: ServoWiringStatus | undefined;
      if (hasServoOrMotionHardware) {
        if (staticMpgX5Occupied && staticX5NodeId !== null) {
          diagnostics.push({
            code: 'MPG_X5_CONFLICT',
            message:
              '高速計數器 C253 佔用 X3（A相）、X4（B相）並保留 X5，禁止將其他輸入接線至 X5',
            involvedNodeIds: [staticX5NodeId],
          });
        }

        const opcDomain = activeDcDomains.find((d) =>
          servoOpcIds.some((id) => d.pos.has(id)),
        );
        const sgDomain = activeDcDomains.find((d) =>
          servoSgIds.some((id) => d.gnd.has(id)),
        );
        const opcPowered = opcDomain !== undefined;
        const sgGrounded = sgDomain !== undefined;
        const sonEnergized =
          sgDomain !== undefined && servoSonIds.some((id) => sgDomain.gnd.has(id));

        // 檢查 PP / NP 所接之 PLC_OUT 及其 COM 是否連至有效 DC 0V 汲極迴路（相容軸一 Y0/Y4 與軸二 Y1/Y5）
        const isOutComOnDcGnd = (outEntry: { comIds: string[] }): boolean =>
          activeDcDomains.some((d) => outEntry.comIds.some((cid) => d.gnd.has(cid)));

        const ppOut = plcOutEntries.find(
          (o) => staticServoPpReach.has(o.id) && isOutComOnDcGnd(o),
        );
        const npOut = plcOutEntries.find(
          (o) => staticServoNpReach.has(o.id) && isOutComOnDcGnd(o),
        );

        let pulseAxis: 1 | 2 | null = null;
        let pulseWired = false;
        let dirWired = false;
        if (ppOut?.addr === 'Y1') {
          pulseAxis = 2;
          pulseWired = true;
          dirWired = npOut?.addr === 'Y5';
        } else if (ppOut?.addr === 'Y0') {
          pulseAxis = 1;
          pulseWired = true;
          dirWired = npOut?.addr === 'Y4';
        }

        const mpgDcOk = activeDcDomains.some(
          (d) =>
            mpgVposIds.some((id) => d.pos.has(id)) &&
            mpgVnegIds.some((id) => d.gnd.has(id)),
        );
        const mpgPowered =
          mpgDcOk && staticMpgAWiredX3 && staticMpgBWiredX4 && !staticMpgX5Occupied;

        servoChannel = {
          opcPowered,
          sgGrounded,
          sonEnergized,
          pulseAxis,
          pulseWired,
          dirWired,
          rdyInputAddress: staticRdyInputAddress,
          mpgPowered,
          mpgX5Occupied: staticMpgX5Occupied,
          sensorModes,
        };
      }

      const solved: WiringSolveResult = {
        ok: diagnostics.length === 0,
        shortCircuit: false,
        diagnostics,
        plcInputs,
        plantLoads,
        ...(servoChannel !== undefined ? { servoChannel } : {}),
      };
      return cacheAndReturn(stateKey, solved);
    },
  };
}

/**
 * 動態接線求解純函式：依據 Netlist、外部實體開關狀態與 PLC 輸出狀態，
 * 計算交直流電源短路與混接、PLC 受電、Sink/Source 輸入 X 狀態與雙域實體負載導通狀態。
 */
export function solveWiring(
  netlist: Netlist,
  physicalInputs: Record<string, boolean>,
  plcOutputs: Record<string, boolean>,
): WiringSolveResult {
  return createWiringSolver(netlist).solve(physicalInputs, plcOutputs);
}
