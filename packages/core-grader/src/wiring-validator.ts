import {
  analyzeWireColors,
  extractIoMapping,
  solveWiring,
  type IoMappingReport,
  type Netlist,
} from '@laddernet/core-wiring';
import { runComplianceChecks } from './compliance.js';

export interface WiringStageCheckItem {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

export interface WiringStageValidationResult {
  questionId: string;
  passed: boolean;
  passedCount: number;
  totalCount: number;
  checks: WiringStageCheckItem[];
  ioMapping: IoMappingReport;
}

interface QuestionWiringSpec {
  requiredInputs: ReadonlyArray<string>;
  requiredLoads: ReadonlyArray<string>;
  motorLoads: ReadonlyArray<string>;
  alarmLoadsKeepAliveOnSrOff: ReadonlyArray<string>;
  plMcPairs: ReadonlyArray<{ lampId: string; contactorId: string }>;
  emoForbiddenDirectIds: string[];
  failSafeNcComponents: string[];
}

const Q1_WIRING_SPEC: QuestionWiringSpec = {
  requiredInputs: ['PB1', 'PB2', 'COS', 'TH1', 'TH2', 'TH3', 'SR'],
  requiredLoads: ['MC1', 'MC2', 'MC3', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'BZ'],
  motorLoads: ['MC1', 'MC2', 'MC3'],
  alarmLoadsKeepAliveOnSrOff: ['PL4', 'PL5', 'BZ'],
  plMcPairs: [
    { lampId: 'PL1', contactorId: 'MC1' },
    { lampId: 'PL2', contactorId: 'MC2' },
    { lampId: 'PL3', contactorId: 'MC3' },
  ],
  emoForbiddenDirectIds: ['PB6', 'EMO', 'EMS'],
  failSafeNcComponents: ['TH1', 'TH2', 'TH3'],
};

function getSpecForQuestion(questionId: string): QuestionWiringSpec {
  if (questionId === 'q1') return Q1_WIRING_SPEC;
  return Q1_WIRING_SPEC;
}

/**
 * 第 1 關外部接線確定性審核引擎（9 大項，純黑箱拓樸驗證，絕不綁定固定 X/Y 編號）：
 * - 支援自由指定 X/Y 位址、Sink/Source 極性、PB1/PB2/COS(3腳1或2)/SR 自由選接 NO 或 NC；
 * - 嚴格驗證交直流隔離、PLC L/N 交流受電、AC 220V 輸出迴路與直流藍線／交流黃線規範（含串聯中段導線）。
 */
export function validateWiringStage(
  netlist: Netlist,
  questionId = 'q1',
): WiringStageValidationResult {
  const spec = getSpecForQuestion(questionId);
  const ioMapping = extractIoMapping(netlist);
  const checks: WiringStageCheckItem[] = [];

  const allOutAddrs: string[] = [];
  const allYTrue: Record<string, boolean> = {};
  for (const node of netlist.nodes) {
    if (node.type === 'PLC_OUT' && node.address !== undefined) {
      if (!allOutAddrs.includes(node.address)) {
        allOutAddrs.push(node.address);
      }
      allYTrue[node.address] = true;
    }
  }

  const normalInputs: Record<string, boolean> = {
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

  const actuatedInputs: Record<string, boolean> = {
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

  // === 項目 1：無交直流短路、混接與極性／位址衝突 ===
  const idleSolve = solveWiring(netlist, normalInputs, {});
  const activeSolve = solveWiring(netlist, actuatedInputs, allYTrue);
  const criticalCodes = new Set([
    'SHORT_CIRCUIT',
    'AC_SHORT_CIRCUIT',
    'AC_DC_MIXED',
    'POLARITY_MISMATCH',
    'INVALID_ADDRESS',
  ]);
  const criticalDiags = [...idleSolve.diagnostics, ...activeSolve.diagnostics].filter((d) =>
    criticalCodes.has(d.code),
  );
  const hasShortOrConflict =
    idleSolve.shortCircuit || activeSolve.shortCircuit || criticalDiags.length > 0;

  checks.push({
    id: 'CHECK_NO_SHORT_OR_CONFLICT',
    title: '無交直流短路、混接與極性衝突',
    passed: !hasShortOrConflict,
    detail: hasShortOrConflict
      ? criticalDiags[0]?.message ?? '偵測到電源短路、交直流混接或極性衝突，請檢查導線'
      : 'DC 24V 與 AC 220V 雙電源域靜態及全動作探測皆無短路與混接',
  });

  // === 項目 2：PLC 交流電源受電（L / N 接入 AC 220V） ===
  const hasPlcAcTerminals =
    netlist.nodes.some((n) => n.type === 'PLC_AC_L') &&
    netlist.nodes.some((n) => n.type === 'PLC_AC_N');
  const plcAcPowered = !hasShortOrConflict && (!hasPlcAcTerminals || ioMapping.plcAcPowered);

  checks.push({
    id: 'CHECK_PLC_AC_POWER',
    title: 'PLC 交流電源受電（L / N 接 AC 220V）',
    passed: plcAcPowered,
    detail: hasShortOrConflict
      ? '請先排除短路或交直流混接'
      : plcAcPowered
        ? 'PLC 左側 L / N 端子已正確接入 AC 220V 電源座'
        : 'PLC 左側 L / N 尚未接入 AC 220V 電源座（請以交流黃線將左側 AC L / N 接至 PLC L / N）',
  });

  // === 項目 3：S/S 輸入共用端直流極性明確（Sink 或 Source） ===
  const ssValid = ioMapping.polarity === 'SINK' || ioMapping.polarity === 'SOURCE';
  checks.push({
    id: 'CHECK_SS_POWER',
    title: 'PLC 輸入共用端 S/S 直流電源接線',
    passed: !hasShortOrConflict && ssValid,
    detail: hasShortOrConflict
      ? '請先排除短路或交直流混接'
      : ssValid
        ? `已偵測：${ioMapping.polarityLabel}`
        : '尚未將 PLC 的 S/S 端子以直流藍線接至 24V（Sink 漏型）或 0V（Source 源型）',
  });

  // === 項目 4：必備輸入元件完整且獨立接入 PLC 輸入點（允許 PB1/PB2/COS/SR 任選 NO/NC） ===
  const missingInputs: string[] = [];
  const inputToXs = new Map<string, string[]>();
  const xToInputs = new Map<string, string[]>();

  if (!hasShortOrConflict && plcAcPowered && ssValid) {
    for (const compId of spec.requiredInputs) {
      const toggledVal = !Boolean(normalInputs[compId]);
      const probe = solveWiring(
        netlist,
        { ...normalInputs, [compId]: toggledVal },
        {},
      );
      const changed: string[] = [];
      const xKeys = new Set([
        ...Object.keys(idleSolve.plcInputs),
        ...Object.keys(probe.plcInputs),
      ]);
      for (const xKey of xKeys) {
        if (Boolean(idleSolve.plcInputs[xKey]) !== Boolean(probe.plcInputs[xKey])) {
          changed.push(xKey);
        }
      }
      changed.sort();
      inputToXs.set(compId, changed);
      if (changed.length === 0) {
        missingInputs.push(compId);
      } else {
        for (const x of changed) {
          const list = xToInputs.get(x) ?? [];
          list.push(compId);
          xToInputs.set(x, list);
        }
      }
    }
  } else {
    missingInputs.push(...spec.requiredInputs);
  }

  const sharedInputConflicts: string[] = [];
  for (const [xAddr, comps] of xToInputs.entries()) {
    if (comps.length > 1) {
      sharedInputConflicts.push(`${comps.join(' / ')} 共用 ${xAddr}`);
    }
  }

  const inputsPassed =
    !hasShortOrConflict &&
    plcAcPowered &&
    ssValid &&
    missingInputs.length === 0 &&
    sharedInputConflicts.length === 0;

  let inputsDetail = '全 7 組必備輸入元件（PB1/PB2/COS/TH1–3/SR）皆已獨立接入 PLC 輸入端';
  if (hasShortOrConflict) {
    inputsDetail = '請先排除短路或交直流混接';
  } else if (!plcAcPowered) {
    inputsDetail = '請先接通 PLC 交流電源（L / N）以啟動輸入迴路偵測';
  } else if (!ssValid) {
    inputsDetail = '請先完成 S/S 接線以偵測輸入迴路';
  } else if (missingInputs.length > 0) {
    inputsDetail = `尚未完整接入 PLC 輸入點：${missingInputs.join('、')}`;
  } else if (sharedInputConflicts.length > 0) {
    inputsDetail = `偵測到多個輸入共用同一輸入點：${sharedInputConflicts.join('；')}，請分別接至獨立 X 點`;
  }

  checks.push({
    id: 'CHECK_REQUIRED_INPUTS',
    title: '必備輸入元件獨立接入（PB1/PB2/COS/TH1–3/SR）',
    passed: inputsPassed,
    detail: inputsDetail,
  });

  // === 項目 5：§4.2 TH1–TH3 須為 NC 斷線即跳脫 & §4.4 EMO 不得直連 PLC ===
  const inputCompliance = runComplianceChecks(netlist, {
    emoForbiddenDirectIds: spec.emoForbiddenDirectIds,
    failSafeNcComponents: spec.failSafeNcComponents,
  });
  const inputCompliancePassed =
    !hasShortOrConflict && plcAcPowered && ssValid && inputCompliance.failures.length === 0;
  checks.push({
    id: 'CHECK_INPUT_SAFETY_COMPLIANCE',
    title: '安全規範檢核（TH1–TH3 斷線跳脫 NC / EMO 不直連 PLC）',
    passed: inputCompliancePassed,
    detail: inputCompliancePassed
      ? 'TH1–TH3 均為 NC 斷線即跳脫接法，且 PB6(EMO) 未違規直連 PLC'
      : hasShortOrConflict
        ? '請先排除短路或交直流混接'
        : !plcAcPowered
          ? '請先接通 PLC 交流電源（L / N）'
          : !ssValid
            ? '請先完成 S/S 接線'
            : inputCompliance.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 項目 6：必備實體負載皆由獨立 Y 接入 AC 220V 控制迴路（探測 PL1–3 先令 MC1–3=true） ===
  const loadProbeInputs: Record<string, boolean> = {
    ...normalInputs,
    SR: true,
    MC1: true,
    MC2: true,
    MC3: true,
  };
  const loadsIdleWhenYOff = solveWiring(netlist, loadProbeInputs, {});
  const stuckOnLoads = spec.requiredLoads.filter(
    (load) => loadsIdleWhenYOff.plantLoads[load] === true,
  );

  const loadDrivers = new Map<string, string[]>();
  const yToDrivenLoads = new Map<string, string[]>();
  for (const load of spec.requiredLoads) {
    loadDrivers.set(load, []);
  }

  if (!hasShortOrConflict && plcAcPowered) {
    for (const yAddr of allOutAddrs) {
      const res = solveWiring(netlist, loadProbeInputs, { [yAddr]: true });
      const drivenHere: string[] = [];
      for (const load of spec.requiredLoads) {
        if (res.plantLoads[load] === true && loadsIdleWhenYOff.plantLoads[load] !== true) {
          loadDrivers.get(load)!.push(yAddr);
          drivenHere.push(load);
        }
      }
      if (drivenHere.length > 0) {
        yToDrivenLoads.set(yAddr, drivenHere);
      }
    }
  }

  const missingLoads = spec.requiredLoads.filter(
    (load) => (loadDrivers.get(load)?.length ?? 0) === 0,
  );
  const sharedYConflicts: string[] = [];
  for (const [yAddr, loads] of yToDrivenLoads.entries()) {
    if (loads.length > 1) {
      sharedYConflicts.push(`${loads.join(' / ')} 共用 ${yAddr}`);
    }
  }

  // 若 Netlist 具備 AC 電源座，強制確認所有受控輸出負載皆歸屬 AC 220V 電源域（不可用 DC 24V 推 AC 器具）
  const hasAcSupply =
    netlist.nodes.some((n) => n.type === 'POWER_AC_L') &&
    netlist.nodes.some((n) => n.type === 'POWER_AC_N');
  const nonAcLoads: string[] = [];
  if (hasAcSupply && !hasShortOrConflict && plcAcPowered) {
    for (const load of spec.requiredLoads) {
      const yList = loadDrivers.get(load) ?? [];
      if (yList.length === 0) continue;
      const mapped = ioMapping.outputs.find((o) => o.address === yList[0]);
      if (mapped && mapped.powerDomain !== 'AC') {
        nonAcLoads.push(`${load}(${yList[0]})`);
      }
    }
  }

  const loadsPassed =
    !hasShortOrConflict &&
    plcAcPowered &&
    stuckOnLoads.length === 0 &&
    missingLoads.length === 0 &&
    sharedYConflicts.length === 0 &&
    nonAcLoads.length === 0;

  let loadsDetail = '全 9 組必備負載（MC1–3、PL1–5、BZ）皆已由獨立 Y 點接入 AC 220V 控制迴路';
  if (hasShortOrConflict) {
    loadsDetail = '請先排除短路或交直流混接';
  } else if (!plcAcPowered) {
    loadsDetail = '請先接通 PLC 交流電源（L / N）以檢核輸出迴路';
  } else if (stuckOnLoads.length > 0) {
    loadsDetail = `以下負載未經 PLC 輸出即常時通電：${stuckOnLoads.join('、')}`;
  } else if (missingLoads.length > 0) {
    loadsDetail = `以下負載尚未構成完整受控迴路（請確認 COM 接 AC L、負載回 AC N 與 MC-a 串接）：${missingLoads.join('、')}`;
  } else if (sharedYConflicts.length > 0) {
    loadsDetail = `偵測到多個負載共用同一輸出點：${sharedYConflicts.join('；')}，請分別接至獨立 Y 點`;
  } else if (nonAcLoads.length > 0) {
    loadsDetail = `以下輸出負載誤接於 DC 直流電源而非 AC 220V 控制迴路：${nonAcLoads.join('、')}`;
  }

  checks.push({
    id: 'CHECK_REQUIRED_LOADS',
    title: '必備輸出負載獨立接入 AC 迴路（MC1–3 / PL1–5 / BZ）',
    passed: loadsPassed,
    detail: loadsDetail,
  });

  // === 項目 7：§4.1 PL1–PL3 須受對應 MC1–MC3 常開輔助接點介入（含防交叉誤配） ===
  const plInterlockErrors: string[] = [];
  if (!hasShortOrConflict && plcAcPowered) {
    for (const pair of spec.plMcPairs) {
      const whenOwnMcOff = solveWiring(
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
      if (whenOwnMcOff.plantLoads[pair.lampId] === true) {
        plInterlockErrors.push(
          `${pair.lampId} 在 ${pair.contactorId}=OFF 時仍可點亮（違反 §4.1，須串接 ${pair.contactorId}-a 常開輔助接點）`,
        );
        continue;
      }

      const whenOnlyOwnMcOn = solveWiring(
        netlist,
        {
          ...normalInputs,
          SR: true,
          MC1: false,
          MC2: false,
          MC3: false,
          [pair.contactorId]: true,
        },
        allYTrue,
      );
      if (whenOnlyOwnMcOn.plantLoads[pair.lampId] !== true) {
        plInterlockErrors.push(
          `${pair.lampId} 在 ${pair.contactorId}=ON 時無法點亮（請確認串接的是 ${pair.contactorId}-a 常開輔點且 COM 已供電）`,
        );
      }
    }
  } else {
    plInterlockErrors.push(
      hasShortOrConflict ? '請先排除短路或混接' : '請先接通 PLC 交流電源（L / N）',
    );
  }

  checks.push({
    id: 'CHECK_PL_MC_INTERLOCK',
    title: '指示燈串接接觸器輔助接點（§4.1 PL1–3 ↔ MC1–3）',
    passed: !hasShortOrConflict && plcAcPowered && plInterlockErrors.length === 0,
    detail:
      !hasShortOrConflict && plcAcPowered && plInterlockErrors.length === 0
        ? 'PL1–PL3 均已精確串接對應 MC1-a～MC3-a 常開輔助接點，符合 §4.1 規定'
        : plInterlockErrors.join('；'),
  });

  // === 項目 8：安全電驛 SR 硬體切斷馬達（MC1–3）且不誤切警報指示（PL4/PL5/BZ） ===
  const srCutoffErrors: string[] = [];
  if (!hasShortOrConflict && plcAcPowered) {
    const srOffProbe = solveWiring(
      netlist,
      { ...normalInputs, SR: false, MC1: false, MC2: false, MC3: false },
      allYTrue,
    );
    const motorsNotCut = spec.motorLoads.filter((m) => srOffProbe.plantLoads[m] === true);
    if (motorsNotCut.length > 0) {
      srCutoffErrors.push(
        `SR=OFF 時馬達 ${motorsNotCut.join('、')} 仍可受電，請將馬達 COM 群組改經安全電驛 SR 常開接點供電`,
      );
    }

    const alarmsWronglyCut = spec.alarmLoadsKeepAliveOnSrOff.filter(
      (a) => srOffProbe.plantLoads[a] !== true,
    );
    if (alarmsWronglyCut.length > 0) {
      srCutoffErrors.push(
        `SR=OFF 時 ${alarmsWronglyCut.join('、')} 失去受電能力，請改接至不受 SR 切斷之 COM2/COM3 電源群組`,
      );
    }
  } else {
    srCutoffErrors.push(
      hasShortOrConflict ? '請先排除短路或混接' : '請先接通 PLC 交流電源（L / N）',
    );
  }

  checks.push({
    id: 'CHECK_SR_MOTOR_CUTOFF',
    title: '安全電驛硬體切斷馬達且保留警報燈供電',
    passed: !hasShortOrConflict && plcAcPowered && srCutoffErrors.length === 0,
    detail:
      !hasShortOrConflict && plcAcPowered && srCutoffErrors.length === 0
        ? 'SR 斷開時可強制硬體切斷 MC1–MC3，且 PL4 / PL5 / BZ 仍保持受電可閃爍鳴響'
        : srCutoffErrors.join('；'),
  });

  // === 項目 9：交直流控制線色規範（DC 直流藍線 / AC 交流黃線，含串聯中段導線驗證） ===
  const colorDiags = hasShortOrConflict
    ? []
    : analyzeWireColors(netlist, { requireExplicitColor: true });
  const hasAnyWire = netlist.edges.length > 0;
  const wireColorsPassed = !hasShortOrConflict && hasAnyWire && colorDiags.length === 0;

  let wireColorsDetail = '全數直流控制線皆採藍線（DC）、交流受電與負載線皆採黃線（AC）';
  if (hasShortOrConflict) {
    wireColorsDetail = '請先排除短路或交直流混接後再檢查線色';
  } else if (!hasAnyWire) {
    wireColorsDetail = '畫布尚無任何導線（DC 輸入請用藍線、AC 受電與輸出請用黃線）';
  } else if (colorDiags.length > 0) {
    const preview = colorDiags
      .slice(0, 3)
      .map((d) => d.message)
      .join('；');
    wireColorsDetail =
      colorDiags.length > 3 ? `${preview}（共 ${colorDiags.length} 條導線線色不符）` : preview;
  }

  checks.push({
    id: 'CHECK_WIRE_COLORS',
    title: '交直流控制線色規範（DC 藍線 / AC 黃線）',
    passed: wireColorsPassed,
    detail: wireColorsDetail,
  });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    questionId,
    passed: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
    ioMapping,
  };
}
