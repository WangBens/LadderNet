import {
  getQuestionCore,
  runComplianceChecks,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
} from '@laddernet/core-grader';
import {
  analyzeWireColors,
  solveWiring,
  type IoMappingReport,
  type Netlist,
} from '@laddernet/core-wiring';

/**
 * 關卡 1 審核三態語意：
 * - pass：已通過（綠勾 ✓，預設單行收合）
 * - pending：待辦／尚未完成（中性灰圈 ○，不以紅框轟炸）
 * - error：實質接線錯誤／危險違規（高對比紅驚嘆號 !，自動展開警示）
 */
export type AuditCheckSeverity = 'pass' | 'pending' | 'error';

export interface ClassifiedAuditCheck {
  item: WiringStageCheckItem;
  severity: AuditCheckSeverity;
}

export interface AuditPresentationSummary {
  checks: ClassifiedAuditCheck[];
  passCount: number;
  pendingCount: number;
  errorCount: number;
  totalCount: number;
  overallState: 'pass' | 'pending' | 'error';
}

const CRITICAL_SOLVER_CODES = new Set([
  'SHORT_CIRCUIT',
  'AC_SHORT_CIRCUIT',
  'AC_DC_MIXED',
  'DC_SOURCE_CONFLICT',
  'POLARITY_MISMATCH',
  'INVALID_ADDRESS',
  'MPG_X5_CONFLICT',
  'RS485_SHORT_CIRCUIT',
]);

function normalizeIoAddr(raw: string): string {
  const upper = raw.trim().toUpperCase();
  const match = /^([XY])0*([0-7]+)$/.exec(upper);
  return match ? `${match[1]}${match[2]}` : upper;
}

function parseOctalIoVal(addr: string): number {
  return Number.parseInt(addr.slice(1), 8);
}

interface Q4DswStaticInspection {
  wiredBitXSet: Set<string>;
  wiredDigYSet: Set<string>;
  wiredDigComGroups: Set<string>;
  hasStaticError: boolean;
}

/**
 * 靜態分析第 4 題 4 位 BCD 指撥開關（DSW_BIT_1/2/4/8、DSW_DIG_0/1/2/3）實際已接線端子的拓樸合法性，
 * 精準區分「空白／尚未接完（pending）」與「非連續／重疊／錯接（error）」。
 */
function inspectQ4DswStaticWiring(netlist: Netlist): Q4DswStaticInspection {
  const wiredBitXSet = new Set<string>();
  const wiredDigYSet = new Set<string>();
  const wiredDigComGroups = new Set<string>();
  let hasStaticError = false;

  const adj = new Map<string, string[]>();
  for (const edge of netlist.edges) {
    const a = adj.get(edge.from) ?? [];
    a.push(edge.to);
    adj.set(edge.from, a);
    const b = adj.get(edge.to) ?? [];
    b.push(edge.from);
    adj.set(edge.to, b);
  }

  const plcInById = new Map<string, string>();
  const plcOutById = new Map<string, { addr: string; comGroup: string }>();
  for (const node of netlist.nodes) {
    if (node.type === 'PLC_IN' && node.address !== undefined) {
      plcInById.set(node.id, normalizeIoAddr(node.address));
    } else if (node.type === 'PLC_OUT' && node.address !== undefined) {
      plcOutById.set(node.id, {
        addr: normalizeIoAddr(node.address),
        comGroup: node.comGroup ?? 'COM',
      });
    }
  }

  const bfsReach = (startIds: ReadonlyArray<string>): Set<string> => {
    const visited = new Set<string>(startIds);
    const queue = [...startIds];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++]!;
      const neighbors = adj.get(cur);
      if (neighbors === undefined) continue;
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    return visited;
  };

  // 1. 檢查 4 位資料線（DSW_BIT_1/2/4/8 → 連續 4 個八進位 X）
  const bitTypes = ['DSW_BIT_1', 'DSW_BIT_2', 'DSW_BIT_4', 'DSW_BIT_8'] as const;
  const bitAddrs: Array<string | null> = [null, null, null, null];
  for (let i = 0; i < bitTypes.length; i += 1) {
    const starts = netlist.nodes.filter((n) => n.type === bitTypes[i]).map((n) => n.id);
    if (starts.length === 0) continue;
    const reach = bfsReach(starts);
    const hitX = new Set<string>();
    const hitY = new Set<string>();
    for (const id of reach) {
      const xAddr = plcInById.get(id);
      if (xAddr !== undefined) hitX.add(xAddr);
      const yEntry = plcOutById.get(id);
      if (yEntry !== undefined) hitY.add(yEntry.addr);
    }
    if (hitX.size > 1 || hitY.size > 0) {
      hasStaticError = true;
    }
    for (const x of hitX) wiredBitXSet.add(x);
    if (hitX.size === 1) {
      bitAddrs[i] = Array.from(hitX)[0]!;
    }
  }

  for (let i = 0; i < bitAddrs.length; i += 1) {
    const addrI = bitAddrs[i];
    if (addrI === null || addrI === undefined) continue;
    const valI = parseOctalIoVal(addrI);
    if (!Number.isFinite(valI) || valI - i < 0 || valI + (3 - i) > 0o37) {
      hasStaticError = true;
      continue;
    }
    for (let j = i + 1; j < bitAddrs.length; j += 1) {
      const addrJ = bitAddrs[j];
      if (addrJ === null || addrJ === undefined) continue;
      const valJ = parseOctalIoVal(addrJ);
      if (valI === valJ || valJ - valI !== j - i) {
        hasStaticError = true;
      }
    }
  }

  // 2. 檢查 4 位選位線（DSW_DIG_0/1/2/3 → 連續 4 個八進位 Y）
  const digTypes = ['DSW_DIG_0', 'DSW_DIG_1', 'DSW_DIG_2', 'DSW_DIG_3'] as const;
  const digEntries: Array<{ addr: string; comGroup: string } | null> = [null, null, null, null];
  for (let i = 0; i < digTypes.length; i += 1) {
    const starts = netlist.nodes.filter((n) => n.type === digTypes[i]).map((n) => n.id);
    if (starts.length === 0) continue;
    const reach = bfsReach(starts);
    const hitYMap = new Map<string, { addr: string; comGroup: string }>();
    const hitX = new Set<string>();
    for (const id of reach) {
      const yEntry = plcOutById.get(id);
      if (yEntry !== undefined) hitYMap.set(yEntry.addr, yEntry);
      const xAddr = plcInById.get(id);
      if (xAddr !== undefined) hitX.add(xAddr);
    }
    if (hitYMap.size > 1 || hitX.size > 0) {
      hasStaticError = true;
    }
    for (const entry of hitYMap.values()) {
      wiredDigYSet.add(entry.addr);
      wiredDigComGroups.add(entry.comGroup);
    }
    if (hitYMap.size === 1) {
      digEntries[i] = Array.from(hitYMap.values())[0]!;
    }
  }

  for (let i = 0; i < digEntries.length; i += 1) {
    const entryI = digEntries[i];
    if (entryI === null || entryI === undefined) continue;
    const valI = parseOctalIoVal(entryI.addr);
    if (!Number.isFinite(valI) || valI - i < 0 || valI + (3 - i) > 0o37) {
      hasStaticError = true;
      continue;
    }
    for (let j = i + 1; j < digEntries.length; j += 1) {
      const entryJ = digEntries[j];
      if (entryJ === null || entryJ === undefined) continue;
      const valJ = parseOctalIoVal(entryJ.addr);
      if (valI === valJ || valJ - valI !== j - i) {
        hasStaticError = true;
      }
    }
  }

  return { wiredBitXSet, wiredDigYSet, wiredDigComGroups, hasStaticError };
}

