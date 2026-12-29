import {
  analyzeWireColors,
  extractIoMapping,
  solveWiring,
  type IoMappingReport,
  type Netlist,
} from '@laddernet/core-wiring';
import { runComplianceChecks } from './compliance.js';
import {
  getQuestionCore,
  type QuestionWiringPowerSpec,
  type QuestionWiringSpec,
} from './question-registry.js';

export type { QuestionWiringPowerSpec, QuestionWiringSpec };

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

function getSpecForQuestion(questionId: string): QuestionWiringSpec {
  return getQuestionCore(questionId).wiringSpec;
}

/**
 * 查詢指定題目之外部配線電源與負載交直流規格（供前端與審核器單一真實來源共用）。
 */
export function getQuestionWiringPowerSpec(questionId = 'q1'): QuestionWiringPowerSpec {
  return getSpecForQuestion(questionId).powerSpec;
}

/**
 * 第 1 關外部接線確定性審核引擎（10 大項，純黑箱拓樸驗證，絕不綁定固定 X/Y 編號）：
 * - 支援自由指定 X/Y 位址、Sink/Source 極性、PB1/PB2/COS(3腳1或2)/SR 自由選接 NO 或 NC；
 * - 嚴格驗證交直流隔離、PLC 與外掛 PSU 交流受電、Q1 停用 PLC 內部 DC 24V、安全電驛 SR 24VDC 極性、
 *   每組 Y / COM 交直流電源域匹配與直流藍線／交流黃線規範。
 */
