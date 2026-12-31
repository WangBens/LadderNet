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

export const Q4_WIRING_NORMAL_INPUTS: Record<string, boolean> = {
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
};

export const Q4_WIRING_ACTUATED_INPUTS: Record<string, boolean> = {
  ...Q4_WIRING_NORMAL_INPUTS,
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
};

/**
 * 01300 第四題「粉料秤重控制系統」第 1 關外部接線 10 大項審核器
 * （FX3U-32MR 混壓 AC/DC 輸出 ＋ FBs-1HLC5 CH2 RS-485 ＋ 4 位 BCD 指撥 DSW ＋ 7" HMI ＋ PB4/TH 1b）。
 */
export function validateQ4WiringStage(
  netlist: Netlist,
  ioMapping: IoMappingReport,
  powerSpec: QuestionWiringPowerSpec,
): WiringStageValidationResult {
  const checks: WiringStageCheckItem[] = [];
  const { allOutAddrs, allYTrue } = collectOutputAddresses(netlist);
  const normalInputs = Q4_WIRING_NORMAL_INPUTS;
  const actuatedInputs = Q4_WIRING_ACTUATED_INPUTS;

  // 1. 無交直流短路、混接、雙 DC 並聯衝突與 RS-485 短路
  const idleSolve = solveWiring(netlist, normalInputs, {});
  const activeSolve = solveWiring(netlist, actuatedInputs, allYTrue);
  const criticalCodes = new Set([
    'SHORT_CIRCUIT',
    'AC_SHORT_CIRCUIT',
    'AC_DC_MIXED',
    'DC_SOURCE_CONFLICT',
    'POLARITY_MISMATCH',
    'RS485_SHORT_CIRCUIT',
    'INVALID_ADDRESS',
  ]);
  const criticalDiags = [...idleSolve.diagnostics, ...activeSolve.diagnostics].filter((d) =>
    criticalCodes.has(d.code),
  );
  const hasShortOrConflict =
    idleSolve.shortCircuit || activeSolve.shortCircuit || criticalDiags.length > 0;
  checks.push({
    id: 'CHECK_NO_SHORT_OR_CONFLICT',
    title: '無交直流短路、混接、雙 DC 衝突或 RS-485 短路',
    passed: !hasShortOrConflict,
    detail: !hasShortOrConflict
      ? '交直流迴路隔離正確、無電源短路與 RS-485 D+/D- 短路'
      : criticalDiags.map((d) => d.message).join('；'),
  });

  // 2. PLC AC 220V 與外掛 DC 24V PSU 受電
  const powerErrors: string[] = [];
  if (!ioMapping.plcAcPowered) powerErrors.push('PLC 尚未接入 AC 220V (L / N)');
  if (!ioMapping.psuAcPowered) powerErrors.push('外掛直流電源供應器 PSU 尚未接入 AC 220V (L / N)');
  const powerOk = !hasShortOrConflict && powerErrors.length === 0;
  checks.push({
    id: 'CHECK_PLC_AND_PSU_POWER',
    title: 'PLC 與外掛 DC 24V 電源供應器（PSU）交流受電',
    passed: powerOk,
    detail: powerOk ? 'PLC 與外掛 DC 24V PSU 均已正確接入 AC 220V 電源' : powerErrors.join('；'),
  });

  // 3. 7 吋 HMI DC 24V 供電與正負極性
  const hmiOk = powerOk && ioMapping.hmiDcPowered && !ioMapping.hmiPolarityReversed;
  checks.push({
    id: 'CHECK_HMI_DC_POWER',
    title: '7 吋人機介面（HMI）DC 24V 供電與極性',
    passed: hmiOk,
    detail: hmiOk
      ? '7 吋 HMI 已正確接入 DC 24V 電源且極性無誤'
      : ioMapping.hmiPolarityReversed
        ? '7 吋 HMI DC 24V 電源極性反接！請確認 24V+ 與 0V 接線'
        : '7 吋 HMI 尚未接入 DC 24V 電源（24V+ / 0V）',
  });

  // 4. FX3U-32MR 輸入 S/S 與混壓輸出 COM 分組（AC 負載群組 vs DC 指撥選位群組）
  const comErrors: string[] = [];
  if (ioMapping.polarity !== 'SINK' && ioMapping.polarity !== 'SOURCE') {
    comErrors.push(`PLC 輸入共用端 S/S 尚未正確接線（目前：${ioMapping.polarityLabel}）`);
  }
  const cc = idleSolve.commChannel;
  const acLoadIds = ['BZ', 'PL1', 'PL2', 'PL3', 'MC1', 'MC2'];
  for (const outEntry of ioMapping.outputs) {
    const drivesAcLoad = outEntry.loadIds.some((id) => acLoadIds.includes(id));
    if (drivesAcLoad && outEntry.powerDomain !== 'AC') {
      comErrors.push(
        `${outEntry.address}（${outEntry.loadIds.join('/')}）所屬 ${outEntry.comGroup} 須接 AC 220V`,
      );
    }
  }
  if (cc !== undefined && !cc.dswStrobeComValid) {
    comErrors.push(
      cc.dswErrors.find((e) => e.includes('共用端') || e.includes('COM')) ??
        '指撥選位輸出共用端（COM3）須接與 S/S 同直流域之異極電源（如 0V）',
    );
  }
  checks.push({
    id: 'CHECK_MIXED_COM_DOMAINS',
    title: 'FX3U-32MR 輸入 S/S 與混壓輸出 COM（AC 負載 / DC 指撥）',
    passed: powerOk && comErrors.length === 0,
    detail:
      powerOk && comErrors.length === 0
        ? `輸入採 ${ioMapping.polarityLabel}，交流負載 COM 與指撥直流選位 ${cc?.dswStrobeComGroup ?? 'COM3'} 隔離正確`
        : comErrors.join('；'),
  });

  // 5. FBs-1HLC5 稱重模組 DC 24V 與 CH2 RS-485（D+ / D- / SG）
  const commErrors: string[] = [];
  if (cc === undefined) {
    commErrors.push('畫布尚未配置 FBs-1HLC5 稱重模組與 CH2 RS-485 端子');
  } else {
    if (!cc.modulePowered) {
      commErrors.push(
        cc.modulePolarityReversed
          ? '稱重模組 FBs-1HLC5 DC 24V 電源極性反接'
          : '稱重模組 FBs-1HLC5 尚未接入 DC 24V 電源（24V+ / 0V）',
      );
    }
    if (cc.polarityReversed) {
      commErrors.push('RS485_POLARITY_REVERSED：RS-485 通訊線 D+ 與 D- 接反，Modbus 無法讀取重量');
    } else if (cc.rs485Shorted) {
      commErrors.push('RS485_SHORT_CIRCUIT：RS-485 通訊線 D+ 與 D- 短路');
    } else if (!cc.rs485Connected) {
      commErrors.push('PLC CH2 與 FBs-1HLC5 之 RS-485（D+ ↔ D+、D- ↔ D-）尚未接妥');
    }
    if (!cc.rs485SgConnected) {
      commErrors.push('請連接 PLC CH2 與 FBs-1HLC5 之訊號參考地線（SG ↔ G）');
    }
  }
  checks.push({
    id: 'CHECK_LOADCELL_RS485',
    title: '稱重模組 FBs-1HLC5 供電與 CH2 RS-485 通訊（D+/D-/SG）',
    passed: powerOk && commErrors.length === 0,
    detail:
      powerOk && commErrors.length === 0
        ? 'FBs-1HLC5 DC 24V 受電正常且 CH2 RS-485（D+/D-/SG）極性正確'
        : commErrors.join('；'),
  });

  // 6. 4 位 BCD 指撥開關 DSW 接線（4 位連續 X ＋ 4 位連續 Y）
  const dswOk = powerOk && cc !== undefined && cc.dswWired;
  checks.push({
    id: 'CHECK_DSW_4DIGIT_BCD',
    title: '4 位 BCD 指撥開關 DSW（連續 X 資料線 ＋ 連續 Y 選位線）',
    passed: dswOk,
    detail: dswOk
      ? `指撥開關接線完整（資料線起點 ${cc!.dswDataStartX}、選位線起點 ${cc!.dswStrobeStartY}）`
      : cc?.dswErrors.join('；') || '尚未完成 4 位 BCD 指撥開關資料線與選位線接線',
  });

  // 7. EMS (PB4) 與 TH 積熱電驛 1b NC Fail-Safe 斷線保護
  const safetyComp = runComplianceChecks(netlist, {
    clauseLabel: '§2 其它規定',
    failSafeNcComponents: ['PB4', 'TH'],
  });
  checks.push({
    id: 'CHECK_Q4_FAILSAFE_NC',
    title: '緊急停止 PB4 (EMS) 與積熱電驛 TH 1b (NC) 斷線保護',
    passed: powerOk && safetyComp.failures.length === 0,
    detail:
      powerOk && safetyComp.failures.length === 0
        ? 'PB4 (EMS) 與 TH 均採常閉 b 接點（NC），動作或斷線即刻觸發安全保護'
        : safetyComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // 8. 現場開關與按鈕獨立接入 PLC（LT1–LT3 / COS4 / COS5 / PB1–PB3，並檢查含 PB4/TH 與 DSW 資料 X 無共用衝突）
  const missingInputs: string[] = [];
  const sharedInputConflicts: string[] = [];
  if (powerOk) {
    const xToInputs = new Map<string, string[]>();
    if (cc?.dswDataStartX !== null && cc?.dswDataStartX !== undefined) {
      const startOct = Number.parseInt(cc.dswDataStartX.slice(1), 8);
      if (Number.isFinite(startOct)) {
        const bitWeights = [1, 2, 4, 8];
        for (let i = 0; i < 4; i += 1) {
          const xAddr = `X${(startOct + i).toString(8)}`;
          xToInputs.set(xAddr, [`DSW_BIT_${bitWeights[i]}`]);
        }
      }
    }

    const requiredSw = new Set([
      'LT1',
      'LT2',
      'LT3',
      'COS4_1',
      'COS4_2',
      'COS5',
      'PB1',
      'PB2',
      'PB3',
    ]);
    const allProbedInputs = [
      'LT1',
      'LT2',
      'LT3',
      'COS4_1',
      'COS4_2',
      'COS5',
      'PB1',
      'PB2',
      'PB3',
      'PB4',
      'TH',
    ];
    for (const compId of allProbedInputs) {
      const sOff = solveWiring(netlist, { ...normalInputs, [compId]: false }, {});
      const sOn = solveWiring(netlist, { ...normalInputs, [compId]: true }, {});
      const xKeys = new Set([
        ...Object.keys(sOff.plcInputs),
        ...Object.keys(sOn.plcInputs),
      ]);
      const changed: string[] = [];
      for (const xKey of xKeys) {
        if (Boolean(sOff.plcInputs[xKey]) !== Boolean(sOn.plcInputs[xKey])) {
          changed.push(xKey);
        }
      }
      changed.sort();
      if (changed.length === 0) {
        if (requiredSw.has(compId)) {
          missingInputs.push(compId);
        }
      } else {
        for (const xAddr of changed) {
          const list = xToInputs.get(xAddr) ?? [];
          list.push(compId);
          xToInputs.set(xAddr, list);
        }
      }
    }
    for (const [xAddr, comps] of xToInputs.entries()) {
      if (comps.length > 1) {
        sharedInputConflicts.push(`${comps.join(' / ')} 共用 ${xAddr}`);
      }
    }
  }
  const fieldInputsPassed =
    powerOk && missingInputs.length === 0 && sharedInputConflicts.length === 0;
  checks.push({
    id: 'CHECK_Q4_FIELD_INPUTS',
    title: '現場輸入元件獨立接入（LT1–LT3 / COS4 / COS5 / PB1–PB3，不共用 X 端子）',
    passed: fieldInputsPassed,
    detail: fieldInputsPassed
      ? '儲料桶位準 LT1–LT3、COS4、閘門限位 LS-G (COS5)、PB1–PB4 與 TH 皆獨立接入不同 X 點且未與 DSW 資料線衝突'
      : !powerOk
        ? '請先完成電源與 S/S 接線'
        : [
            missingInputs.length > 0
              ? `以下輸入元件尚未正確接入 PLC：${missingInputs.join('、')}`
              : '',
            sharedInputConflicts.length > 0
              ? `偵測到多個輸入共用同一輸入點：${sharedInputConflicts.join('；')}，請分別接至獨立 X 點`
              : '',
          ]
            .filter(Boolean)
            .join('；'),
  });

  // 9. 交流輸出負載獨立驅動（MC1 / MC2 / PL1–PL3 / BZ）
  const loadErrors: string[] = [];
  if (powerOk) {
    const yOffSolve = solveWiring(netlist, normalInputs, {});
    const yAllSolve = solveWiring(netlist, normalInputs, allYTrue);
    const loadToY = new Map<string, string[]>();
    for (const loadId of acLoadIds) {
      if (yOffSolve.plantLoads[loadId] === true) {
        loadErrors.push(`${loadId} 在 PLC 全輸出 OFF 時即動作（疑為直連電源）`);
        continue;
      }
      if (yAllSolve.plantLoads[loadId] !== true) {
        loadErrors.push(`${loadId} 無法由 PLC 交流輸出點驅動`);
        continue;
      }
      const drivers: string[] = [];
      for (const yAddr of allOutAddrs) {
        const single = solveWiring(netlist, normalInputs, { [yAddr]: true });
        if (single.plantLoads[loadId] === true) drivers.push(yAddr);
      }
      loadToY.set(loadId, drivers);
      const outEntry = ioMapping.outputs.find((o) => o.loadIds.includes(loadId));
      const expectedDomain = powerSpec.loadPowerDomains[loadId] ?? 'AC';
      if (outEntry !== undefined && outEntry.powerDomain !== expectedDomain) {
        loadErrors.push(`${loadId} 須由 ${expectedDomain} 電源驅動，目前誤接至 ${outEntry.powerDomain}`);
      }
    }
    // 確保各主要負載具備獨立輸出點
    const usedY = new Map<string, string>();
    for (const [loadId, drivers] of loadToY.entries()) {
      if (drivers.length === 1) {
        const y = drivers[0]!;
        const prev = usedY.get(y);
        if (prev !== undefined) {
          loadErrors.push(`${loadId} 與 ${prev} 共用同一個輸出點 ${y}，須分別獨立控制`);
        } else {
          usedY.set(y, loadId);
        }
      }
    }
  } else {
    loadErrors.push('請先完成電源接線');
  }
  checks.push({
    id: 'CHECK_Q4_AC_LOADS',
    title: '現場交流輸出負載（MC1 / MC2 / PL1–PL3 / BZ）獨立控制',
    passed: powerOk && loadErrors.length === 0,
    detail:
      powerOk && loadErrors.length === 0
        ? 'MC1、MC2、PL1–PL3 與 BZ 均已獨立接入 AC 220V PLC 輸出點'
        : loadErrors.join('；'),
  });

  // 10. 交直流控制線色規範
  const colorDiags = hasShortOrConflict
    ? []
    : analyzeWireColors(netlist, { requireExplicitColor: true });
  const wireColorsPassed =
    !hasShortOrConflict && netlist.edges.length > 0 && colorDiags.length === 0;
  checks.push({
    id: 'CHECK_WIRE_COLORS',
    title: '交直流控制線色規範（AC 黃線 / DC・RS-485・DSW 藍線）',
    passed: wireColorsPassed,
    detail: wireColorsPassed
      ? '交流負載與受電均採黃線，直流輸入、稱重通訊、指撥選位與 HMI 均採藍線'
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
