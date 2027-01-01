import type Graph from 'graphology';
import type { CommWiringStatus, WiringDiagnostic } from './types.js';
import {
  bfsFromSources,
  type ActiveDcDomain,
  type BfsResult,
} from './solver-power.js';

export interface CommNodeGroups {
  loadcellVposIds: string[];
  loadcellVnegIds: string[];
  plcRs485PosIds: string[];
  plcRs485NegIds: string[];
  plcRs485SgIds: string[];
  modRs485PosIds: string[];
  modRs485NegIds: string[];
  modRs485SgIds: string[];
  dswBitIds: [string[], string[], string[], string[]];
  dswDigIds: [string[], string[], string[], string[]];
}

export interface StaticCommTopology {
  rs485Connected: boolean;
  rs485SgConnected: boolean;
  polarityReversed: boolean;
  rs485Shorted: boolean;
  dswDataStartX: string | null;
  dswStrobeStartY: string | null;
  dswStrobeOutEntries: Array<{ id: string; addr: string; comIds: string[]; comGroup: string }>;
  dswStaticErrors: string[];
}

function octalVal(addr: string): number {
  return Number.parseInt(addr.slice(1), 8);
}

/**
 * 靜態分析 FBs-1HLC5 RS-485（D+/D-/SG）與 4 位 BCD 指撥開關（DSW_BIT_1/2/4/8、DSW_DIG_0/1/2/3）拓樸。
 */
