import {
  analyzeWireColors,
  solveWiring,
  type IoMappingReport,
  type Netlist,
} from '@laddernet/core-wiring';
import { runComplianceChecks } from '../compliance.js';
import {
  collectOutputAddresses,
  type QuestionWiringPowerSpec,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
} from './shared.js';

export const Q3_WIRING_NORMAL_INPUTS: Record<string, boolean> = {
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
};

export const Q3_WIRING_ACTUATED_INPUTS: Record<string, boolean> = {
  ...Q3_WIRING_NORMAL_INPUTS,
  EMS: true,
  COS1_1: true,
  COS1_2: false,
  COS2_1: true,
  COS2_2: true,
  DOG: true,
  LSL: true,
  LSR: true,
  RDY: false,
};

/**
 * 01300 第三題「多段行程教導運轉定位與顯示控制」第 1 關外部接線 10 大項審核器
 * （FX3U-32MT 電晶體汲極輸出 ＋ 士林 SDE-010A2 CN1 四迴路 ＋ 四端子光電 ＋ MPG C253）。
 */
export function validateQ3WiringStage(
  netlist: Netlist,
  ioMapping: IoMappingReport,
  powerSpec: QuestionWiringPowerSpec,
): WiringStageValidationResult {
  const checks: WiringStageCheckItem[] = [];
  const { allYTrue } = collectOutputAddresses(netlist);
  const normalInputs = Q3_WIRING_NORMAL_INPUTS;
  const actuatedInputs = Q3_WIRING_ACTUATED_INPUTS;

  // 1. 無短路、交直流混接、雙 DC 並聯衝突、極性或 X5 衝突
  const idleSolve = solveWiring(netlist, normalInputs, {});
  const activeSolve = solveWiring(netlist, actuatedInputs, allYTrue);
  const criticalCodes = new Set([
    'SHORT_CIRCUIT',
    'AC_SHORT_CIRCUIT',
    'AC_DC_MIXED',
    'DC_SOURCE_CONFLICT',
    'POLARITY_MISMATCH',
    'INVALID_ADDRESS',
    'MPG_X5_CONFLICT',
  ]);
  const criticalDiags = [...idleSolve.diagnostics, ...activeSolve.diagnostics].filter((d) =>
    criticalCodes.has(d.code),
  );
  const hasShortOrConflict =
    idleSolve.shortCircuit || activeSolve.shortCircuit || criticalDiags.length > 0;
  checks.push({
    id: 'CHECK_NO_SHORT_OR_CONFLICT',
    title: '無交直流短路、混接、雙 DC 並聯或 X5 衝突',
    passed: !hasShortOrConflict,
    detail: !hasShortOrConflict
      ? '交直流迴路隔離正確、無短路且 C253 保留端子 X5 未遭佔用'
      : criticalDiags.map((d) => d.message).join('；'),
  });

  // 2. PLC AC 220V 與外掛 DC 24V PSU 交流受電
  const powerOk = !hasShortOrConflict && ioMapping.plcAcPowered && ioMapping.psuAcPowered;
  const powerErrors: string[] = [];
  if (!ioMapping.plcAcPowered) powerErrors.push('PLC 尚未接入 AC 220V (L / N)');
  if (!ioMapping.psuAcPowered) powerErrors.push('外掛直流電源供應器 PSU 尚未接入 AC 220V (L / N)');
  checks.push({
    id: 'CHECK_POWER_SUPPLY',
    title: 'PLC 與外掛 DC 24V 電源供應器（PSU）受電',
    passed: powerOk,
    detail: powerOk ? 'PLC 與外掛 DC 24V PSU 均已正確接入 AC 220V 電源' : powerErrors.join('；'),
  });

  // 3. FX3U-32MT 汲極架構（S/S → 24V+、COM → 0V）與 HMI DC 24V 供電
  const sinkErrors: string[] = [];
  if (ioMapping.polarity !== 'SINK') {
    sinkErrors.push(
      `第 3 題電晶體汲極架構（FX3U-32MT + NPN 光電／伺服 RDY）須採 Sink 漏型接法（S/S → DC 24V+），目前為：${ioMapping.polarityLabel}`,
    );
  }
  const activeComs = ioMapping.comGroups.filter((g) => g.powerSource !== 'NONE');
  if (activeComs.length === 0) {
    sinkErrors.push('PLC 電晶體輸出共用端 COM 尚未接妥 DC 0V');
  } else {
    for (const g of activeComs) {
      if (g.powerSource !== 'PSU_DC_GND' && g.powerSource !== 'POWER_GND') {
        sinkErrors.push(
          `${g.comGroup} 誤接至 ${g.label}（FX3U-32MT 電晶體汲極輸出之 COM 必須接 DC 0V，不可接 AC 或 24V+）`,
        );
      }
    }
  }
  if (!ioMapping.hmiDcPowered) {
    sinkErrors.push(
      ioMapping.hmiPolarityReversed
        ? '7 吋 HMI DC 24V 電源極性反接'
        : '7 吋 HMI 尚未接入 DC 24V 電源',
    );
  }
  checks.push({
    id: 'CHECK_FX3U_MT_SINK_AND_HMI',
    title: 'FX3U-32MT 汲極架構（S/S→24V / COM→0V）與 HMI 供電',
    passed: powerOk && sinkErrors.length === 0,
    detail:
      powerOk && sinkErrors.length === 0
        ? 'PLC S/S→24V+、COM→0V 汲極迴路與 7 吋 HMI DC 24V 供電均符合規範'
        : sinkErrors.join('；'),
  });

  // 4. 士林 SDE-010A2 伺服驅動器 CN1 四迴路（OPC / SG / PP-NP 軸一或軸二 / SON / RDY）
  const servoIdle = solveWiring(netlist, normalInputs, {});
  const servoAllY = solveWiring(netlist, normalInputs, allYTrue);
  const scIdle = servoIdle.servoChannel;
  const scAllY = servoAllY.servoChannel;
  const servoErrors: string[] = [];
  if (!scIdle || !scAllY) {
    servoErrors.push('畫布尚未配置伺服驅動器 SDE-010A2 CN1 端子');
  } else {
    if (!scIdle.opcPowered) servoErrors.push('缺少 CN1-7 (OPC) → DC 24V+ 接線（滑台將無法移動）');
    if (!scIdle.sgGrounded) servoErrors.push('缺少 CN1-24 (SG) → DC 0V 接線（SON 與 RDY 將失效）');
    if (scIdle.pulseAxis === null || !scIdle.pulseWired || !scIdle.dirWired) {
      servoErrors.push('伺服脈波 PP (CN1-8) / 方向 NP (CN1-6) 須成對接至軸一 (Y0/Y4) 或軸二 (Y1/Y5)');
    }
    if (scIdle.sonEnergized) {
      servoErrors.push('CN1-14 (SON) 直接短接 0V，須改由 PLC 輸出點（如 Y10）獨立控制');
    } else if (!scAllY.sonEnergized) {
      servoErrors.push('CN1-14 (SON) 未接妥 PLC 汲極輸出點（如 Y10）');
    }
    const rdyOff = solveWiring(netlist, { ...normalInputs, RDY: false }, {});
    const rdyChanged = Object.keys(servoIdle.plcInputs).some(
      (k) => servoIdle.plcInputs[k] !== rdyOff.plcInputs[k],
    );
    if (!scIdle.rdyInputAddress || !rdyChanged) {
      servoErrors.push('CN1-45 (RDY) 尚未正確回授至 PLC 輸入點（如 X10）');
    }
  }
  checks.push({
    id: 'CHECK_SERVO_CN1_LOOPS',
    title: '伺服驅動器 SDE-010A2 CN1 四迴路（OPC/SG/PP-NP/SON/RDY）',
    passed: powerOk && servoErrors.length === 0,
    detail:
      powerOk && servoErrors.length === 0
        ? `伺服 CN1 四迴路完整（偵測脈波軸：軸${scIdle?.pulseAxis === 1 ? '一 Y0/Y4' : '二 Y1/Y5'}、RDY→${scIdle?.rdyInputAddress}）`
        : servoErrors.join('；'),
  });

  // 5. MC1 DC 24V 線圈獨立 Y 輸出驅動
  const mc1Errors: string[] = [];
  if (powerOk) {
    const mc1Off = solveWiring(netlist, normalInputs, {});
    const mc1On = solveWiring(netlist, normalInputs, allYTrue);
    if (mc1Off.plantLoads.MC1 === true) {
      mc1Errors.push('MC1 在 PLC 全輸出 OFF 時已吸合（疑為直連電源）');
    } else if (mc1On.plantLoads.MC1 !== true) {
      mc1Errors.push('MC1 線圈無法由 PLC 輸出驅動（請將 A1(+) 接 DC 24V+、A2(-) 接 PLC Y 輸出）');
    }
  } else {
    mc1Errors.push('請先完成電源接線');
  }
  const mc1OutEntry = ioMapping.outputs.find((o) => o.loadIds.includes('MC1'));
  if (mc1OutEntry !== undefined && mc1OutEntry.powerDomain !== (powerSpec.loadPowerDomains.MC1 ?? 'DC')) {
    mc1Errors.push('MC1 為 DC 24V 直流線圈，不可接至 AC 220V 電源域');
  }
  checks.push({
    id: 'CHECK_Q3_MC1_DC_LOAD',
    title: 'MC1 直流 24V 接觸器線圈輸出迴路',
    passed: powerOk && mc1Errors.length === 0,
    detail:
      powerOk && mc1Errors.length === 0
        ? `MC1 (DC 24V) 已正確由 ${mc1OutEntry?.address ?? 'PLC Y'} 汲極輸出驅動`
        : mc1Errors.join('；'),
  });

  // 6. 四端子槽型光電感測器（DOG Dark-ON NO；LSL & LSR Light-ON NC）
  const sensorErrors: string[] = [];
  const checkSensor = (id: string, expectedMode: 'DARK_ON_NO' | 'LIGHT_ON_NC'): void => {
    const mode = scIdle?.sensorModes[id];
    if (mode !== expectedMode) {
      sensorErrors.push(
        expectedMode === 'LIGHT_ON_NC'
          ? `${id} 須將 L 腳接至 V+（Light-ON NC 斷線即保護），目前為 ${mode ?? '未接電源'}`
          : `${id} 原點感測器須採 Dark-ON NO（L 腳懸空），目前為 ${mode ?? '未接電源'}`,
      );
      return;
    }
    const clearRes = solveWiring(netlist, { ...normalInputs, [id]: false }, {});
    const blockRes = solveWiring(netlist, { ...normalInputs, [id]: true }, {});
    const changed = Object.keys(clearRes.plcInputs).some(
      (k) => clearRes.plcInputs[k] !== blockRes.plcInputs[k],
    );
    if (!changed) {
      sensorErrors.push(`${id} 的 OUT 輸出腳尚未正確接至 PLC 輸入點`);
    }
  };
  if (powerOk) {
    checkSensor('DOG', 'DARK_ON_NO');
    checkSensor('LSL', 'LIGHT_ON_NC');
    checkSensor('LSR', 'LIGHT_ON_NC');
  } else {
    sensorErrors.push('請先完成電源接線');
  }
  checks.push({
    id: 'CHECK_PHOTOELECTRIC_SENSORS',
    title: '槽型光電感測器（DOG Dark-ON / LSL·LSR Light-ON NC）',
    passed: powerOk && sensorErrors.length === 0,
    detail:
      powerOk && sensorErrors.length === 0
        ? 'DOG（Dark-ON NO）與 LSL / LSR（L→V+ Light-ON NC 安全失效）均已接妥'
        : sensorErrors.join('；'),
  });

  // 7. 緊急停止 EMS 1b NC Fail-Safe 合規
  const emsComp = runComplianceChecks(netlist, {
    clauseLabel: '§9 其他規定',
    failSafeNcComponents: ['EMS'],
  });
  checks.push({
    id: 'CHECK_Q3_EMS_NC',
    title: '緊急停止按鈕 EMS 1b (NC) 斷線急停合規',
    passed: powerOk && emsComp.failures.length === 0,
    detail:
      powerOk && emsComp.failures.length === 0
        ? 'EMS 採常閉 b 接點（NC），壓下或斷線即刻觸發急停'
        : emsComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // 8. 3 段切換開關 COS1（單步/連續/定點）、COS2（×1/×10/×100）與全輸入點獨立性（禁止共用同一 X 端子或佔用 MPG X3/X4）
  const cosErrors: string[] = [];
  if (powerOk) {
    const xToInputs = new Map<string, string[]>([
      ['X3', ['MPG_A']],
      ['X4', ['MPG_B']],
    ]);
    const cosRequired = new Set(['COS1_1', 'COS1_2', 'COS2_1', 'COS2_2']);
    const allProbedInputs = [
      'COS1_1',
      'COS1_2',
      'COS2_1',
      'COS2_2',
      'DOG',
      'LSL',
      'LSR',
      'RDY',
      'EMS',
    ];
    for (const compId of allProbedInputs) {
      const offRes = solveWiring(netlist, { ...normalInputs, [compId]: false }, {});
      const onRes = solveWiring(netlist, { ...normalInputs, [compId]: true }, {});
      const xKeys = new Set([
        ...Object.keys(offRes.plcInputs),
        ...Object.keys(onRes.plcInputs),
      ]);
      const changed: string[] = [];
      for (const xKey of xKeys) {
        if (Boolean(offRes.plcInputs[xKey]) !== Boolean(onRes.plcInputs[xKey])) {
          changed.push(xKey);
        }
      }
      changed.sort();
      if (changed.length === 0) {
        if (cosRequired.has(compId)) {
          cosErrors.push(`缺少 ${compId} 接線至 PLC 輸入點`);
        }
      } else {
        for (const xAddr of changed) {
          const list = xToInputs.get(xAddr) ?? [];
          list.push(compId);
          xToInputs.set(xAddr, list);
        }
      }
    }
    const sharedInputConflicts: string[] = [];
    for (const [xAddr, comps] of xToInputs.entries()) {
      if (comps.length > 1) {
        sharedInputConflicts.push(`${comps.join(' / ')} 共用 ${xAddr}`);
      }
    }
    if (sharedInputConflicts.length > 0) {
      cosErrors.push(
        `偵測到多個輸入共用同一輸入點：${sharedInputConflicts.join('；')}，請分別接至獨立 X 點`,
      );
    }
  } else {
    cosErrors.push('請先完成電源接線');
  }
  checks.push({
    id: 'CHECK_Q3_COS1_COS2',
    title: '三段切換開關 COS1／COS2 與全輸入點獨立性（不共用 X 端子）',
    passed: powerOk && cosErrors.length === 0,
    detail:
      powerOk && cosErrors.length === 0
        ? 'COS1（0單步/1連續/2定點）、COS2（×1/×10/×100）與全部感測器／急停／伺服 RDY 均獨立接入不同 X 點且未佔用 MPG X3/X4'
        : cosErrors.join('；'),
  });

  // 9. 電子手搖輪 MPG（V+/0V、A→X3、B→X4、X5 空置）
  const mpgOk = powerOk && scIdle?.mpgPowered === true && scIdle.mpgX5Occupied !== true;
  checks.push({
    id: 'CHECK_Q3_MPG_C253',
    title: '電子手搖輪 MPG（A→X3 / B→X4 且 X5 空置供 C253）',
    passed: mpgOk,
    detail: mpgOk
      ? 'MPG 供電完成，A→X3、B→X4 接妥且 X5 維持空置'
      : scIdle?.mpgX5Occupied
        ? 'X5 被其他導線佔用（C253 高速計數器保留 X5 不可佔用）'
        : '請將 MPG 接妥 DC 24V/0V 並將 A 相接 X3、B 相接 X4',
  });

  // 10. 交直流線色規範
  const colorDiags = hasShortOrConflict
    ? []
    : analyzeWireColors(netlist, { requireExplicitColor: true });
  const wireColorsPassed =
    !hasShortOrConflict && netlist.edges.length > 0 && colorDiags.length === 0;
  checks.push({
    id: 'CHECK_WIRE_COLORS',
    title: '交直流控制線色規範（DC 藍線 / AC 黃線）',
    passed: wireColorsPassed,
    detail: wireColorsPassed
      ? '全數直流迴路（伺服 CN1、光電、MPG、MC1、HMI）採藍線，AC 受電採黃線'
      : colorDiags.slice(0, 3).map((d) => d.message).join('；') || '畫布尚無導線或線色不符',
  });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    questionId: powerSpec.questionId,
    passed: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
    ioMapping,
  };
}
