import Graph from 'graphology';
import { normalizeOctalAddress } from './address.js';
import type {
  CommWiringStatus,
  Netlist,
  PhotoSensorMode,
  ProxWiringStatus,
  ServoWiringStatus,
  WiringDiagnostic,
  WiringSolveResult,
} from './types.js';
import {
  analyzeStaticCommTopology,
  evaluateCommChannelStatus,
  type CommNodeGroups,
} from './solver-comm.js';
import {
  analyzeStaticProxTopology,
  evaluateProxChannelStatus,
  mountDynamicProxEdges,
  type MountedProxState,
  type ProxSensorPins,
} from './solver-prox.js';
import {
  analyzeWireColors,
  bfsFromSources,
  canonicalEdgeKey,
  DEFAULT_COM_GROUP,
  evaluatePowerDomainShorts,
  type ActiveDcDomain,
  type ContactPinPair,
  type LoadPinPair,
  type WireColorAnalysisOptions,
} from './solver-power.js';
import {
  analyzeStaticMotionTopology,
  evaluateServoChannelStatus,
  mountDynamicPhotoAndRdyEdges,
  type PhotoSensorPins,
} from './solver-servo.js';

export { analyzeWireColors, type WireColorAnalysisOptions };

export interface WiringSolver {
  solve(
    physicalInputs: Record<string, boolean>,
    plcOutputs: Record<string, boolean>,
  ): WiringSolveResult;
}

function cloneSolveResult(res: WiringSolveResult): WiringSolveResult {
  const servoCopy =
    res.servoChannel !== undefined
      ? {
          ...res.servoChannel,
          sensorModes: { ...res.servoChannel.sensorModes },
        }
      : undefined;
  const commCopy =
    res.commChannel !== undefined
      ? {
          ...res.commChannel,
          dswErrors: [...res.commChannel.dswErrors],
        }
      : undefined;
  const proxCopy =
    res.proxChannel !== undefined
      ? {
          ...res.proxChannel,
          sensors: Object.fromEntries(
            Object.entries(res.proxChannel.sensors).map(([k, v]) => [k, { ...v }]),
          ),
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
      ...(commCopy !== undefined ? { commChannel: commCopy } : {}),
      ...(proxCopy !== undefined ? { proxChannel: proxCopy } : {}),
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
    ...(commCopy !== undefined ? { commChannel: commCopy } : {}),
    ...(proxCopy !== undefined ? { proxChannel: proxCopy } : {}),
  };
}

