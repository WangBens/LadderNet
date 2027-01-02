import type Graph from 'graphology';
import type {
  ProxSensorChannelStatus,
  ProxSensorPowerState,
  ProxWiringStatus,
  WiringDiagnostic,
} from './types.js';
import {
  bfsFromSources,
  canonicalEdgeKey,
  type ActiveDcDomain,
} from './solver-power.js';

export interface ProxSensorPins {
  componentId: string;
  polarity: 'PNP' | 'NPN';
  vPos?: string;
  vNeg?: string;
  pinOut?: string;
}

export interface StaticProxTopology {
  outInputBySensor: Map<string, string | null>;
  anyPinWiredBySensor: Map<string, boolean>;
  invComConnected: boolean;
  invFwdWired: boolean;
  invSpsWired: boolean;
}

export interface MountedProxState {
  powerState: ProxSensorPowerState;
  domainName: 'PSU' | 'PLC' | null;
}

/**
 * 靜態分析 3 線式近接開關（PXS1–PXS6）與變頻器無電壓邏輯端（INV_COM / INV_FWD / INV_SPS）拓樸。
 */
export function analyzeStaticProxTopology(params: {
  staticWireGraph: Graph;
  proxEntries: ReadonlyArray<ProxSensorPins>;
  plcInEntries: ReadonlyArray<{ id: string; addr: string }>;
  plcComIds: ReadonlyArray<string>;
  plcOutEntries: ReadonlyArray<{ id: string; addr: string; comIds: string[]; comGroup: string }>;
  invComIds: ReadonlyArray<string>;
  invFwdIds: ReadonlyArray<string>;
  invSpsIds: ReadonlyArray<string>;
}): StaticProxTopology {
  const {
    staticWireGraph,
    proxEntries,
    plcInEntries,
    plcComIds,
    plcOutEntries,
    invComIds,
    invFwdIds,
    invSpsIds,
  } = params;

  const outInputBySensor = new Map<string, string | null>();
  const anyPinWiredBySensor = new Map<string, boolean>();

  for (const sensor of proxEntries) {
    let hitAddr: string | null = null;
    if (sensor.pinOut !== undefined) {
      const reach = bfsFromSources(staticWireGraph, [sensor.pinOut]).visited;
      for (const inEntry of plcInEntries) {
        if (reach.has(inEntry.id)) {
          hitAddr = inEntry.addr;
          break;
        }
      }
    }
    outInputBySensor.set(sensor.componentId, hitAddr);

    const wired = [sensor.vPos, sensor.vNeg, sensor.pinOut].some(
      (id) => id !== undefined && staticWireGraph.hasNode(id) && staticWireGraph.degree(id) > 0,
    );
    anyPinWiredBySensor.set(sensor.componentId, wired);
  }

  const invComReach = bfsFromSources(staticWireGraph, invComIds).visited;
  const invFwdReach = bfsFromSources(staticWireGraph, invFwdIds).visited;
  const invSpsReach = bfsFromSources(staticWireGraph, invSpsIds).visited;

  const invComConnected = plcComIds.some((cid) => invComReach.has(cid));
  const invFwdWired = plcOutEntries.some(
    (o) => invFwdReach.has(o.id) && o.comIds.some((cid) => invComReach.has(cid)),
  );
  const invSpsWired = plcOutEntries.some(
    (o) => invSpsReach.has(o.id) && o.comIds.some((cid) => invComReach.has(cid)),
  );

  return {
    outInputBySensor,
    anyPinWiredBySensor,
    invComConnected,
    invFwdWired,
    invSpsWired,
  };
}

/**
 * Pass 2C：動態掛載 3 線式 PNP / NPN 電晶體近接開關輸出邊。
 * - 須同時於同一活躍 DC 電源域正確受電（V+ → 24V+ 且 V- → 0V）且 physicalInputs[id] === true 才導通：
 *   - PNP（源型正極輸出）：動態導通 OUT <-> V+（需配 S/S → 0V）
 *   - NPN（漏型負極輸出）：動態導通 OUT <-> V-（需配 S/S → +24V）
 */