export function analyzeStaticCommTopology(params: {
  staticWireGraph: Graph;
  groups: CommNodeGroups;
  plcInEntries: ReadonlyArray<{ id: string; addr: string }>;
  plcOutEntries: ReadonlyArray<{ id: string; addr: string; comIds: string[]; comGroup: string }>;
}): StaticCommTopology {
  const { staticWireGraph, groups, plcInEntries, plcOutEntries } = params;

  const plcPosReach = bfsFromSources(staticWireGraph, groups.plcRs485PosIds).visited;
  const plcNegReach = bfsFromSources(staticWireGraph, groups.plcRs485NegIds).visited;
  const plcSgReach = bfsFromSources(staticWireGraph, groups.plcRs485SgIds).visited;
  const modPosReach = bfsFromSources(staticWireGraph, groups.modRs485PosIds).visited;

  const posToPos = groups.modRs485PosIds.some((id) => plcPosReach.has(id));
  const negToNeg = groups.modRs485NegIds.some((id) => plcNegReach.has(id));
  const posToNeg = groups.modRs485NegIds.some((id) => plcPosReach.has(id));
  const negToPos = groups.modRs485PosIds.some((id) => plcNegReach.has(id));
  // 真正 RS-485 短路：同側 D+ 與 D- 直接短接（PLC 側或模組側）
  const rs485Shorted =
    groups.plcRs485NegIds.some((id) => plcPosReach.has(id)) ||
    groups.modRs485NegIds.some((id) => modPosReach.has(id));
  const polarityReversed = !rs485Shorted && (posToNeg || negToPos);
  const rs485Connected = !rs485Shorted && !polarityReversed && posToPos && negToNeg;
  const rs485SgConnected = groups.modRs485SgIds.some((id) => plcSgReach.has(id));

  // DSW 4 位資料線（1/2/4/8 → 連續 4 個八進位 X）
  const dswStaticErrors: string[] = [];
  const bitAddrs: Array<string | null> = [null, null, null, null];
  const bitLabels = ['BIT 1', 'BIT 2', 'BIT 4', 'BIT 8'];
  for (let i = 0; i < 4; i += 1) {
    const ids = groups.dswBitIds[i]!;
    if (ids.length === 0) continue;
    const reach = bfsFromSources(staticWireGraph, ids).visited;
    const hitIns = plcInEntries.filter((e) => reach.has(e.id));
    if (hitIns.length === 1) {
      bitAddrs[i] = hitIns[0]!.addr;
    } else if (hitIns.length > 1) {
      dswStaticErrors.push(`指撥資料線 ${bitLabels[i]} 同時短接多個 PLC 輸入點（${hitIns.map((h) => h.addr).join('/')}）`);
    } else {
      dswStaticErrors.push(`指撥資料線 ${bitLabels[i]} 尚未接入 PLC 輸入點 X`);
    }
  }

  let dswDataStartX: string | null = null;
  if (bitAddrs.every((a): a is string => a !== null)) {
    const vals = bitAddrs.map(octalVal);
    if (vals[1] === vals[0]! + 1 && vals[2] === vals[0]! + 2 && vals[3] === vals[0]! + 3) {
      dswDataStartX = bitAddrs[0]!;
    } else {
      dswStaticErrors.push(
        `指撥資料線 1/2/4/8 須依序接至連續 4 個八進位輸入點（如 X14–X17），目前為 ${bitAddrs.join(' / ')}`,
      );
    }
  }

  // DSW 4 位選位線（10^-1..10^2 → 連續 4 個八進位 Y）
  const digEntries: Array<{ id: string; addr: string; comIds: string[]; comGroup: string } | null> = [
    null,
    null,
    null,
    null,
  ];
  const digLabels = ['10^-1', '10^0', '10^1', '10^2'];
  for (let i = 0; i < 4; i += 1) {
    const ids = groups.dswDigIds[i]!;
    if (ids.length === 0) continue;
    const reach = bfsFromSources(staticWireGraph, ids).visited;
    const hitOuts = plcOutEntries.filter((e) => reach.has(e.id));
    if (hitOuts.length === 1) {
      digEntries[i] = hitOuts[0]!;
    } else if (hitOuts.length > 1) {
      dswStaticErrors.push(
        `指撥選位線 ${digLabels[i]} 同時短接多個 PLC 輸出點（${hitOuts.map((h) => h.addr).join('/')}）`,
      );
    } else {
      dswStaticErrors.push(`指撥選位線 ${digLabels[i]} 尚未接入 PLC 輸出點 Y`);
    }
  }

  let dswStrobeStartY: string | null = null;
  const dswStrobeOutEntries: Array<{ id: string; addr: string; comIds: string[]; comGroup: string }> = [];
  if (digEntries.every((e): e is NonNullable<typeof e> => e !== null)) {
    const vals = digEntries.map((e) => octalVal(e.addr));
    if (vals[1] === vals[0]! + 1 && vals[2] === vals[0]! + 2 && vals[3] === vals[0]! + 3) {
      dswStrobeStartY = digEntries[0]!.addr;
      dswStrobeOutEntries.push(...digEntries);
    } else {
      dswStaticErrors.push(
        `指撥選位線 10^-1..10^2 須依序接至連續 4 個八進位輸出點（如 Y10–Y13），目前為 ${digEntries.map((e) => e.addr).join(' / ')}`,
      );
    }
  }

  return {
    rs485Connected,
    rs485SgConnected,
    polarityReversed,
    rs485Shorted,
    dswDataStartX,
    dswStrobeStartY,
    dswStrobeOutEntries,
    dswStaticErrors,
  };
}

/**
 * 評估秤重模組受電、RS-485 連線與 4 位指撥開關直流 COM 供電狀態。
 */