export function validateWiringStage(
  netlist: Netlist,
  questionId = 'q1',
  powerSpecOverride?: Partial<QuestionWiringPowerSpec>,
): WiringStageValidationResult {
  const baseSpec = getSpecForQuestion(questionId);
  const powerSpec: QuestionWiringPowerSpec = {
    ...baseSpec.powerSpec,
    ...powerSpecOverride,
    loadPowerDomains: {
      ...baseSpec.powerSpec.loadPowerDomains,
      ...(powerSpecOverride?.loadPowerDomains ?? {}),
    },
  };
  const spec = baseSpec;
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

  // 依題號嚴格分離正常待機輸入向量，確保與各題 PlantModel 100% 一致（Q1 CB2=true / Q2 CB2=false）
  const normalInputs: Record<string, boolean> =
    questionId === 'q2'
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
    questionId === 'q2'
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

  // === 項目 1：無交直流短路、混接、DC 電源衝突與極性／位址衝突 ===
  const idleSolve = solveWiring(netlist, normalInputs, {});
  const activeSolve = solveWiring(netlist, actuatedInputs, allYTrue);
  const criticalCodes = new Set([
    'SHORT_CIRCUIT',
    'AC_SHORT_CIRCUIT',
    'AC_DC_MIXED',
    'DC_SOURCE_CONFLICT',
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
    title: '無交直流短路、混接與雙 DC 電源並聯衝突',
    passed: !hasShortOrConflict,
    detail: hasShortOrConflict
      ? criticalDiags[0]?.message ?? '偵測到電源短路、交直流混接或雙直流電源衝突，請檢查導線'
      : 'DC 24V 與 AC 220V 雙電源域靜態及全動作探測皆無短路、混接與電源衝突',
  });

  // === 項目 2：PLC 交流受電 ＋ 外掛直流電源供應器（PSU）受電與內部 24V 規範 ===
  const hasPlcAcTerminals =
    netlist.nodes.some((n) => n.type === 'PLC_AC_L') &&
    netlist.nodes.some((n) => n.type === 'PLC_AC_N');
  const hasPsuTerminals =
    netlist.nodes.some((n) => n.type === 'PSU_AC_L') &&
    netlist.nodes.some((n) => n.type === 'PSU_AC_N');

  const plcAcOk = !hasPlcAcTerminals || ioMapping.plcAcPowered;
  const psuAcOk = !powerSpec.requiresExternalPsu || (hasPsuTerminals && ioMapping.psuAcPowered);
  const internalDcRuleOk = powerSpec.allowPlcInternalDc24v || !ioMapping.usesPlcInternalDc24v;
  const powerSupplyPassed = !hasShortOrConflict && plcAcOk && psuAcOk && internalDcRuleOk;

  const powerErrors: string[] = [];
  if (hasShortOrConflict) {
    powerErrors.push('請先排除短路、混接或雙 DC 電源衝突');
  } else {
    if (!plcAcOk) {
      powerErrors.push('PLC 左側 L / N 尚未接入控制電源 AC 220V（請使用交流黃線）');
    }
    if (!psuAcOk) {
      powerErrors.push(
        '外掛直流電源供應器（PSU）AC L / N 尚未接入控制電源 AC 220V（未受電將無 DC 24V 輸出）',
      );
    }
    if (!internalDcRuleOk) {
      powerErrors.push(
        '本題須統一使用外掛直流電源供應器（PSU），請勿接線至 PLC 內部 24V / 0V 端子',
      );
    }
  }

  checks.push({
    id: 'CHECK_PLC_AND_PSU_POWER',
    title: '控制電源受電（PLC L/N ＋ 外掛 DC 24V POWER 受電）',
    passed: powerSupplyPassed,
    detail: powerSupplyPassed
      ? powerSpec.requiresExternalPsu
        ? powerSpec.allowPlcInternalDc24v
          ? 'PLC 與外掛 DC 24V POWER 均已接入 AC 220V（PLC 內部與外掛 PSU 獨立隔離無並聯衝突）'
          : 'PLC 與外掛電源供應器（PSU）均已接入 AC 220V，且未誤接 PLC 內部 24V/0V'
        : 'PLC 左側 L / N 端子已正確接入 AC 220V 控制電源'
      : powerErrors.join('；'),
  });

  // === 項目 3：安全電驛（SR / XPS-AF）或人機介面（HMI）DC 24V 供電與正負極性檢核 ===
  let srDcPassed = true;
  if (powerSpec.requiresSrDcPower) {
    const hasSrDcTerminals =
      netlist.nodes.some((n) => n.type === 'SR_DC_POS') &&
      netlist.nodes.some((n) => n.type === 'SR_DC_GND');
    const srMustUsePsu = powerSpec.requiresExternalPsu && powerSpec.requiresSrDcPower;
    const srDcOk =
      hasSrDcTerminals &&
      ioMapping.srDcPowered &&
      (!srMustUsePsu || ioMapping.srPoweredByPsu) &&
      !ioMapping.srPolarityReversed;
    srDcPassed = !hasShortOrConflict && psuAcOk && internalDcRuleOk && srDcOk;

    let srDcDetail = '安全電驛（XPS-AF A1/A2）已正確接入外掛 DC 24V POWER 且正負極性無誤';
    if (hasShortOrConflict) {
      srDcDetail = '請先排除短路或電源衝突';
    } else if (!psuAcOk) {
      srDcDetail = '外掛 DC 24V POWER 尚未接入 AC 220V，安全電驛（XPS-AF）無 DC 24V 供電';
    } else if (!internalDcRuleOk) {
      srDcDetail = '安全電驛（SR）須由外掛 PSU DC 24V 供電，不可使用 PLC 內部 24V';
    } else if (ioMapping.srPolarityReversed) {
      srDcDetail = '安全電驛（XPS-AF）DC 24V 電源極性反接！A1 (24V+) 須接 PSU 24V、A2 (0V) 須接 PSU 0V';
    } else if (srMustUsePsu && ioMapping.srDcPowered && !ioMapping.srPoweredByPsu) {
      srDcDetail = '安全電驛（XPS-AF A1/A2）須由外掛 DC 24V POWER 獨立供電，請改接至 PSU 24V / 0V';
    } else if (!srDcOk) {
      srDcDetail =
        '安全電驛（XPS-AF）尚未接入 DC 24V 電源（請以直流藍線連接 PSU 24V → A1、PSU 0V → A2）';
    }

    checks.push({
      id: 'CHECK_SR_DC_POWER',
      title: '安全電驛（XPS-AF A1/A2）DC 24V 供電與正負極性',
      passed: srDcPassed,
      detail: srDcDetail,
    });
  }

  if (powerSpec.requiresHmiDcPower === true) {
    const hasHmiDcTerminals =
      netlist.nodes.some((n) => n.type === 'HMI_DC_POS') &&
      netlist.nodes.some((n) => n.type === 'HMI_DC_GND');
    const hmiMustUsePsu = powerSpec.requiresExternalPsu;
    const hmiDcOk =
      hasHmiDcTerminals &&
      ioMapping.hmiDcPowered &&
      (!hmiMustUsePsu || ioMapping.hmiPoweredByPsu) &&
      !ioMapping.hmiPolarityReversed;
    const hmiDcPassed = !hasShortOrConflict && psuAcOk && hmiDcOk;

    let hmiDcDetail = '人機介面（HMI 24V/0V）已正確接入外掛 DC 24V POWER 且正負極性無誤';
    if (hasShortOrConflict) {
      hmiDcDetail = '請先排除短路或電源衝突';
    } else if (!psuAcOk) {
      hmiDcDetail = '外掛 DC 24V POWER 尚未接入 AC 220V，人機介面（HMI）無 DC 24V 供電';
    } else if (ioMapping.hmiPolarityReversed) {
      hmiDcDetail = '人機介面（HMI）DC 24V 電源極性反接！24V 端須接 PSU 24V、0V 端須接 PSU 0V';
    } else if (hmiMustUsePsu && ioMapping.hmiDcPowered && !ioMapping.hmiPoweredByPsu) {
      hmiDcDetail = '人機介面（HMI）須由外掛 DC 24V POWER 獨立供電，不可共用 PLC 內部 +24V / 0V';
    } else if (!hmiDcOk) {
      hmiDcDetail =
        '人機介面（HMI）尚未接入 DC 24V 電源（請以直流藍線連接 PSU 24V → HMI 24V、PSU 0V → HMI 0V）';
    }

    checks.push({
      id: 'CHECK_HMI_DC_POWER',
      title: '人機介面（HMI）外掛 DC 24V 供電與正負極性',
      passed: hmiDcPassed,
      detail: hmiDcDetail,
    });
  }

  // === 項目 4：S/S 輸入共用端直流極性明確（Sink 或 Source） ===
  const ssValid = ioMapping.polarity === 'SINK' || ioMapping.polarity === 'SOURCE';
  const ssPassed = !hasShortOrConflict && psuAcOk && internalDcRuleOk && ssValid;
  checks.push({
    id: 'CHECK_SS_POWER',
    title: 'PLC 輸入共用端 S/S 直流電源接線',
    passed: ssPassed,
    detail: hasShortOrConflict
      ? '請先排除短路或交直流混接'
      : !psuAcOk
        ? '請先接通外掛 DC 24V POWER 交流電源'
        : !internalDcRuleOk
          ? '本題 S/S 須接至外掛 PSU 的 24V+ 或 0V，請勿接 PLC 內部 24V/0V'
          : ssValid
            ? `已偵測：${ioMapping.polarityLabel}`
            : '尚未將 PLC 的 S/S 端子以直流藍線接至 +24V（Sink 漏型）或 0V（Source 源型，可採 PLC 內部隔離或外掛 PSU）',
  });

  // === 項目 5：必備輸入元件完整且獨立接入 PLC 輸入點（允許 PB1/PB2/COS/SR 任選 NO/NC） ===
  const missingInputs: string[] = [];
  const xToInputs = new Map<string, string[]>();
  const canProbeInputs = !hasShortOrConflict && powerSupplyPassed && srDcPassed && ssValid;

  if (canProbeInputs) {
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
    canProbeInputs && missingInputs.length === 0 && sharedInputConflicts.length === 0;

  const requiredInputsLabel = spec.requiredInputs.join('/');
  let inputsDetail = `全 ${spec.requiredInputs.length} 組必備輸入元件（${requiredInputsLabel}）皆已獨立接入 PLC 輸入端`;
  if (hasShortOrConflict) {
    inputsDetail = '請先排除短路或交直流混接';
  } else if (!powerSupplyPassed) {
    inputsDetail = '請先完成 PLC 與外掛 PSU 電源接線以啟動輸入迴路偵測';
  } else if (!srDcPassed) {
    inputsDetail = '請先接通安全電驛（SR）DC 24V 正確極性電源';
  } else if (!ssValid) {
    inputsDetail = '請先完成 S/S 接線以偵測輸入迴路';
  } else if (missingInputs.length > 0) {
    inputsDetail = `尚未完整接入 PLC 輸入點：${missingInputs.join('、')}`;
  } else if (sharedInputConflicts.length > 0) {
    inputsDetail = `偵測到多個輸入共用同一輸入點：${sharedInputConflicts.join('；')}，請分別接至獨立 X 點`;
  }

  checks.push({
    id: 'CHECK_REQUIRED_INPUTS',
    title: `必備輸入元件獨立接入（${requiredInputsLabel}）`,
    passed: inputsPassed,
    detail: inputsDetail,
  });

  // === 項目 6：安全規範檢核（Fail-Safe NC 斷線即跳脫 / 禁止急停直連） ===
  const inputCompliance = runComplianceChecks(netlist, {
    emoForbiddenDirectIds: spec.emoForbiddenDirectIds,
    failSafeNcComponents: spec.failSafeNcComponents,
  });
  const inputCompliancePassed =
    canProbeInputs && inputCompliance.failures.length === 0;
  const ncListLabel = spec.failSafeNcComponents.join('／');
  const hasEmoBan = spec.emoForbiddenDirectIds.length > 0;
  checks.push({
    id: 'CHECK_INPUT_SAFETY_COMPLIANCE',
    title: hasEmoBan
      ? `安全規範檢核（${ncListLabel} 斷線跳脫 NC / EMO 不直連 PLC）`
      : `安全規範檢核（${ncListLabel} 斷線即動作 NC Fail-Safe）`,
    passed: inputCompliancePassed,
    detail: inputCompliancePassed
      ? hasEmoBan
        ? `${ncListLabel} 均為 NC 斷線即跳脫接法，且 PB6(EMO) 未違規直連 PLC`
        : `${ncListLabel} 均為 NC 斷線即動作（Fail-Safe）接法，符合 §7.3 規定`
      : hasShortOrConflict
        ? '請先排除短路或交直流混接'
        : !powerSupplyPassed || !srDcPassed
          ? '請先完成 PLC、外掛 PSU 與相關直流電源接線'
          : !ssValid
            ? '請先完成 S/S 接線'
            : inputCompliance.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 項目 7：必備實體負載獨立接入 ＋ 每組 Y / COM 交直流電源域匹配（同 COM 禁止混接 AC/DC） ===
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

  const canProbeOutputs = !hasShortOrConflict && powerSupplyPassed && srDcPassed;
  if (canProbeOutputs) {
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

  // 逐負載檢核 Y / COM 交直流電源域與題目規格 loadPowerDomains 一致，並禁止同 COM 混接 AC 與 DC 負載
  const domainMismatchErrors: string[] = [];
  const comExpectedDomains = new Map<string, Set<'AC' | 'DC'>>();

  if (canProbeOutputs) {
    for (const load of spec.requiredLoads) {
      const yList = loadDrivers.get(load) ?? [];
      if (yList.length === 0) continue;
      const expectedDomain = powerSpec.loadPowerDomains[load] ?? 'AC';
      const yAddr = yList[0]!;
      const mapped = ioMapping.outputs.find((o) => o.address === yAddr);
      if (mapped !== undefined) {
        const domSet = comExpectedDomains.get(mapped.comGroup) ?? new Set<'AC' | 'DC'>();
        domSet.add(expectedDomain);
        comExpectedDomains.set(mapped.comGroup, domSet);

        if (mapped.powerDomain !== expectedDomain) {
          domainMismatchErrors.push(
            expectedDomain === 'AC'
              ? `${load}(${yAddr}/${mapped.comGroup}) 額定為 AC 220V，但該 COM 誤接 ${mapped.powerDomain === 'DC' ? 'DC 直流' : '無效'}電源`
              : `${load}(${yAddr}/${mapped.comGroup}) 額定為 DC 24V，但該 COM 誤接 ${mapped.powerDomain === 'AC' ? 'AC 交流' : '無效'}電源`,
          );
        }
      }
    }
    for (const [comGroup, domSet] of comExpectedDomains.entries()) {
      if (domSet.size > 1) {
        domainMismatchErrors.push(
          `共用端 ${comGroup} 同時混接 AC 與 DC 額定負載，請依交直流分組接至不同 COM`,
        );
      }
    }
  }

  const loadsPassed =
    canProbeOutputs &&
    stuckOnLoads.length === 0 &&
    missingLoads.length === 0 &&
    sharedYConflicts.length === 0 &&
    domainMismatchErrors.length === 0;

  const requiredLoadsLabel = spec.requiredLoads.join(' / ');
  let loadsDetail =
    `全 ${spec.requiredLoads.length} 組必備負載（${requiredLoadsLabel}）皆由獨立 Y 接入符合規格之 AC 220V COM 群組（無交直流混用）`;
  if (hasShortOrConflict) {
    loadsDetail = '請先排除短路或交直流混接';
  } else if (!powerSupplyPassed || !srDcPassed) {
    loadsDetail = '請先完成 PLC、外掛 PSU 與相關直流電源接線以檢核輸出迴路';
  } else if (stuckOnLoads.length > 0) {
    loadsDetail = `以下負載未經 PLC 輸出即常時通電：${stuckOnLoads.join('、')}`;
  } else if (missingLoads.length > 0) {
    loadsDetail = `以下負載尚未構成完整受控迴路（請確認 COM 接 AC L、負載接回 AC N 與串聯接點）：${missingLoads.join('、')}`;
  } else if (sharedYConflicts.length > 0) {
    loadsDetail = `偵測到多個負載共用同一輸出點：${sharedYConflicts.join('；')}，請分別接至獨立 Y 點`;
  } else if (domainMismatchErrors.length > 0) {
    loadsDetail = domainMismatchErrors.join('；');
  }

  checks.push({
    id: 'CHECK_REQUIRED_LOADS',
    title: `輸出負載與 Y/COM 交直流電源域匹配（${requiredLoadsLabel}）`,
    passed: loadsPassed,
    detail: loadsDetail,
  });

  // === 項目 8：指示燈串接接觸器輔助接點（僅適用含 plMcPairs 之題目，如第一題 §4.1） ===
  if (spec.plMcPairs.length > 0) {
    const plInterlockErrors: string[] = [];
    if (canProbeOutputs) {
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
        hasShortOrConflict ? '請先排除短路或混接' : '請先完成 PLC、PSU 與安全電驛電源接線',
      );
    }

    checks.push({
      id: 'CHECK_PL_MC_INTERLOCK',
      title: '指示燈串接接觸器輔助接點（§4.1 PL1–3 ↔ MC1–3）',
      passed: canProbeOutputs && plInterlockErrors.length === 0,
      detail:
        canProbeOutputs && plInterlockErrors.length === 0
          ? 'PL1–PL3 均已精確串接對應 MC1-a～MC3-a 常開輔助接點，符合 §4.1 規定'
          : plInterlockErrors.join('；'),
    });
  }

  // === 項目 9：安全電驛硬體切斷（第一題）或串聯測試斷路器（第二題 CB1→MC1 / CB2→MC2） ===
  if (powerSpec.requiresSrDcPower) {
    const srCutoffErrors: string[] = [];
    if (canProbeOutputs) {
      const srOffProbe = solveWiring(
        netlist,
        { ...normalInputs, SR: false, MC1: false, MC2: false, MC3: false },
        allYTrue,
      );
      const motorsNotCut = spec.motorLoads.filter((m) => srOffProbe.plantLoads[m] === true);
      if (motorsNotCut.length > 0) {
        srCutoffErrors.push(
          `SR=OFF 時馬達 ${motorsNotCut.join('、')} 仍可受電，請將 SR 23-24 串接於 MC1–MC3 共同回線端（T1 側）或馬達 COM 供電端（R1 側）`,
        );
      }

      const alarmsWronglyCut = spec.alarmLoadsKeepAliveOnSrOff.filter(
        (a) => srOffProbe.plantLoads[a] !== true,
      );
      if (alarmsWronglyCut.length > 0) {
        srCutoffErrors.push(
          `SR=OFF 時 ${alarmsWronglyCut.join('、')} 失去受電能力，請將其接至不受 SR 23-24 切斷之交流電源與回線`,
        );
      }
    } else {
      srCutoffErrors.push(
        hasShortOrConflict ? '請先排除短路或混接' : '請先完成 PLC、PSU 與安全電驛電源接線',
      );
    }

    checks.push({
      id: 'CHECK_SR_MOTOR_CUTOFF',
      title: '安全電驛硬體切斷馬達且保留警報燈供電',
      passed: canProbeOutputs && srCutoffErrors.length === 0,
      detail:
        canProbeOutputs && srCutoffErrors.length === 0
          ? 'SR 斷開時可強制硬體切斷 MC1–MC3，且 PL4 / PL5 / BZ 仍保持受電可閃爍鳴響'
          : srCutoffErrors.join('；'),
    });
  } else if (spec.seriesBreakerLoads !== undefined && spec.seriesBreakerLoads.length > 0) {
    const breakerErrors: string[] = [];
    if (canProbeOutputs) {
      for (const pair of spec.seriesBreakerLoads) {
        const closedRes = solveWiring(
          netlist,
          { ...normalInputs, [pair.breakerId]: false },
          allYTrue,
        );
        const trippedRes = solveWiring(
          netlist,
          { ...normalInputs, [pair.breakerId]: true },
          allYTrue,
        );
        if (closedRes.plantLoads[pair.loadId] !== true) {
          breakerErrors.push(
            `${pair.breakerId} 閉合時 ${pair.loadId} 無法得電，請確認 ${pair.breakerId} 串接方向與 AC 迴路`,
          );
        } else if (trippedRes.plantLoads[pair.loadId] === true) {
          breakerErrors.push(
            `${pair.breakerId} 跳開時 ${pair.loadId} 仍得電，請將 ${pair.breakerId} (NC) 串接於 ${pair.loadId} 線圈迴路中供 §7.4(1) 輸出確認測試`,
          );
        }
      }
    } else {
      breakerErrors.push(
        hasShortOrConflict ? '請先排除短路或混接' : '請先完成 PLC 與外掛 PSU 電源接線',
      );
    }

    const pairDesc = spec.seriesBreakerLoads
      .map((p) => `${p.breakerId}→${p.loadId}`)
      .join('、');
    checks.push({
      id: 'CHECK_SERIES_BREAKER_CUTOFF',
      title: `輸出確認測試開關串聯切斷（${pairDesc}）`,
      passed: canProbeOutputs && breakerErrors.length === 0,
      detail:
        canProbeOutputs && breakerErrors.length === 0
          ? `${pairDesc} 均正確串接常閉測試開關，跳開時可獨立切斷對應接觸器線圈`
          : breakerErrors.join('；'),
    });
  }

  // === 項目 10：交直流控制線色規範（DC 直流藍線 / AC 交流黃線，含 PSU 雙側與串聯中段導線） ===
  const colorDiags = hasShortOrConflict
    ? []
    : analyzeWireColors(netlist, { requireExplicitColor: true });
  const hasAnyWire = netlist.edges.length > 0;
  const wireColorsPassed = !hasShortOrConflict && hasAnyWire && colorDiags.length === 0;

  let wireColorsDetail = '全數直流控制線皆採藍線（DC）、交流受電與負載線皆採黃線（AC）';
  if (hasShortOrConflict) {
    wireColorsDetail = '請先排除短路或交直流混接後再檢查線色';
  } else if (!hasAnyWire) {
    wireColorsDetail = '畫布尚無任何導線（DC 迴路請用藍線、AC 受電與輸出請用黃線）';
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