/**
 * 建立預編譯的 Graphology 動態接線求解器（支援 AC 220V、雙隔離 DC 24V 與伺服 CN1／光電／MPG）。
 * 嚴格阻抗邊界：`PLC_SS`、`PLC_IN`、`PLC_AC_L/N/G`、`LOAD_PIN` 內部皆不建立無阻抗邊。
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
  const plcOutEntries: Array<{ id: string; addr: string; comIds: string[]; comGroup: string }> = [];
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
  const commGroups: CommNodeGroups = {
    loadcellVposIds: [],
    loadcellVnegIds: [],
    plcRs485PosIds: [],
    plcRs485NegIds: [],
    plcRs485SgIds: [],
    modRs485PosIds: [],
    modRs485NegIds: [],
    modRs485SgIds: [],
    dswBitIds: [[], [], [], []],
    dswDigIds: [[], [], [], []],
  };
  const proxGroupMap = new Map<string, ProxSensorPins>();
  const invComIds: string[] = [];
  const invFwdIds: string[] = [];
  const invSpsIds: string[] = [];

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
      case 'PLC_AC_G':
        break;
      case 'PLC_AC_L':
        plcAcLIds.push(node.id);
        break;
      case 'PLC_AC_N':
        plcAcNIds.push(node.id);
        break;
      case 'PLC_SS':
        plcSsIds.push(node.id);
        break;
      case 'PLC_IN': {
        const addr = normalizedPlcInAddr.get(node.id);
        if (addr !== undefined) plcInEntries.push({ id: node.id, addr });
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
            if (node.pin === 'A') pair.pinA = node.id;
            else if (node.pin === 'B') pair.pinB = node.id;
            contactGroupMap.set(groupKey, pair);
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
      case 'LOADCELL_VPOS':
        commGroups.loadcellVposIds.push(node.id);
        break;
      case 'LOADCELL_VNEG':
        commGroups.loadcellVnegIds.push(node.id);
        break;
      case 'RS485_D_POS':
        if (node.componentId === 'PLC') commGroups.plcRs485PosIds.push(node.id);
        else commGroups.modRs485PosIds.push(node.id);
        break;
      case 'RS485_D_NEG':
        if (node.componentId === 'PLC') commGroups.plcRs485NegIds.push(node.id);
        else commGroups.modRs485NegIds.push(node.id);
        break;
      case 'RS485_SG':
        if (node.componentId === 'PLC') commGroups.plcRs485SgIds.push(node.id);
        else commGroups.modRs485SgIds.push(node.id);
        break;
      case 'DSW_BIT_1':
        commGroups.dswBitIds[0].push(node.id);
        break;
      case 'DSW_BIT_2':
        commGroups.dswBitIds[1].push(node.id);
        break;
      case 'DSW_BIT_4':
        commGroups.dswBitIds[2].push(node.id);
        break;
      case 'DSW_BIT_8':
        commGroups.dswBitIds[3].push(node.id);
        break;
      case 'DSW_DIG_0':
        commGroups.dswDigIds[0].push(node.id);
        break;
      case 'DSW_DIG_1':
        commGroups.dswDigIds[1].push(node.id);
        break;
      case 'DSW_DIG_2':
        commGroups.dswDigIds[2].push(node.id);
        break;
      case 'DSW_DIG_3':
        commGroups.dswDigIds[3].push(node.id);
        break;
      case 'PROX_VPOS':
      case 'PROX_VNEG':
      case 'PROX_OUT': {
        if (node.componentId !== undefined) {
          const entry = proxGroupMap.get(node.componentId) ?? {
            componentId: node.componentId,
            polarity: node.sensorPolarity ?? 'PNP',
          };
          if (node.sensorPolarity !== undefined) {
            entry.polarity = node.sensorPolarity;
          }
          if (node.type === 'PROX_VPOS') entry.vPos = node.id;
          else if (node.type === 'PROX_VNEG') entry.vNeg = node.id;
          else entry.pinOut = node.id;
          proxGroupMap.set(node.componentId, entry);
        }
        break;
      }
      case 'INV_COM':
        invComIds.push(node.id);
        break;
      case 'INV_FWD':
        invFwdIds.push(node.id);
        break;
      case 'INV_SPS':
        invSpsIds.push(node.id);
        break;
    }
  }

  for (const rawOut of plcOutRaw) {
    const comIds = (plcComByGroup.get(rawOut.comGroup) ?? []).filter(
      (cid) => cid !== rawOut.id,
    );
    plcOutEntries.push({
      id: rawOut.id,
      addr: rawOut.addr,
      comIds,
      comGroup: rawOut.comGroup,
    });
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

  const staticWireCopy = graph.copy();
  const staticMotion = analyzeStaticMotionTopology({
    staticWireGraph: staticWireCopy,
    servoPpIds,
    servoNpIds,
    servoRdyIds,
    mpgAIds,
    mpgBIds,
    plcInEntries,
  });

  const hasCommHardware =
    commGroups.loadcellVposIds.length > 0 ||
    commGroups.loadcellVnegIds.length > 0 ||
    commGroups.plcRs485PosIds.length > 0 ||
    commGroups.modRs485PosIds.length > 0 ||
    commGroups.dswBitIds.some((a) => a.length > 0) ||
    commGroups.dswDigIds.some((a) => a.length > 0);

  const staticComm = hasCommHardware
    ? analyzeStaticCommTopology({
        staticWireGraph: staticWireCopy,
        groups: commGroups,
        plcInEntries,
        plcOutEntries,
      })
    : null;

  const proxEntries = Array.from(proxGroupMap.values()).sort((a, b) =>
    a.componentId.localeCompare(b.componentId),
  );
  const hasProxOrInvHardware =
    proxEntries.length > 0 ||
    invComIds.length > 0 ||
    invFwdIds.length > 0 ||
    invSpsIds.length > 0;
  const allPlcComIds = Array.from(plcComByGroup.values()).flat();
  const staticProx = hasProxOrInvHardware
    ? analyzeStaticProxTopology({
        staticWireGraph: staticWireCopy,
        proxEntries,
        plcInEntries,
        plcComIds: allPlcComIds,
        plcOutEntries,
        invComIds,
        invFwdIds,
        invSpsIds,
      })
    : null;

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
    ...commGroups.loadcellVposIds,
    ...commGroups.loadcellVnegIds,
    ...commGroups.plcRs485PosIds,
    ...commGroups.plcRs485NegIds,
    ...commGroups.plcRs485SgIds,
    ...commGroups.modRs485PosIds,
    ...commGroups.modRs485NegIds,
    ...commGroups.modRs485SgIds,
    ...commGroups.dswBitIds.flat(),
    ...commGroups.dswDigIds.flat(),
    ...proxEntries.flatMap((p) =>
      [p.vPos, p.vNeg, p.pinOut].filter((x): x is string => x !== undefined),
    ),
    ...invComIds,
    ...invFwdIds,
    ...invSpsIds,
  ];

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
    if (resultCache.size >= MAX_CACHE_SIZE) resultCache.clear();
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
      const diagnostics: WiringDiagnostic[] =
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
      if (hasProxOrInvHardware) {
        stateKey += '|P:';
        for (let i = 0; i < proxEntries.length; i += 1) {
          stateKey += physicalInputs[proxEntries[i]!.componentId] === true ? '1' : '0';
        }
      }

      const cachedResult = resultCache.get(stateKey);
      if (cachedResult !== undefined) {
        return cloneSolveResult(cachedResult);
      }

      for (const [a, b] of mountedDynamicEdges) {
        if (graph.hasEdge(a, b)) graph.dropEdge(a, b);
      }
      mountedDynamicEdges = [];

      // Pass 1：掛載非 SR 外部開關與 PLC 輸出繼電器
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
        if (effectivePlcOutputs[outEntry.addr] !== true) continue;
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

      // Pass 2：掛載 SR 乾接點與光電／伺服 RDY 汲極邊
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

      let sensorModes: Record<string, PhotoSensorMode> = {};
      if (hasServoOrMotionHardware) {
        sensorModes = mountDynamicPhotoAndRdyEdges({
          graph,
          staticEdgeKeys,
          mountedDynamicEdges,
          hasExternalPsu,
          powerAcLIds,
          powerAcNIds,
          psuAcLIds,
          psuAcNIds,
          psuDcPosIds,
          psuDcGndIds,
          powerPosIds,
          powerGndIds,
          sensorEntries,
          servoRdyIds,
          servoSgIds,
          physicalInputs,
        });
      }

      let mountedProxStates: Map<string, MountedProxState> = new Map();
      if (proxEntries.length > 0) {
        mountedProxStates = mountDynamicProxEdges({
          graph,
          staticEdgeKeys,
          mountedDynamicEdges,
          hasExternalPsu,
          powerAcLIds,
          powerAcNIds,
          psuAcLIds,
          psuAcNIds,
          psuDcPosIds,
          psuDcGndIds,
          powerPosIds,
          powerGndIds,
          proxEntries,
          physicalInputs,
        });
      }

      // 3. 全電源域短路、雙 DC 衝突與交直流混接檢查
      const powerChecks = evaluatePowerDomainShorts({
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
      });

      if (powerChecks.shortDiagnostic !== null) {
        return cacheAndReturn(stateKey, {
          ok: false,
          shortCircuit: true,
          diagnostics: [powerChecks.shortDiagnostic],
          plcInputs: {},
          plantLoads: {},
        });
      }

      const { intPosBfs, intGndBfs, psuPosBfs, psuGndBfs, acLBfs, acNBfs } = powerChecks;

      const plcInputs: Record<string, boolean> = {};
      for (const inEntry of plcInEntries) plcInputs[inEntry.addr] = false;
      const plantLoads: Record<string, boolean> = {};
      for (const load of loadEntries) plantLoads[load.componentId] = false;

      // 4A. PLC AC 受電檢核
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
          return cacheAndReturn(stateKey, {
            ok: false,
            shortCircuit: false,
            diagnostics,
            plcInputs,
            plantLoads,
          });
        }
      }

      // 4B. 外掛 PSU AC 受電檢核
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

      // 4C. 安全電驛 SR DC 24V 供電檢核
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

      // 4D. 人機介面 HMI DC 24V 供電檢核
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

      // 5. DC 24V 輸入迴路判定
      const activeDcDomains: ActiveDcDomain[] = [];
      if (psuAcPowered && psuDcPosIds.length > 0 && psuDcGndIds.length > 0) {
        activeDcDomains.push({ name: 'PSU', pos: psuPosBfs.visited, gnd: psuGndBfs.visited });
      }
      if (powerPosIds.length > 0 && powerGndIds.length > 0) {
        activeDcDomains.push({ name: 'PLC', pos: intPosBfs.visited, gnd: intGndBfs.visited });
      }

      let resolvedSsDomain: ActiveDcDomain | null = null;
      let resolvedSsPole: 'POS' | 'GND' | null = null;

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
          resolvedSsDomain = activeHit.domain;
          resolvedSsPole = activeHit.pole;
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

      // 6. 雙電源域輸出負載判定（含變頻器無電壓乾接點邏輯迴路 INV_COM <-> INV_FWD / INV_SPS）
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

      if (invComIds.length > 0 && (invFwdIds.length > 0 || invSpsIds.length > 0)) {
        const invComReach = bfsFromSources(graph, invComIds).visited;
        if (invFwdIds.length > 0) {
          plantLoads['INV_FWD'] = invFwdIds.some((id) => invComReach.has(id));
        }
        if (invSpsIds.length > 0) {
          plantLoads['INV_SPS'] = invSpsIds.some((id) => invComReach.has(id));
        }
      }

      // 6B. 伺服驅動器 CN1 四迴路、槽型光電與電子手搖輪狀態計算
      let servoChannel: ServoWiringStatus | undefined;
      if (hasServoOrMotionHardware) {
        servoChannel = evaluateServoChannelStatus({
          staticMotion,
          activeDcDomains,
          servoOpcIds,
          servoSgIds,
          servoSonIds,
          mpgVposIds,
          mpgVnegIds,
          plcOutEntries,
          sensorModes,
          diagnostics,
        });
      }

      // 6C. Phase 6.1：秤重模組 FBs-1HLC5 RS-485 與 4 位 BCD 指撥開關狀態計算
      let commChannel: CommWiringStatus | undefined;
      if (hasCommHardware && staticComm !== null) {
        commChannel = evaluateCommChannelStatus({
          staticComm,
          groups: commGroups,
          activeDcDomains,
          ssDomain: resolvedSsDomain,
          ssPole: resolvedSsPole,
          acLBfs,
          acNBfs,
          diagnostics,
        });
      }

      // 6D. Phase 8.1：3 線式 PNP/NPN 近接感測器與變頻器乾接點狀態計算
      let proxChannel: ProxWiringStatus | undefined;
      if (hasProxOrInvHardware && staticProx !== null) {
        proxChannel = evaluateProxChannelStatus({
          staticProx,
          proxEntries,
          mountedStates: mountedProxStates,
          ssDomain: resolvedSsDomain,
          ssPole: resolvedSsPole,
          diagnostics,
        });
      }

      return cacheAndReturn(stateKey, {
        ok: diagnostics.length === 0,
        shortCircuit: false,
        diagnostics,
        plcInputs,
        plantLoads,
        ...(servoChannel !== undefined ? { servoChannel } : {}),
        ...(commChannel !== undefined ? { commChannel } : {}),
        ...(proxChannel !== undefined ? { proxChannel } : {}),
      });
    },
  };
}

/**
 * 動態接線求解純函式：計算交直流短路混接、PLC 受電、Sink/Source 輸入 X 與雙域負載狀態。
 */
export function solveWiring(
  netlist: Netlist,
  physicalInputs: Record<string, boolean>,
  plcOutputs: Record<string, boolean>,
): WiringSolveResult {
  return createWiringSolver(netlist).solve(physicalInputs, plcOutputs);
}