function recordsEqual(
  a: Record<string, boolean>,
  b: Record<string, boolean>,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (Boolean(a[key]) !== Boolean(b[key])) return false;
  }
  return true;
}

/**
 * 依據結構化電路求解結果（solveWiring 診斷碼、extractIoMapping 拓樸、analyzeWireColors、
 * runComplianceChecks）將 10 項外部接線審核精確分流為 pass / pending / error，
 * 避免過度依賴純中文字串比對。
 */
export function classifyWiringAuditResult(
  auditResult: WiringStageValidationResult,
  netlist: Netlist,
  liveIoMapping: IoMappingReport,
  allowPlcInternalDc24v: boolean,
  q6PlcInputType: 'PNP' | 'NPN' = 'PNP',
): AuditPresentationSummary {
  const coreDef = getQuestionCore(auditResult.questionId);
  const spec = coreDef.wiringSpec;
  const powerSpec = spec.powerSpec;

  // 邊界防呆 #1：嚴格依 questionId 分離各題正常待機輸入向量（絕不覆蓋 Q1 CB2=true）
  const normalInputs: Record<string, boolean> =
    auditResult.questionId === 'q6'
      ? {
          NFB: true,
          COS_1: false,
          COS_2: false,
          PB1: false,
          PB2: false,
          PB3: false,
          PB4: false,
          PB5: false,
          PB6: false,
          EMS: false,
          SMC_OL: false,
          INV_OL: false,
          SMC_BYPASS: false,
          PXS1: false,
          PXS2: false,
          PXS3: false,
          PXS4: false,
          PXS5: false,
          PXS6: false,
          MC1: false,
          MC2: false,
        }
      : auditResult.questionId === 'q5'
      ? {
          NFB: true,
          COS: false,
          PB1: false,
          PB2: false,
          PB3: false,
          LS1: false,
          LS2: false,
          PH: false,
          TH: false,
          CB1: false,
          CB2: false,
          MC1: false,
          MC2: false,
        }
      : auditResult.questionId === 'q4'
      ? {
          NFB: true,
          LT1: true,
          LT2: true,
          LT3: true,
          COS4_1: true,
          COS4_2: false,
          COS5: true,
          PB1: false,
          PB2: false,
          PB3: false,
          PB4: false,
          EMS: false,
          TH: false,
          MC1: false,
          MC2: false,
        }
      : auditResult.questionId === 'q3'
        ? {
            NFB: true,
            EMS: false,
            COS1_1: false,
            COS1_2: true,
            COS2_1: false,
            COS2_2: false,
            DOG: false,
            LSL: false,
            LSR: false,
            RDY: true,
            MC1: false,
          }
        : auditResult.questionId === 'q2'
          ? {
              NFB: true,
              CB1: false,
              CB2: false,
              LS1D: false,
              LS1U: false,
              COS2: true,
              EMS: false,
              TH1: false,
              TH2: false,
              MC1: false,
              MC2: false,
            }
          : {
              NFB: true,
              CB1: false,
              CB2: true,
              PB1: false,
              PB2: false,
              PB6: false,
              EMO: false,
              EMS: false,
              COS: false,
              TH1: false,
              TH2: false,
              TH3: false,
              SR: true,
              MC1: false,
              MC2: false,
              MC3: false,
            };
  const actuatedInputs: Record<string, boolean> =
    auditResult.questionId === 'q6'
      ? {
          ...normalInputs,
          COS_1: true,
          COS_2: true,
          PB1: true,
          PB2: true,
          PB3: true,
          PB4: true,
          PB5: true,
          PB6: true,
          EMS: true,
          SMC_OL: true,
          INV_OL: true,
          SMC_BYPASS: true,
          PXS1: true,
          PXS2: true,
          PXS3: true,
          PXS4: true,
          PXS5: true,
          PXS6: true,
        }
      : auditResult.questionId === 'q5'
      ? {
          ...normalInputs,
          COS: true,
          PB1: true,
          PB2: true,
          PB3: true,
          LS1: true,
          LS2: true,
          PH: true,
          TH: true,
        }
      : auditResult.questionId === 'q4'
      ? {
          ...normalInputs,
          LT1: false,
          LT2: false,
          LT3: false,
          COS4_1: false,
          COS4_2: true,
          COS5: false,
          PB1: true,
          PB2: true,
          PB3: true,
          PB4: true,
          EMS: true,
          TH: true,
        }
      : auditResult.questionId === 'q3'
        ? {
            ...normalInputs,
            EMS: true,
            COS1_1: true,
            COS1_2: false,
            COS2_1: true,
            COS2_2: true,
            DOG: true,
            LSL: true,
            LSR: true,
            RDY: false,
          }
        : auditResult.questionId === 'q2'
          ? {
              ...normalInputs,
              LS1D: true,
              LS1U: true,
              COS2: false,
              EMS: true,
              TH1: true,
              TH2: true,
              MC1: true,
              MC2: true,
            }
          : {
              ...normalInputs,
              PB1: true,
              PB2: true,
              COS: true,
              TH1: true,
              TH2: true,
              TH3: true,
              SR: true,
              MC1: true,
              MC2: true,
              MC3: true,
            };
  const allOutAddrs: string[] = [];
  const allYTrue: Record<string, boolean> = {};
  for (const node of netlist.nodes) {
    if (node.type === 'PLC_OUT' && node.address !== undefined) {
      if (!allOutAddrs.includes(node.address)) allOutAddrs.push(node.address);
      allYTrue[node.address] = true;
    }
  }

  // 1. 結構化求解診斷（短路／AC-DC 混接／雙 DC 衝突／極性衝突）
  const idleSolve = solveWiring(netlist, normalInputs, {});
  const activeSolve = solveWiring(netlist, actuatedInputs, allYTrue);
  const q6ProxMismatchXNodeIds = new Set<string>();
  if (auditResult.questionId === 'q6') {
    const mismatchedAddrs = new Set<string>(
      Object.values(idleSolve.proxChannel?.sensors ?? {})
        .filter((s) => !s.polarityMatchesSs && s.outInputAddress !== null)
        .map((s) => s.outInputAddress!),
    );
    if (mismatchedAddrs.size > 0) {
      for (const node of netlist.nodes) {
        if (node.type === 'PLC_IN' && node.address !== undefined && mismatchedAddrs.has(node.address)) {
          q6ProxMismatchXNodeIds.add(node.id);
        }
      }
    }
  }
  const hasCriticalDiag =
    idleSolve.shortCircuit ||
    activeSolve.shortCircuit ||
    [...idleSolve.diagnostics, ...activeSolve.diagnostics].some((d) => {
      if (!CRITICAL_SOLVER_CODES.has(d.code)) return false;
      if (
        auditResult.questionId === 'q6' &&
        d.code === 'POLARITY_MISMATCH' &&
        q6ProxMismatchXNodeIds.size > 0 &&
        d.involvedNodeIds?.some((id) => q6ProxMismatchXNodeIds.has(id)) === true
      ) {
        return false;
      }
      return true;
    });

  // 2. 結構化線色違規診斷
  const colorDiags = hasCriticalDiag
    ? []
    : analyzeWireColors(netlist, { requireExplicitColor: true });
  const hasColorMismatch = colorDiags.some((d) => d.code === 'WIRE_COLOR_MISMATCH');

  // 3. 結構化電源／極性違規旗標
  const internalDcViolation =
    !allowPlcInternalDc24v && liveIoMapping.usesPlcInternalDc24v;
  const srPolarityViolation = liveIoMapping.srPolarityReversed;
  const srWrongSourceViolation =
    powerSpec.requiresExternalPsu &&
    powerSpec.requiresSrDcPower &&
    liveIoMapping.srDcPowered &&
    !liveIoMapping.srPoweredByPsu;
  const hmiPolarityViolation = liveIoMapping.hmiPolarityReversed;
  const hmiWrongSourceViolation =
    powerSpec.requiresExternalPsu &&
    powerSpec.requiresHmiDcPower === true &&
    liveIoMapping.hmiDcPowered &&
    !liveIoMapping.hmiPoweredByPsu;
  const ssPolarityConflict = liveIoMapping.polarity === 'CONFLICT';

  // 4. 結構化輸入共用衝突 & 安全合規違規（區分「未接線」vs「實質接錯 NO 或直連 EMO」）
  const canProbeInputs =
    !hasCriticalDiag &&
    liveIoMapping.plcAcPowered &&
    (!powerSpec.requiresExternalPsu || liveIoMapping.psuAcPowered) &&
    !internalDcViolation &&
    (!powerSpec.requiresSrDcPower ||
      (liveIoMapping.srDcPowered &&
        (!powerSpec.requiresExternalPsu || liveIoMapping.srPoweredByPsu) &&
        !srPolarityViolation)) &&
    (liveIoMapping.polarity === 'SINK' || liveIoMapping.polarity === 'SOURCE');

  const q4DswStatic =
    auditResult.questionId === 'q4' ? inspectQ4DswStaticWiring(netlist) : null;
  const fieldInputXSet = new Set<string>();

  let hasSharedInputConflict = false;
  let hasInputComplianceError = false;
  if (canProbeInputs) {
    if (auditResult.questionId === 'q6') {
      // Q6：SMC_OL 與 INV_OL 合法允許雙 1b 串聯共用單一 X（視為同一群組 OL(SMC/INV)），
      // 且將選配 SMC_BYPASS 納入單點撞點與多點連動偵測
      const xOwnerSets = new Map<string, Set<string>>();
      const addOwner = (xKey: string, owner: string): void => {
        fieldInputXSet.add(xKey);
        const set = xOwnerSets.get(xKey) ?? new Set<string>();
        set.add(owner);
        xOwnerSets.set(xKey, set);
      };
      const probeQ6Changed = (compId: string): string[] => {
        const offRes = solveWiring(netlist, { ...normalInputs, [compId]: false }, {});
        const onRes = solveWiring(netlist, { ...normalInputs, [compId]: true }, {});
        const changed: string[] = [];
        for (const xKey of new Set([
          ...Object.keys(offRes.plcInputs),
          ...Object.keys(onRes.plcInputs),
        ])) {
          if (Boolean(offRes.plcInputs[xKey]) !== Boolean(onRes.plcInputs[xKey])) {
            changed.push(xKey);
          }
        }
        return changed;
      };

      const singleOwnerInputs = [
        'COS_1',
        'COS_2',
        'PB1',
        'PB2',
        'PB3',
        'PB4',
        'PB5',
        'PB6',
        'PXS1',
        'PXS2',
        'PXS3',
        'PXS4',
        'PXS5',
        'PXS6',
      ] as const;
      for (const compId of singleOwnerInputs) {
        for (const xKey of probeQ6Changed(compId)) {
          addOwner(xKey, compId);
        }
      }

      for (const olId of ['SMC_OL', 'INV_OL'] as const) {
        for (const xKey of probeQ6Changed(olId)) {
          addOwner(xKey, 'OL(SMC/INV)');
        }
      }

      const bypassChanged = probeQ6Changed('SMC_BYPASS');
      let bypassMultiX = false;
      if (bypassChanged.length > 1) {
        bypassMultiX = true;
      }
      for (const xKey of bypassChanged) {
        addOwner(xKey, 'SMC_BYPASS');
      }

      hasSharedInputConflict =
        bypassMultiX || Array.from(xOwnerSets.values()).some((set) => set.size > 1);
    } else {
      const xOwners = new Map<string, number>();
      const inputsToProbe =
        auditResult.questionId === 'q3'
          ? ['COS1_1', 'COS1_2', 'COS2_1', 'COS2_2', 'DOG', 'LSL', 'LSR', 'RDY', 'EMS']
          : auditResult.questionId === 'q4'
            ? ['LT1', 'LT2', 'LT3', 'COS4_1', 'COS4_2', 'COS5', 'PB1', 'PB2', 'PB3', 'PB4', 'TH']
            : spec.requiredInputs;

      if (auditResult.questionId === 'q3') {
        // Q3 C253 高速計數器保留 X3 (MPG_A) / X4 (MPG_B)
        xOwners.set('X3', 1);
        xOwners.set('X4', 1);
      } else if (auditResult.questionId === 'q4' && q4DswStatic !== null) {
        // Q4 已接入 PLC 之 DSW 資料線 X 端子（含半接線與非連續情況，確保與現場開關撞點即刻標紅）
        for (const xAddr of q4DswStatic.wiredBitXSet) {
          xOwners.set(xAddr, (xOwners.get(xAddr) ?? 0) + 1);
        }
      }

      for (const compId of inputsToProbe) {
        const offRes = solveWiring(netlist, { ...normalInputs, [compId]: false }, {});
        const onRes = solveWiring(netlist, { ...normalInputs, [compId]: true }, {});
        for (const xKey of new Set([
          ...Object.keys(offRes.plcInputs),
          ...Object.keys(onRes.plcInputs),
        ])) {
          if (Boolean(offRes.plcInputs[xKey]) !== Boolean(onRes.plcInputs[xKey])) {
            fieldInputXSet.add(xKey);
            xOwners.set(xKey, (xOwners.get(xKey) ?? 0) + 1);
          }
        }
      }
      hasSharedInputConflict = Array.from(xOwners.values()).some((cnt) => cnt > 1);
    }

    const compChecks = runComplianceChecks(netlist, {
      emoForbiddenDirectIds: spec.emoForbiddenDirectIds,
      failSafeNcComponents: spec.failSafeNcComponents,
    });
    for (const f of compChecks.failures) {
      if (f.failCode === 'ERR_EMO_DIRECT_TO_PLC') {
        hasInputComplianceError = true;
        break;
      }
      if (f.failCode === 'ERR_TH_NOT_FAILSAFE_NC') {
        // 僅當該 TH 確實已接入 PLC（正常 vs 跳脫會改變 X）卻誤接為 NO 時才算 error；未接線屬 pending
        const compId = f.failedComponent;
        const nRes = solveWiring(netlist, { ...normalInputs, [compId]: false }, {});
        const tRes = solveWiring(netlist, { ...normalInputs, [compId]: true }, {});
        if (!recordsEqual(nRes.plcInputs, tRes.plcInputs)) {
          hasInputComplianceError = true;
          break;
        }
      }
    }
  } else {
    // 即使前置電源未完，若 EMO 已違規直連 PLC 仍透過結構化合規檢查即刻標紅
    const emoOnly = runComplianceChecks(netlist, {
      emoForbiddenDirectIds: spec.emoForbiddenDirectIds,
    });
    if (emoOnly.failures.some((f) => f.failCode === 'ERR_EMO_DIRECT_TO_PLC')) {
      hasInputComplianceError = true;
    }
  }

  // 5. 結構化輸出負載違規（常時通電 / 共用 Y / COM 交直流不匹配 / PL1–3 未串 MC / SR 未切斷 MC）
  const canProbeOutputs =
    !hasCriticalDiag &&
    liveIoMapping.plcAcPowered &&
    (!powerSpec.requiresExternalPsu || liveIoMapping.psuAcPowered) &&
    !internalDcViolation &&
    (!powerSpec.requiresSrDcPower ||
      (liveIoMapping.srDcPowered &&
        (!powerSpec.requiresExternalPsu || liveIoMapping.srPoweredByPsu) &&
        !srPolarityViolation));

  let hasLoadStructuralError = false;
  let hasPlDirectDriveError = false;
  let hasSrCutoffStructuralError = false;
  let hasSeriesBreakerError = false;

  if (canProbeOutputs) {
    const loadDrivers = new Map<string, string[]>();
    for (const load of spec.requiredLoads) loadDrivers.set(load, []);

    let stuckOn = false;
    let sharedY = false;
    let domainMismatch = false;
    const comDomains = new Map<string, Set<'AC' | 'DC'>>();

    if (auditResult.questionId === 'q5') {
      // Q5 具 §6.2 外部常閉硬體互鎖（MC1↔MC2b、MC2↔MC1b）：
      // 比照 q5-wiring.ts 之 probeInputForLoad，每個負載僅採計其對應探測向量，
      // 避免雙 MC 同時 true 互鎖切斷或輔助接點導通時誤判常時通電
      const vBase: Record<string, boolean> = { ...normalInputs, MC1: false, MC2: false };
      const vMc1: Record<string, boolean> = { ...normalInputs, MC1: true, MC2: false };
      const vMc2: Record<string, boolean> = { ...normalInputs, MC1: false, MC2: true };

      const solvePerVector = (vec: Record<string, boolean>) => {
        const idle = solveWiring(netlist, vec, {});
        const byY = new Map<string, ReturnType<typeof solveWiring>>();
        for (const yAddr of allOutAddrs) {
          byY.set(yAddr, solveWiring(netlist, vec, { [yAddr]: true }));
        }
        return { idle, byY };
      };

      const probed = {
        base: solvePerVector(vBase),
        mc1: solvePerVector(vMc1),
        mc2: solvePerVector(vMc2),
      };
      const yToDrivenLoads = new Map<string, Set<string>>();

      for (const load of spec.requiredLoads) {
        const vectors =
          load === 'PL1'
            ? [probed.mc1, probed.base]
            : load === 'PL2'
              ? [probed.mc2, probed.base]
              : [probed.base];
        const driverYSet = new Set<string>();

        for (const p of vectors) {
          if (p.idle.plantLoads[load] === true) {
            stuckOn = true;
          }
          for (const yAddr of allOutAddrs) {
            const singleRes = p.byY.get(yAddr)!;
            if (singleRes.plantLoads[load] === true && p.idle.plantLoads[load] !== true) {
              driverYSet.add(yAddr);
              const drivenSet = yToDrivenLoads.get(yAddr) ?? new Set<string>();
              drivenSet.add(load);
              yToDrivenLoads.set(yAddr, drivenSet);
            }
          }
        }

        const yList = Array.from(driverYSet);
        loadDrivers.set(load, yList);
        const expected = powerSpec.loadPowerDomains[load] ?? 'AC';
        for (const yAddr of yList) {
          const mapped = liveIoMapping.outputs.find((o) => o.address === yAddr);
          if (mapped !== undefined) {
            const s = comDomains.get(mapped.comGroup) ?? new Set<'AC' | 'DC'>();
            s.add(expected);
            comDomains.set(mapped.comGroup, s);
            if (mapped.powerDomain !== expected) domainMismatch = true;
          }
        }
      }

      sharedY = Array.from(yToDrivenLoads.values()).some((set) => set.size > 1);
      for (const s of comDomains.values()) {
        if (s.size > 1) domainMismatch = true;
      }
    } else {
      const loadProbeInputs: Record<string, boolean> = {
        ...normalInputs,
        SR: true,
        MC1: true,
        MC2: true,
        MC3: true,
      };
      const loadsIdle = solveWiring(netlist, loadProbeInputs, {});
      stuckOn = spec.requiredLoads.some((l) => loadsIdle.plantLoads[l] === true);

      const yDrivenCount = new Map<string, number>();
      for (const yAddr of allOutAddrs) {
        const res = solveWiring(netlist, loadProbeInputs, { [yAddr]: true });
        let countHere = 0;
        for (const load of spec.requiredLoads) {
          if (res.plantLoads[load] === true && loadsIdle.plantLoads[load] !== true) {
            loadDrivers.get(load)!.push(yAddr);
            countHere += 1;
          }
        }
        if (countHere > 1) yDrivenCount.set(yAddr, countHere);
      }

      sharedY = yDrivenCount.size > 0;
      for (const load of spec.requiredLoads) {
        const yList = loadDrivers.get(load) ?? [];
        if (yList.length === 0) continue;
        const mapped = liveIoMapping.outputs.find((o) => o.address === yList[0]);
        if (mapped !== undefined) {
          // Q6 緩啟動器輔助電驛 SMC_START (R) 依官方規格同時容許 AC 220V 與 DC 24V 雙電源域
          if (auditResult.questionId === 'q6' && load === 'SMC_START') {
            if (mapped.powerDomain === 'NONE') {
              domainMismatch = true;
            } else {
              const s = comDomains.get(mapped.comGroup) ?? new Set<'AC' | 'DC'>();
              s.add(mapped.powerDomain);
              comDomains.set(mapped.comGroup, s);
            }
            continue;
          }
          const expected = powerSpec.loadPowerDomains[load] ?? 'AC';
          const s = comDomains.get(mapped.comGroup) ?? new Set<'AC' | 'DC'>();
          s.add(expected);
          comDomains.set(mapped.comGroup, s);
          if (mapped.powerDomain !== expected) domainMismatch = true;
        }
      }
      for (const s of comDomains.values()) {
        if (s.size > 1) domainMismatch = true;
      }
    }

    hasLoadStructuralError = stuckOn || sharedY || domainMismatch;

    // §4.1 PL1–PL3 未串接 MC 常開輔點（MC=OFF 時仍能點亮 = 實質違規；單純未接線亮不起來 = pending）
    for (const pair of spec.plMcPairs) {
      const probe = solveWiring(
        netlist,
        {
          ...normalInputs,
          SR: true,
          MC1: true,
          MC2: true,
          MC3: true,
          [pair.contactorId]: false,
        },
        allYTrue,
      );
      if (probe.plantLoads[pair.lampId] === true) {
        hasPlDirectDriveError = true;
        break;
      }
    }

    // SR 硬體切斷：SR=OFF 時馬達仍受電 = error；或已接妥的警報燈在 SR=OFF 時被誤切斷 = error
    if (powerSpec.requiresSrDcPower) {
      const srOffProbe = solveWiring(
        netlist,
        { ...normalInputs, SR: false, MC1: false, MC2: false, MC3: false },
        allYTrue,
      );
      const motorsNotCut = spec.motorLoads.some((m) => srOffProbe.plantLoads[m] === true);
      const wiredAlarmsWronglyCut = spec.alarmLoadsKeepAliveOnSrOff.some((a) => {
        const isWiredUnderSrOn = (loadDrivers.get(a)?.length ?? 0) > 0;
        return isWiredUnderSrOn && srOffProbe.plantLoads[a] !== true;
      });
      hasSrCutoffStructuralError = motorsNotCut || wiredAlarmsWronglyCut;
    }

    // 第 2 題串聯測試斷路器（CB1→MC1 / CB2→MC2）：若斷路器跳開時對應 MC 仍得電屬實質錯誤；未接線屬待辦
    if (spec.seriesBreakerLoads !== undefined && spec.seriesBreakerLoads.length > 0) {
      for (const pair of spec.seriesBreakerLoads) {
        const trippedProbe = solveWiring(
          netlist,
          { ...normalInputs, [pair.breakerId]: true },
          allYTrue,
        );
        if (trippedProbe.plantLoads[pair.loadId] === true) {
          hasSeriesBreakerError = true;
          break;
        }
      }
    }
  }

  // 5.5 第 3 題專屬結構化錯誤旗標（區分「未接完待辦」與「接錯模式／接錯極性／佔用 X5」）
  const scIdle = idleSolve.servoChannel;
  const q3ComWrongDomain = liveIoMapping.comGroups.some(
    (g) =>
      g.powerSource !== 'NONE' &&
      g.powerSource !== 'PSU_DC_GND' &&
      g.powerSource !== 'POWER_GND',
  );
  const q3WrongSinkPolarity =
    liveIoMapping.polarity === 'SOURCE' || liveIoMapping.polarity === 'CONFLICT';
  const q3SensorWrongMode =
    scIdle !== undefined &&
    ((scIdle.sensorModes.DOG !== undefined &&
      scIdle.sensorModes.DOG !== 'UNPOWERED' &&
      scIdle.sensorModes.DOG !== 'DARK_ON_NO') ||
      (scIdle.sensorModes.LSL !== undefined &&
        scIdle.sensorModes.LSL !== 'UNPOWERED' &&
        scIdle.sensorModes.LSL !== 'LIGHT_ON_NC') ||
      (scIdle.sensorModes.LSR !== undefined &&
        scIdle.sensorModes.LSR !== 'UNPOWERED' &&
        scIdle.sensorModes.LSR !== 'LIGHT_ON_NC'));
  const q3Mc1OutEntry = liveIoMapping.outputs.find((o) => o.loadIds.includes('MC1'));
  const q3Mc1Error =
    idleSolve.plantLoads.MC1 === true ||
    (q3Mc1OutEntry !== undefined && q3Mc1OutEntry.powerDomain !== 'DC');
  let q3EmsWrongNo = false;
  if (auditResult.questionId === 'q3' && !hasCriticalDiag) {
    const emsNormal = solveWiring(netlist, { ...normalInputs, EMS: false }, {});
    const emsPressed = solveWiring(netlist, { ...normalInputs, EMS: true }, {});
    if (!recordsEqual(emsNormal.plcInputs, emsPressed.plcInputs)) {
      const emsComp = runComplianceChecks(netlist, {
        clauseLabel: '§9 其他規定',
        failSafeNcComponents: ['EMS'],
      });
      q3EmsWrongNo = emsComp.failures.length > 0;
    }
  }

  // 5.6 第 4 題專屬結構化錯誤旗標（區分「未接完待辦」與「RS-485 反接／混壓 COM 錯接／PB4・TH 誤接 a 接點」）
  const ccIdle = idleSolve.commChannel;
  const q4MixedComError =
    auditResult.questionId === 'q4' &&
    (ssPolarityConflict ||
      liveIoMapping.outputs.some((o) => {
        const isAcLoad = o.loadIds.some((l) =>
          ['BZ', 'PL1', 'PL2', 'PL3', 'MC1', 'MC2'].includes(l),
        );
        return isAcLoad && o.powerDomain !== 'AC' && o.powerDomain !== 'NONE';
      }) ||
      (ccIdle !== undefined &&
        ccIdle.dswStrobeStartY !== null &&
        !ccIdle.dswStrobeComValid &&
        ccIdle.dswStrobeComGroup !== null &&
        liveIoMapping.comGroups.some(
          (g) => g.comGroup === ccIdle.dswStrobeComGroup && g.powerSource !== 'NONE',
        )));
  const q4CommError =
    auditResult.questionId === 'q4' &&
    ccIdle !== undefined &&
    (ccIdle.modulePolarityReversed || ccIdle.polarityReversed || ccIdle.rs485Shorted);

  // Q4 4 位 BCD 指撥實質錯誤（非連續 X/Y、重複共用、與現場輸入／交流負載撞點、或選位 COM 接錯電源域／同極性）
  let q4DswError = false;
  if (auditResult.questionId === 'q4' && q4DswStatic !== null) {
    const dswHitsFieldInput = Array.from(q4DswStatic.wiredBitXSet).some((x) =>
      fieldInputXSet.has(x),
    );
    const dswHitsLoadOutput = liveIoMapping.outputs.some(
      (o) =>
        q4DswStatic.wiredDigYSet.has(o.address) &&
        o.loadIds.some((lid) => !lid.startsWith('DSW_DIG_')),
    );
    let dswStrobeComWrong = false;
    if (q4DswStatic.wiredDigComGroups.size > 0) {
      const touchedComs = liveIoMapping.comGroups.filter((g) =>
        q4DswStatic.wiredDigComGroups.has(g.comGroup),
      );
      for (const g of touchedComs) {
        if (g.powerSource === 'POWER_AC_L' || g.powerSource === 'POWER_AC_N') {
          dswStrobeComWrong = true;
          break;
        }
        if (
          liveIoMapping.polarity === 'SINK' &&
          (g.powerSource === 'POWER_POS' || g.powerSource === 'PSU_DC_POS')
        ) {
          dswStrobeComWrong = true;
          break;
        }
        if (
          liveIoMapping.polarity === 'SOURCE' &&
          (g.powerSource === 'POWER_GND' || g.powerSource === 'PSU_DC_GND')
        ) {
          dswStrobeComWrong = true;
          break;
        }
      }
      if (
        !dswStrobeComWrong &&
        ccIdle !== undefined &&
        ccIdle.dswStrobeStartY !== null &&
        !ccIdle.dswStrobeComValid &&
        (liveIoMapping.polarity === 'SINK' || liveIoMapping.polarity === 'SOURCE') &&
        touchedComs.length > 0 &&
        touchedComs.every((g) => g.powerSource !== 'NONE')
      ) {
        // COM 已有供電但仍不通過（例如錯跨 PLC 內部 DC 域與外掛 PSU 域）
        dswStrobeComWrong = true;
      }
    }
    q4DswError =
      q4DswStatic.hasStaticError ||
      dswHitsFieldInput ||
      dswHitsLoadOutput ||
      dswStrobeComWrong;
  }
  let q4FailSafeError = false;
  if (auditResult.questionId === 'q4' && !hasCriticalDiag) {
    for (const compId of ['PB4', 'TH'] as const) {
      const nRes = solveWiring(netlist, { ...normalInputs, [compId]: false }, {});
      const tRes = solveWiring(netlist, { ...normalInputs, [compId]: true }, {});
      if (!recordsEqual(nRes.plcInputs, tRes.plcInputs)) {
        const cCheck = runComplianceChecks(netlist, {
          clauseLabel: '§2 其它規定',
          failSafeNcComponents: [compId],
        });
        if (cCheck.failures.length > 0) {
          q4FailSafeError = true;
          break;
        }
      }
    }
  }

  // 5.7 第 5 題專屬結構化錯誤旗標（區分「空白／未接完待辦」與「TH 誤接 NO / PL 直驅 / 缺互鎖 / CB 未串聯」）
  let q5ThWrongNo = false;
  let q5PlViaMcError = false;
  let q5McInterlockError = false;
  let q5SeriesBreakerError = false;
  let q5AcLoadError = false;
  if (auditResult.questionId === 'q5' && !hasCriticalDiag) {
    if (canProbeInputs) {
      const thNormal = solveWiring(netlist, { ...normalInputs, TH: false }, {});
      const thTripped = solveWiring(netlist, { ...normalInputs, TH: true }, {});
      if (!recordsEqual(thNormal.plcInputs, thTripped.plcInputs)) {
        const thCheck = runComplianceChecks(netlist, {
          clauseLabel: '§6 其它規定',
          failSafeNcComponents: ['TH'],
        });
        q5ThWrongNo = thCheck.failures.length > 0;
      }
    }
    if (canProbeOutputs) {
      // PL1/PL2 是否由 PLC 直接旁路點亮（各自獨立判斷已接線狀態，避免只接妥 PL1 未接 PL2 時誤亮紅燈）
      const plDirectComp = runComplianceChecks(netlist, {
        clauseLabel: '§6 其它規定',
        plMcViaContactsPairs: [
          { lampId: 'PL1', contactorId: 'MC1' },
          { lampId: 'PL2', contactorId: 'MC2' },
        ],
      });
      const pl1Wired =
        solveWiring(netlist, { ...normalInputs, MC1: true }, allYTrue).plantLoads.PL1 === true ||
        solveWiring(netlist, { ...normalInputs, MC1: false }, allYTrue).plantLoads.PL1 === true;
      const pl2Wired =
        solveWiring(netlist, { ...normalInputs, MC2: true }, allYTrue).plantLoads.PL2 === true ||
        solveWiring(netlist, { ...normalInputs, MC2: false }, allYTrue).plantLoads.PL2 === true;
      const pl1DirectErr =
        pl1Wired &&
        plDirectComp.failures.some(
          (f) => f.failCode === 'ERR_PL_DIRECT_PLC_DRIVE' && f.failedComponent === 'PL1',
        );
      const pl2DirectErr =
        pl2Wired &&
        plDirectComp.failures.some(
          (f) => f.failCode === 'ERR_PL_DIRECT_PLC_DRIVE' && f.failedComponent === 'PL2',
        );
      q5PlViaMcError = pl1DirectErr || pl2DirectErr;

      // MC1/MC2 外部互鎖錯誤：對向吸合時該 MC 仍得電（未接線時不得電，屬 pending）
      const mc1WhenMc2On = solveWiring(
        netlist,
        { ...normalInputs, MC1: false, MC2: true },
        allYTrue,
      ).plantLoads.MC1 === true;
      const mc2WhenMc1On = solveWiring(
        netlist,
        { ...normalInputs, MC1: true, MC2: false },
        allYTrue,
      ).plantLoads.MC2 === true;
      q5McInterlockError = mc1WhenMc2On || mc2WhenMc1On;

      // CB1/CB2 串聯錯誤：斷路器跳開（actuated=true）時對應 MC 仍得電
      const cb1TrippedMc1On = solveWiring(
        netlist,
        { ...normalInputs, CB1: true, MC1: false, MC2: false },
        allYTrue,
      ).plantLoads.MC1 === true;
      const cb2TrippedMc2On = solveWiring(
        netlist,
        { ...normalInputs, CB2: true, MC1: false, MC2: false },
        allYTrue,
      ).plantLoads.MC2 === true;
      q5SeriesBreakerError = cb1TrippedMc1On || cb2TrippedMc2On;

      // Q5 負載常時通電或 COM 錯電源域
      const q5IdleOff = solveWiring(netlist, normalInputs, {});
      const q5StuckOn = spec.requiredLoads.some((l) => q5IdleOff.plantLoads[l] === true);
      const q5WrongDomain = liveIoMapping.outputs.some(
        (o) =>
          o.loadIds.some((l) => spec.requiredLoads.includes(l)) &&
          o.powerDomain !== 'AC' &&
          o.powerDomain !== 'NONE',
      );
      q5AcLoadError = q5StuckOn || q5WrongDomain || hasLoadStructuralError;
    }
  }

  // 5.9 第 6 題專屬結構化三態判定（PNP/NPN 極性、3 線近接、EMS/OL 1b、AC 負載與 INV 乾接點隔離）
  let q6SsPolarityError = false;
  let q6ProxWiringError = false;
  let q6EmsWrongNo = false;
  let q6OlWrongNo = false;
  let q6AcLoadsError = false;
  let q6DriveSignalsError = false;

  if (auditResult.questionId === 'q6') {
    const expectedPolarity = q6PlcInputType === 'PNP' ? 'SOURCE' : 'SINK';
    // 細節 #2：S/S 尚未接線（UNWIRED）屬中性待辦 pending；極性與所選 PNP/NPN 相反或衝突則為實質紅錯 error
    q6SsPolarityError =
      liveIoMapping.polarity === 'CONFLICT' ||
      (liveIoMapping.polarity !== 'UNWIRED' && liveIoMapping.polarity !== expectedPolarity);

    const allDiags = [...idleSolve.diagnostics, ...activeSolve.diagnostics];
    const hasProxErrorDiag = allDiags.some(
      (d) => d.code === 'PROX_POWER_REVERSED' || d.code === 'PROX_POLARITY_MISMATCH',
    );
    const proxSensors = Object.values(idleSolve.proxChannel?.sensors ?? {});
    const anySensorReversedOrMismatch = proxSensors.some(
      (s) =>
        s.powerState === 'REVERSED' ||
        (s.outInputAddress !== null && (!s.polarityMatchesSs || s.polarity !== q6PlcInputType)),
    );
    const pxsAddrs = proxSensors
      .map((s) => s.outInputAddress)
      .filter((a): a is string => a !== null);
    const hasDuplicatePxsAddr = new Set(pxsAddrs).size !== pxsAddrs.length;
    q6ProxWiringError =
      hasProxErrorDiag || anySensorReversedOrMismatch || hasDuplicatePxsAddr;

    if (!hasCriticalDiag) {
      // PB6 (EMS) 誤接為 1a 常開接點（已接線且按下才通電）
      const pb6Wired = liveIoMapping.inputs.some((i) =>
        i.contacts.some((c) => c.componentId === 'PB6'),
      );
      if (pb6Wired) {
        const emsComp = runComplianceChecks(netlist, {
          failSafeNcComponents: ['PB6'],
        });
        q6EmsWrongNo = emsComp.failures.length > 0;
      }

      // SMC_OL / INV_OL 任一已接線卻誤接為 1a 常開接點
      const smcOlWired = liveIoMapping.inputs.some((i) =>
        i.contacts.some((c) => c.componentId === 'SMC_OL'),
      );
      const invOlWired = liveIoMapping.inputs.some((i) =>
        i.contacts.some((c) => c.componentId === 'INV_OL'),
      );
      const olToCheck: string[] = [];
      if (smcOlWired) olToCheck.push('SMC_OL');
      if (invOlWired) olToCheck.push('INV_OL');
      if (olToCheck.length > 0) {
        const olComp = runComplianceChecks(netlist, {
          failSafeNcComponents: olToCheck,
        });
        q6OlWrongNo = olComp.failures.length > 0;
      }

      // Q6 9 項 AC 負載常時通電或錯接非 AC 域
      const q6AcLoads = ['BZ', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'MC1', 'MC2'];
      const q6StuckOn = q6AcLoads.some((l) => idleSolve.plantLoads[l] === true);
      const q6WrongAcDomain = liveIoMapping.outputs.some(
        (o) =>
          o.loadIds.some((l) => q6AcLoads.includes(l)) &&
          o.powerDomain !== 'AC' &&
          o.powerDomain !== 'NONE',
      );
      q6AcLoadsError = q6StuckOn || q6WrongAcDomain || hasLoadStructuralError;

      // #9 驅動器控制訊號（SMC_START / INV_FWD / INV_SPS）實質錯誤判定：
      // 1) INV_FWD / INV_SPS 誤接 AC 域或與 AC 負載共用 COM
      // 2) 常時導通（idle 時已 ON）
      // 3) 彼此共用同一 Y 輸出點或與 AC 負載撞 Y 點
      // 4) SMC_START 已接入某 PLC 輸出端子但其所屬 COM 未供電（powerDomain === 'NONE'）
      const q6DriveLoads = ['SMC_START', 'INV_FWD', 'INV_SPS'] as const;
      const q6AllTrackedLoads = [...q6AcLoads, ...q6DriveLoads];
      const q6AcComSet = new Set<string>();
      for (const o of liveIoMapping.outputs) {
        if (o.loadIds.some((l) => q6AcLoads.includes(l)) && o.powerDomain === 'AC') {
          q6AcComSet.add(o.comGroup);
        }
      }

      const invWrongAc = liveIoMapping.outputs.some(
        (o) =>
          (o.loadIds.includes('INV_FWD') || o.loadIds.includes('INV_SPS')) &&
          (o.powerDomain === 'AC' || q6AcComSet.has(o.comGroup)),
      );
      const driveStuckOn =
        idleSolve.plantLoads.SMC_START === true ||
        idleSolve.plantLoads.INV_FWD === true ||
        idleSolve.plantLoads.INV_SPS === true;

      // 逐一單 Y 探測（比照 q6-wiring.ts #9）：檢查驅動器負載 Y 點撞點與 SMC_START 所屬 COM 供電狀態
      let driveSharedY = false;
      let smcComUnpowered = false;
      if (canProbeOutputs) {
        for (const yAddr of allOutAddrs) {
          const singleRes = solveWiring(netlist, normalInputs, { [yAddr]: true });
          const drivenHere = q6AllTrackedLoads.filter(
            (l) => singleRes.plantLoads[l] === true && idleSolve.plantLoads[l] !== true,
          );
          if (
            drivenHere.length > 1 &&
            drivenHere.some((l) => (q6DriveLoads as readonly string[]).includes(l))
          ) {
            driveSharedY = true;
          }
          if (singleRes.plantLoads.SMC_START === true) {
            const mapped = liveIoMapping.outputs.find((o) => o.address === yAddr);
            if (mapped !== undefined && mapped.powerDomain === 'NONE') {
              smcComUnpowered = true;
            }
          }
        }
      }

      // 亦檢查靜態拓樸：若 SMC_START 的 A/B 任一腳已接至 PLC_OUT 且另一腳已接至電源回線，但該 Y 所屬 COM powerDomain === 'NONE'，屬實質錯接
      if (!smcComUnpowered) {
        const smcPinIds = netlist.nodes
          .filter((n) => n.type === 'LOAD_PIN' && n.componentId === 'SMC_START')
          .map((n) => n.id);
        if (smcPinIds.length >= 2) {
          const adj = new Map<string, string[]>();
          for (const e of netlist.edges) {
            const a = adj.get(e.from) ?? [];
            a.push(e.to);
            adj.set(e.from, a);
            const b = adj.get(e.to) ?? [];
            b.push(e.from);
            adj.set(e.to, b);
          }
          const reachFrom = (start: string): Set<string> => {
            const seen = new Set<string>([start]);
            const q = [start];
            let head = 0;
            while (head < q.length) {
              const cur = q[head++]!;
              for (const nxt of adj.get(cur) ?? []) {
                if (!seen.has(nxt)) {
                  seen.add(nxt);
                  q.push(nxt);
                }
              }
            }
            return seen;
          };
          const nodeById = new Map(netlist.nodes.map((n) => [n.id, n]));
          const comDomainMap = new Map(
            liveIoMapping.comGroups.map((g) => [g.comGroup, g]),
          );
          const pinReaches = smcPinIds.map((pid) => reachFrom(pid));
          const hasReturnRailOnOtherPin = (idx: number): boolean =>
            pinReaches.some((r, j) => {
              if (j === idx) return false;
              for (const id of r) {
                const nt = nodeById.get(id)?.type;
                if (
                  nt === 'POWER_AC_N' ||
                  nt === 'POWER_AC_L' ||
                  nt === 'PLC_AC_N' ||
                  nt === 'PLC_AC_L' ||
                  nt === 'POWER_GND' ||
                  nt === 'POWER_POS' ||
                  nt === 'PSU_DC_GND' ||
                  nt === 'PSU_DC_POS'
                ) {
                  return true;
                }
              }
              return false;
            });

          for (let idx = 0; idx < pinReaches.length; idx += 1) {
            if (!hasReturnRailOnOtherPin(idx)) continue;
            for (const id of pinReaches[idx]!) {
              const n = nodeById.get(id);
              if (n?.type === 'PLC_OUT' && n.comGroup !== undefined) {
                const cg = comDomainMap.get(n.comGroup);
                if (
                  cg !== undefined &&
                  (cg.powerDomain === 'NONE' || cg.powerSource === 'NONE')
                ) {
                  smcComUnpowered = true;
                  break;
                }
              }
            }
            if (smcComUnpowered) break;
          }
        }
      }

      // 靜態偵測 SMC_START / INV_FWD / INV_SPS 直接並聯於同一 PLC_OUT（即使其中一路尚未接回線也能即刻標紅）
      if (!driveSharedY) {
        const yToLoads = new Map<string, Set<string>>();
        for (const o of liveIoMapping.outputs) {
          if (o.loadIds.length > 1) {
            const hasDrive = o.loadIds.some((l) =>
              (q6DriveLoads as readonly string[]).includes(l),
            );
            if (hasDrive) {
              driveSharedY = true;
              break;
            }
          }
          for (const l of o.loadIds) {
            const s = yToLoads.get(o.address) ?? new Set<string>();
            s.add(l);
            yToLoads.set(o.address, s);
          }
        }
      }

      q6DriveSignalsError =
        invWrongAc || driveStuckOn || driveSharedY || smcComUnpowered;
    }
  }

  // 6. 逐項對映三態
  const classified: ClassifiedAuditCheck[] = auditResult.checks.map((item) => {
    if (item.passed) {
      return { item, severity: 'pass' };
    }

    let isError = false;
    switch (item.id) {
      case 'CHECK_NO_SHORT_OR_CONFLICT':
        isError = true;
        break;
      case 'CHECK_PLC_AND_PSU_POWER':
      case 'CHECK_POWER_SUPPLY':
      case 'CHECK_PLC_AC_POWER':
        isError = hasCriticalDiag || internalDcViolation;
        break;
      case 'CHECK_Q6_SS_POLARITY':
        isError = hasCriticalDiag || q6SsPolarityError;
        break;
      case 'CHECK_Q6_PXS_WIRING':
        isError = hasCriticalDiag || q6ProxWiringError;
        break;
      case 'CHECK_Q6_REQUIRED_INPUTS':
        isError = hasCriticalDiag || hasSharedInputConflict;
        break;
      case 'CHECK_Q6_EMS_FAILSAFE_NC':
        isError = hasCriticalDiag || q6EmsWrongNo;
        break;
      case 'CHECK_Q6_OL_FAILSAFE_NC':
        isError = hasCriticalDiag || q6OlWrongNo;
        break;
      case 'CHECK_Q6_AC_LOADS':
        isError = hasCriticalDiag || q6AcLoadsError;
        break;
      case 'CHECK_Q6_DRIVE_SIGNALS':
        isError = hasCriticalDiag || q6DriveSignalsError;
        break;
      case 'CHECK_Q5_REQUIRED_INPUTS':
        isError = hasCriticalDiag || hasSharedInputConflict;
        break;
      case 'CHECK_Q5_TH_FAILSAFE_NC':
        isError = hasCriticalDiag || q5ThWrongNo;
        break;
      case 'CHECK_Q5_AC_LOADS':
        isError = hasCriticalDiag || q5AcLoadError;
        break;
      case 'CHECK_Q5_PL_VIA_MC':
        isError = hasCriticalDiag || q5PlViaMcError;
        break;
      case 'CHECK_Q5_MC_INTERLOCK':
        isError = hasCriticalDiag || q5McInterlockError;
        break;
      case 'CHECK_Q5_SERIES_BREAKERS':
        isError = hasCriticalDiag || q5SeriesBreakerError;
        break;
      case 'CHECK_FX3U_MT_SINK_AND_HMI':
        isError =
          hasCriticalDiag ||
          q3WrongSinkPolarity ||
          q3ComWrongDomain ||
          hmiPolarityViolation;
        break;
      case 'CHECK_SERVO_CN1_LOOPS':
        isError = hasCriticalDiag || scIdle?.sonEnergized === true;
        break;
      case 'CHECK_Q3_MC1_DC_LOAD':
        isError = hasCriticalDiag || q3Mc1Error;
        break;
      case 'CHECK_PHOTOELECTRIC_SENSORS':
        isError = hasCriticalDiag || q3SensorWrongMode;
        break;
      case 'CHECK_Q3_EMS_NC':
        isError = hasCriticalDiag || q3EmsWrongNo;
        break;
      case 'CHECK_Q3_COS1_COS2':
        isError = hasCriticalDiag || hasSharedInputConflict;
        break;
      case 'CHECK_Q3_MPG_C253':
        isError = hasCriticalDiag || scIdle?.mpgX5Occupied === true;
        break;
      case 'CHECK_MIXED_COM_DOMAINS':
        isError = hasCriticalDiag || q4MixedComError;
        break;
      case 'CHECK_LOADCELL_RS485':
        isError = hasCriticalDiag || q4CommError;
        break;
      case 'CHECK_DSW_4DIGIT_BCD':
        isError = hasCriticalDiag || q4DswError;
        break;
      case 'CHECK_Q4_FAILSAFE_NC':
        isError = hasCriticalDiag || q4FailSafeError;
        break;
      case 'CHECK_Q4_FIELD_INPUTS':
        isError = hasCriticalDiag || hasSharedInputConflict;
        break;
      case 'CHECK_Q4_AC_LOADS':
        isError = hasCriticalDiag || hasLoadStructuralError;
        break;
      case 'CHECK_SR_DC_POWER':
        isError =
          hasCriticalDiag ||
          internalDcViolation ||
          srPolarityViolation ||
          srWrongSourceViolation;
        break;
      case 'CHECK_HMI_DC_POWER':
        isError =
          hasCriticalDiag ||
          hmiPolarityViolation ||
          hmiWrongSourceViolation;
        break;
      case 'CHECK_SS_POWER':
        isError = hasCriticalDiag || internalDcViolation || ssPolarityConflict;
        break;
      case 'CHECK_REQUIRED_INPUTS':
        isError = hasCriticalDiag || hasSharedInputConflict;
        break;
      case 'CHECK_INPUT_SAFETY_COMPLIANCE':
        isError = hasCriticalDiag || hasInputComplianceError;
        break;
      case 'CHECK_REQUIRED_LOADS':
        isError = hasCriticalDiag || hasLoadStructuralError;
        break;
      case 'CHECK_PL_MC_INTERLOCK':
        isError = hasCriticalDiag || hasPlDirectDriveError;
        break;
      case 'CHECK_SR_MOTOR_CUTOFF':
        isError = hasCriticalDiag || hasSrCutoffStructuralError;
        break;
      case 'CHECK_SERIES_BREAKER_CUTOFF':
        isError = hasCriticalDiag || hasSeriesBreakerError;
        break;
      case 'CHECK_WIRE_COLORS':
        isError = hasCriticalDiag || (netlist.edges.length > 0 && hasColorMismatch);
        break;
      default:
        isError = hasCriticalDiag;
        break;
    }

    return { item, severity: isError ? 'error' : 'pending' };
  });

  const passCount = classified.filter((c) => c.severity === 'pass').length;
  const errorCount = classified.filter((c) => c.severity === 'error').length;
  const pendingCount = classified.filter((c) => c.severity === 'pending').length;
  const overallState: 'pass' | 'pending' | 'error' =
    auditResult.passed ? 'pass' : errorCount > 0 ? 'error' : 'pending';

  return {
    checks: classified,
    passCount,
    pendingCount,
    errorCount,
    totalCount: classified.length,
    overallState,
  };
}
