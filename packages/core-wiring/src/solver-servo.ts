import type Graph from 'graphology';
import type {
  PhotoSensorMode,
  ServoWiringStatus,
  WiringDiagnostic,
} from './types.js';
import {
  bfsFromSources,
  canonicalEdgeKey,
  type ActiveDcDomain,
} from './solver-power.js';

export interface PhotoSensorPins {
  componentId: string;
  vPos?: string;
  vNeg?: string;
  pinL?: string;
  pinOut?: string;
}

export interface StaticMotionTopology {
  servoPpReach: Set<string>;
  servoNpReach: Set<string>;
  rdyInputAddress: string | null;
  x5NodeId: string | null;
  mpgAWiredX3: boolean;
  mpgBWiredX4: boolean;
  mpgX5Occupied: boolean;
}

/**
 * 建立靜態拓樸反查結果（僅純導線圖，不受動態脈波 OFF/ON 影響）：
 * 伺服 PP/NP 軸別、RDY 輸入點、MPG A/B 與 X5 佔用衝突。
 */
export function analyzeStaticMotionTopology(params: {
  staticWireGraph: Graph;
  servoPpIds: ReadonlyArray<string>;
  servoNpIds: ReadonlyArray<string>;
  servoRdyIds: ReadonlyArray<string>;
  mpgAIds: ReadonlyArray<string>;
  mpgBIds: ReadonlyArray<string>;
  plcInEntries: ReadonlyArray<{ id: string; addr: string }>;
}): StaticMotionTopology {
  const {
    staticWireGraph,
    servoPpIds,
    servoNpIds,
    servoRdyIds,
    mpgAIds,
    mpgBIds,
    plcInEntries,
  } = params;

  const servoPpReach = bfsFromSources(staticWireGraph, servoPpIds).visited;
  const servoNpReach = bfsFromSources(staticWireGraph, servoNpIds).visited;
  const servoRdyReach = bfsFromSources(staticWireGraph, servoRdyIds).visited;
  const mpgAReach = bfsFromSources(staticWireGraph, mpgAIds).visited;
  const mpgBReach = bfsFromSources(staticWireGraph, mpgBIds).visited;

  let rdyInputAddress: string | null = null;
  let x5NodeId: string | null = null;
  let mpgAWiredX3 = false;
  let mpgBWiredX4 = false;

  for (const inEntry of plcInEntries) {
    if (servoRdyReach.has(inEntry.id)) {
      rdyInputAddress = inEntry.addr;
    }
    if (inEntry.addr === 'X3' && mpgAReach.has(inEntry.id)) {
      mpgAWiredX3 = true;
    }
    if (inEntry.addr === 'X4' && mpgBReach.has(inEntry.id)) {
      mpgBWiredX4 = true;
    }
    if (inEntry.addr === 'X5') {
      x5NodeId = inEntry.id;
    }
  }

  const mpgX5Occupied =
    (mpgAIds.length > 0 || mpgBIds.length > 0) &&
    x5NodeId !== null &&
    staticWireGraph.degree(x5NodeId) > 0;

  return {
    servoPpReach,
    servoNpReach,
    rdyInputAddress,
    x5NodeId,
    mpgAWiredX3,
    mpgBWiredX4,
    mpgX5Occupied,
  };
}

/**
 * Pass 2B：動態掛載四端子槽型光電 NPN 汲極輸出與伺服 RDY（CN1-45）開集極輸出邊。
 */
export function mountDynamicPhotoAndRdyEdges(params: {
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
  sensorEntries: ReadonlyArray<PhotoSensorPins>;
  servoRdyIds: ReadonlyArray<string>;
  servoSgIds: ReadonlyArray<string>;
  physicalInputs: Record<string, boolean>;
}): Record<string, PhotoSensorMode> {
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
    sensorEntries,
    servoRdyIds,
    servoSgIds,
    physicalInputs,
  } = params;

  const sensorModes: Record<string, PhotoSensorMode> = {};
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

  const preDcDomains: Array<{ pos: Set<string>; gnd: Set<string> }> = [];
  if (psuOkPre && psuDcPosIds.length > 0 && psuDcGndIds.length > 0) {
    preDcDomains.push({ pos: prePsuPos, gnd: prePsuGnd });
  }
  if (powerPosIds.length > 0 && powerGndIds.length > 0) {
    preDcDomains.push({ pos: preIntPos, gnd: preIntGnd });
  }

  // 四端子槽型光電感測器：L 接同域 24V+ 為 Light-ON（NC 安全失效），懸空為 Dark-ON（NO）
  for (const sensor of sensorEntries) {
    if (
      sensor.vPos === undefined ||
      sensor.vNeg === undefined ||
      sensor.pinOut === undefined
    ) {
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

  return sensorModes;
}

/**
 * 6B. 計算伺服驅動器 SDE-010A2 CN1 四迴路、光電與電子手搖輪狀態。
 */
export function evaluateServoChannelStatus(params: {
  staticMotion: StaticMotionTopology;
  activeDcDomains: ReadonlyArray<ActiveDcDomain>;
  servoOpcIds: ReadonlyArray<string>;
  servoSgIds: ReadonlyArray<string>;
  servoSonIds: ReadonlyArray<string>;
  mpgVposIds: ReadonlyArray<string>;
  mpgVnegIds: ReadonlyArray<string>;
  plcOutEntries: ReadonlyArray<{ id: string; addr: string; comIds: string[] }>;
  sensorModes: Record<string, PhotoSensorMode>;
  diagnostics: WiringDiagnostic[];
}): ServoWiringStatus {
  const {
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
  } = params;

  if (staticMotion.mpgX5Occupied && staticMotion.x5NodeId !== null) {
    diagnostics.push({
      code: 'MPG_X5_CONFLICT',
      message:
        '高速計數器 C253 佔用 X3（A相）、X4（B相）並保留 X5，禁止將其他輸入接線至 X5',
      involvedNodeIds: [staticMotion.x5NodeId],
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

  const isOutComOnDcGnd = (outEntry: { comIds: string[] }): boolean =>
    activeDcDomains.some((d) => outEntry.comIds.some((cid) => d.gnd.has(cid)));

  const ppOut = plcOutEntries.find(
    (o) => staticMotion.servoPpReach.has(o.id) && isOutComOnDcGnd(o),
  );
  const npOut = plcOutEntries.find(
    (o) => staticMotion.servoNpReach.has(o.id) && isOutComOnDcGnd(o),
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
    mpgDcOk &&
    staticMotion.mpgAWiredX3 &&
    staticMotion.mpgBWiredX4 &&
    !staticMotion.mpgX5Occupied;

  return {
    opcPowered,
    sgGrounded,
    sonEnergized,
    pulseAxis,
    pulseWired,
    dirWired,
    rdyInputAddress: staticMotion.rdyInputAddress,
    mpgPowered,
    mpgX5Occupied: staticMotion.mpgX5Occupied,
    sensorModes,
  };
}