export function evaluateCommChannelStatus(params: {
  staticComm: StaticCommTopology;
  groups: CommNodeGroups;
  activeDcDomains: ReadonlyArray<ActiveDcDomain>;
  ssDomain: ActiveDcDomain | null;
  ssPole: 'POS' | 'GND' | null;
  acLBfs: BfsResult;
  acNBfs: BfsResult;
  diagnostics: WiringDiagnostic[];
}): CommWiringStatus {
  const {
    staticComm,
    groups,
    activeDcDomains,
    ssDomain,
    ssPole,
    acLBfs,
    acNBfs,
    diagnostics,
  } = params;

  const hasLoadcellPowerPins =
    groups.loadcellVposIds.length > 0 && groups.loadcellVnegIds.length > 0;
  let modulePowered = !hasLoadcellPowerPins;
  let modulePolarityReversed = false;

  if (hasLoadcellPowerPins) {
    const correct = activeDcDomains.some(
      (d) =>
        groups.loadcellVposIds.some((id) => d.pos.has(id)) &&
        groups.loadcellVnegIds.some((id) => d.gnd.has(id)),
    );
    const reversed = activeDcDomains.some(
      (d) =>
        groups.loadcellVposIds.some((id) => d.gnd.has(id)) &&
        groups.loadcellVnegIds.some((id) => d.pos.has(id)),
    );
    modulePowered = correct;
    modulePolarityReversed = !correct && reversed;
  }

  if (staticComm.rs485Shorted) {
    diagnostics.push({
      code: 'RS485_SHORT_CIRCUIT',
      message: 'RS-485 通訊線異常：差動正端 D+ 與負端 D- 發生直接短路',
      involvedNodeIds: [
        ...groups.plcRs485PosIds,
        ...groups.plcRs485NegIds,
        ...groups.modRs485PosIds,
        ...groups.modRs485NegIds,
      ],
    });
  }

  // 檢核 DSW 選位輸出之 COM 群組是否誤接 AC 220V，並驗證其是否接入與 S/S 同直流域之異極電源
  const dswErrors = [...staticComm.dswStaticErrors];
  let dswStrobeComValid = false;
  let dswStrobeComGroup: string | null = null;

  if (staticComm.dswStrobeOutEntries.length === 4) {
    const comGroupNames = new Set(staticComm.dswStrobeOutEntries.map((e) => e.comGroup));
    dswStrobeComGroup =
      comGroupNames.size === 1 ? Array.from(comGroupNames)[0]! : Array.from(comGroupNames).join('/');

    const allStrobeComIds = Array.from(
      new Set(staticComm.dswStrobeOutEntries.flatMap((e) => e.comIds)),
    );
    const strobeComHasAc = allStrobeComIds.some(
      (cid) => acLBfs.visited.has(cid) || acNBfs.visited.has(cid),
    );
    if (strobeComHasAc) {
      diagnostics.push({
        code: 'AC_DC_MIXED',
        message: `交直流混接危險警報：指撥開關選位輸出所屬共用端（${dswStrobeComGroup}）誤接 AC 220V，須改接直流 DC 電源`,
        involvedNodeIds: allStrobeComIds,
      });
      dswErrors.push(`${dswStrobeComGroup} 不可接 AC 220V，須接與 S/S 同直流電源域之異極（如 0V）`);
    } else if (ssDomain !== null && ssPole !== null) {
      const requiredRail = ssPole === 'POS' ? ssDomain.gnd : ssDomain.pos;
      const allStrobesPowered = staticComm.dswStrobeOutEntries.every((entry) =>
        entry.comIds.some((cid) => requiredRail.has(cid)),
      );
      if (allStrobesPowered) {
        dswStrobeComValid = true;
      } else {
        dswErrors.push(
          `指撥選位輸出共用端（${dswStrobeComGroup}）須接至與 S/S 同一 DC 24V 電源之${
            ssPole === 'POS' ? ' 0V（漏型）' : ' 24V+（源型）'
          }`,
        );
      }
    } else {
      dswErrors.push('請先完成 PLC 輸入共用端 S/S 之 DC 24V 接線');
    }
  }

  const dswWired =
    staticComm.dswDataStartX !== null &&
    staticComm.dswStrobeStartY !== null &&
    dswStrobeComValid &&
    dswErrors.length === 0;

  return {
    modulePowered,
    modulePolarityReversed,
    rs485Connected: staticComm.rs485Connected,
    rs485SgConnected: staticComm.rs485SgConnected,
    polarityReversed: staticComm.polarityReversed,
    rs485Shorted: staticComm.rs485Shorted,
    dswWired,
    dswDataStartX: staticComm.dswDataStartX,
    dswStrobeStartY: staticComm.dswStrobeStartY,
    dswStrobeComGroup,
    dswStrobeComValid,
    dswErrors,
  };
}