export function mountDynamicProxEdges(params: {
  graph: Graph;
  staticEdgeKeys: ReadonlySet<string>;
  mountedDynamicEdges: Array<[string, string]>;
  hasExternalPsu: boolean;
  powerAcLIds: ReadonlyArray<string>;
  powerAcNIds: ReadonlyArray<string>;
  psuAcLIds: ReadonlyArray<string>;
  psuAcNIds: ReadonlyArray<string>;
  psuDcPosIds: ReadonlyArray<string>;
  psuDcGndIds: ReadonlyArray<string>;
  powerPosIds: ReadonlyArray<string>;
  powerGndIds: ReadonlyArray<string>;
  proxEntries: ReadonlyArray<ProxSensorPins>;
  physicalInputs: Record<string, boolean>;
}): Map<string, MountedProxState> {
  const {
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
  } = params;

  const states = new Map<string, MountedProxState>();
  const preAcLBfs = bfsFromSources(graph, powerAcLIds);
  const preAcNBfs = bfsFromSources(graph, powerAcNIds);
  const psuOkPre =
    !hasExternalPsu ||
    (psuAcLIds.some((id) => preAcLBfs.visited.has(id)) &&
      psuAcNIds.some((id) => preAcNBfs.visited.has(id))) ||
    (psuAcLIds.some((id) => preAcNBfs.visited.has(id)) &&
      psuAcNIds.some((id) => preAcLBfs.visited.has(id)));

  const prePsuPos = bfsFromSources(graph, psuDcPosIds).visited;
  const prePsuGnd = bfsFromSources(graph, psuDcGndIds).visited;
  const preIntPos = bfsFromSources(graph, powerPosIds).visited;
  const preIntGnd = bfsFromSources(graph, powerGndIds).visited;

  const preDcDomains: Array<{ name: 'PSU' | 'PLC'; pos: Set<string>; gnd: Set<string> }> = [];
  if (psuOkPre && psuDcPosIds.length > 0 && psuDcGndIds.length > 0) {
    preDcDomains.push({ name: 'PSU', pos: prePsuPos, gnd: prePsuGnd });
  }
  if (powerPosIds.length > 0 && powerGndIds.length > 0) {
    preDcDomains.push({ name: 'PLC', pos: preIntPos, gnd: preIntGnd });
  }

  for (const sensor of proxEntries) {
    if (
      sensor.vPos === undefined ||
      sensor.vNeg === undefined ||
      sensor.pinOut === undefined
    ) {
      states.set(sensor.componentId, { powerState: 'UNPOWERED', domainName: null });
      continue;
    }

    const matchedDomain = preDcDomains.find(
      (d) => d.pos.has(sensor.vPos!) && d.gnd.has(sensor.vNeg!),
    );
    if (matchedDomain === undefined) {
      const reversed = preDcDomains.some(
        (d) => d.gnd.has(sensor.vPos!) && d.pos.has(sensor.vNeg!),
      );
      states.set(sensor.componentId, {
        powerState: reversed ? 'REVERSED' : 'UNPOWERED',
        domainName: null,
      });
      continue;
    }

    states.set(sensor.componentId, {
      powerState: 'OK',
      domainName: matchedDomain.name,
    });

    if (physicalInputs[sensor.componentId] === true) {
      const conductTarget = sensor.polarity === 'PNP' ? sensor.vPos : sensor.vNeg;
      const key = canonicalEdgeKey(sensor.pinOut, conductTarget);
      if (!staticEdgeKeys.has(key) && !graph.hasEdge(sensor.pinOut, conductTarget)) {
        graph.addEdge(sensor.pinOut, conductTarget);
        mountedDynamicEdges.push([sensor.pinOut, conductTarget]);
      }
    }
  }

  return states;
}

/**
 * Step 6D：評估 3 線式 PNP/NPN 近接感測器供電與 S/S 極性匹配狀態，產出精準診斷碼。
 */
export function evaluateProxChannelStatus(params: {
  staticProx: StaticProxTopology;
  proxEntries: ReadonlyArray<ProxSensorPins>;
  mountedStates: ReadonlyMap<string, MountedProxState>;
  ssDomain: ActiveDcDomain | null;
  ssPole: 'POS' | 'GND' | null;
  diagnostics: WiringDiagnostic[];
}): ProxWiringStatus {
  const { staticProx, proxEntries, mountedStates, ssDomain, ssPole, diagnostics } = params;

  const sensors: Record<string, ProxSensorChannelStatus> = {};

  for (const sensor of proxEntries) {
    const mounted = mountedStates.get(sensor.componentId) ?? {
      powerState: 'UNPOWERED' as const,
      domainName: null,
    };
    const outInputAddress = staticProx.outInputBySensor.get(sensor.componentId) ?? null;
    const anyPinWired = staticProx.anyPinWiredBySensor.get(sensor.componentId) === true;

    const expectedSsPole = sensor.polarity === 'PNP' ? 'GND' : 'POS';
    const domainCompatible =
      mounted.domainName === null || ssDomain === null || mounted.domainName === ssDomain.name;
    const polarityMatchesSs =
      ssPole !== null && ssPole === expectedSsPole && domainCompatible;

    sensors[sensor.componentId] = {
      componentId: sensor.componentId,
      polarity: sensor.polarity,
      powerState: mounted.powerState,
      outInputAddress,
      polarityMatchesSs,
    };

    const pinIds = [sensor.vPos, sensor.vNeg, sensor.pinOut].filter(
      (x): x is string => x !== undefined,
    );

    if (mounted.powerState === 'REVERSED') {
      diagnostics.push({
        code: 'PROX_POWER_REVERSED',
        message: `近接開關 ${sensor.componentId}（${sensor.polarity}）DC 24V 電源反接（V+ 須接 +24V、V- 須接 0V）`,
        involvedNodeIds: pinIds,
      });
    } else if (mounted.powerState === 'UNPOWERED' && (outInputAddress !== null || anyPinWired)) {
      diagnostics.push({
        code: 'PROX_POWER_MISSING',
        message: `近接開關 ${sensor.componentId}（${sensor.polarity}）尚未完整接入 DC 24V 電源（V+ 與 V- 須接同一組 DC 24V/0V）`,
        involvedNodeIds: pinIds,
      });
    }

    if (outInputAddress !== null && ssPole !== null && !polarityMatchesSs) {
      const reason =
        ssPole !== expectedSsPole
          ? sensor.polarity === 'PNP'
            ? `PNP 型近接開關 ${sensor.componentId}（接至 ${outInputAddress}）須搭配源型 S/S → 0V，目前 S/S 誤接 +24V`
            : `NPN 型近接開關 ${sensor.componentId}（接至 ${outInputAddress}）須搭配漏型 S/S → +24V，目前 S/S 誤接 0V`
          : `近接開關 ${sensor.componentId} 與 PLC S/S 接至不同 DC 電源域`;
      diagnostics.push({
        code: 'PROX_POLARITY_MISMATCH',
        message: reason,
        involvedNodeIds: pinIds,
      });
    }
  }

  return {
    sensors,
    invComConnected: staticProx.invComConnected,
    invFwdWired: staticProx.invFwdWired,
    invSpsWired: staticProx.invSpsWired,
  };
}
