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
  type QuestionWiringSpec,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
} from './shared.js';

export const Q5_WIRING_NORMAL_INPUTS: Record<string, boolean> = {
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
};

export const Q5_WIRING_ACTUATED_INPUTS: Record<string, boolean> = {
  ...Q5_WIRING_NORMAL_INPUTS,
  COS: true,
  PB1: true,
  PB2: true,
  PB3: true,
  LS1: true,
  LS2: true,
  PH: true,
  TH: true,
};

/**
 * 01300 第五題「自動門開閉控制」（01300-10802105）第 1 關外部接線 10 大項審核器：
 * - FX3U-32MR（AC 220V 受電、內建 DC 24V / 0V、無 HMI、無須外掛 PSU）
 * - §6.1：PL1/PL2 須經對應 MC1/MC2 輔助接點（同時容許單輸出 MCa//MCb 與雙輸出 MCa+MCb，禁止 PLC 直驅）
 * - §6.2：MC1 與 MC2 外部常閉硬體互鎖（MC1 串 MC2b、MC2 串 MC1b）
 * - §6.3：TH 積熱電驛採 1b NC 斷線即跳脫
 * - §6.5：MC1a/MC2a 回饋接入獨立 X 點、CB1/CB2 常閉測試斷路器串接於 MC1/MC2 線圈迴路
 */
export function validateQ5WiringStage(
  netlist: Netlist,
  ioMapping: IoMappingReport,
  spec: QuestionWiringSpec,
  powerSpec: QuestionWiringPowerSpec,
  questionId = 'q5',
): WiringStageValidationResult {
  const checks: WiringStageCheckItem[] = [];
  const { allOutAddrs, allYTrue } = collectOutputAddresses(netlist);
  const normalInputs = Q5_WIRING_NORMAL_INPUTS;
  const actuatedInputs = Q5_WIRING_ACTUATED_INPUTS;

  // === 1. 無交直流短路、混接、雙 DC 衝突與非法八進位位址 ===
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
    title: '無交直流短路、混接與電源極性衝突',
    passed: !hasShortOrConflict,
    detail: !hasShortOrConflict
      ? 'DC 24V 與 AC 220V 雙電源域靜態及全動作探測皆無短路、混接與電源衝突'
      : criticalDiags[0]?.message ?? '偵測到電源短路、交直流混接或位址衝突',
  });

  // === 2. PLC AC 220V 受電（本題使用 FX3U-32MR 內建 DC 24V，不強制外掛 PSU） ===
  const hasPlcAcTerminals =
    netlist.nodes.some((n) => n.type === 'PLC_AC_L') &&
    netlist.nodes.some((n) => n.type === 'PLC_AC_N');
  const plcAcOk = !hasPlcAcTerminals || ioMapping.plcAcPowered;
  const powerOk = !hasShortOrConflict && plcAcOk;

  checks.push({
    id: 'CHECK_PLC_AC_POWER',
    title: 'PLC 交流受電（AC 220V L / N）',
    passed: powerOk,
    detail: powerOk
      ? 'PLC 左側 L / N 端子已正確接入 AC 220V 控制電源（可直接使用內建 DC 24V/0V）'
      : hasShortOrConflict
        ? '請先排除短路或交直流混接'
        : 'PLC 左側 L / N 尚未接入控制電源 AC 220V（請使用交流黃線）',
  });

  // === 3. S/S 輸入共用端直流極性明確（Sink 或 Source） ===
  const ssValid = ioMapping.polarity === 'SINK' || ioMapping.polarity === 'SOURCE';
  const ssPassed = powerOk && ssValid;

  checks.push({
    id: 'CHECK_SS_POWER',
    title: 'PLC 輸入共用端 S/S 直流電源接線',
    passed: ssPassed,
    detail: ssPassed
      ? `已偵測：${ioMapping.polarityLabel}`
      : hasShortOrConflict
        ? '請先排除短路或交直流混接'
        : !plcAcOk
          ? '請先接通 PLC 交流電源'
          : '尚未將 PLC 的 S/S 端子以直流藍線接至 +24V（Sink 漏型）或 0V（Source 源型）',
  });

  // === 4. 必備 10 組輸入元件獨立接入 PLC X 輸入點 ===
  const missingInputs: string[] = [];
  const xToInputs = new Map<string, string[]>();
  const canProbeInputs = ssPassed;

  if (canProbeInputs) {
    for (const compId of spec.requiredInputs) {
      const toggledVal = !Boolean(normalInputs[compId]);
      const probe = solveWiring(netlist, { ...normalInputs, [compId]: toggledVal }, {});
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

  checks.push({
    id: 'CHECK_Q5_REQUIRED_INPUTS',
    title: `必備輸入元件獨立接入（${requiredInputsLabel}）`,
    passed: inputsPassed,
    detail: inputsPassed
      ? `全 ${spec.requiredInputs.length} 組必備輸入（含 MC1/MC2 輸出確認回饋與 PH 光電）皆已獨立接入 PLC X 端子`
      : !canProbeInputs
        ? '請先完成 PLC 受電與 S/S 接線'
        : missingInputs.length > 0
          ? `尚未完整接入 PLC 輸入點：${missingInputs.join('、')}`
          : `偵測到多個輸入共用同一輸入點：${sharedInputConflicts.join('；')}，請分別接至獨立 X 點`,
  });

  // === 5. §6.3 積熱電驛 TH 採 1b (NC) Fail-Safe 斷線即跳脫 ===
  const thComp = runComplianceChecks(netlist, {
    clauseLabel: '§6 其它規定',
    failSafeNcComponents: spec.failSafeNcComponents,
  });
  const thPassed = canProbeInputs && thComp.failures.length === 0;

  checks.push({
    id: 'CHECK_Q5_TH_FAILSAFE_NC',
    title: '§6.3 積熱電驛 TH 採 1b (NC) 斷線即跳脫保護',
    passed: thPassed,
    detail: thPassed
      ? 'TH 積熱電驛已採常閉 b 接點（NC），跳脫或斷線皆等同過載保護'
      : !canProbeInputs
        ? '請先完成 PLC 受電與 S/S 接線'
        : thComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 6. 必備 7 組交流負載受控與 Y/COM 電源域匹配（特化互鎖探測＋支援 PL1/PL2 單/雙輸出接法） ===
  const loadErrors: string[] = [];
  const yToDrivenLoads = new Map<string, Set<string>>();

  const probeInputForLoad = (loadId: string): Record<string, boolean>[] => {
    if (loadId === 'PL1') {
      // PL1 同時負責正轉閃爍（MC1=ON）與門全開恆亮（MC1=OFF），兩個狀態均須可受 PLC 輸出點亮
      return [
        { ...normalInputs, MC1: true, MC2: false },
        { ...normalInputs, MC1: false, MC2: false },
      ];
    }
    if (loadId === 'PL2') {
      // PL2 同時負責反轉閃爍（MC2=ON）與門全閉恆亮（MC2=OFF），兩個狀態均須可受 PLC 輸出點亮
      return [
        { ...normalInputs, MC1: false, MC2: true },
        { ...normalInputs, MC1: false, MC2: false },
      ];
    }
    // MC1 / MC2 因有 §6.2 外部互鎖，探測時雙方須維持 false（避免同時 true 互相切斷）
    return [{ ...normalInputs, MC1: false, MC2: false }];
  };

  if (powerOk) {
    const comExpectedDomains = new Map<string, Set<'AC' | 'DC'>>();

    for (const loadId of spec.requiredLoads) {
      const probeVectors = probeInputForLoad(loadId);
      const driverYSet = new Set<string>();
      let stuckOn = false;
      let missingStateNote: string | null = null;

      for (let vIdx = 0; vIdx < probeVectors.length; vIdx += 1) {
        const vec = probeVectors[vIdx]!;
        const yOffRes = solveWiring(netlist, vec, {});
        if (yOffRes.plantLoads[loadId] === true) {
          stuckOn = true;
          break;
        }
        const stateDrivers: string[] = [];
        for (const yAddr of allOutAddrs) {
          const singleRes = solveWiring(netlist, vec, { [yAddr]: true });
          if (singleRes.plantLoads[loadId] === true) {
            stateDrivers.push(yAddr);
            driverYSet.add(yAddr);
          }
        }
        if (stateDrivers.length === 0) {
          if (loadId === 'PL1') {
            missingStateNote =
              vIdx === 0
                ? 'PL1 在 MC1 吸合（正轉運轉）時無法由 PLC 輸出點亮（請檢查 MC1a 輔助接點）'
                : 'PL1 在 MC1 釋放（門全開）時無法由 PLC 輸出點亮（請檢查 MC1b 並聯或獨立 Y 迴路）';
          } else if (loadId === 'PL2') {
            missingStateNote =
              vIdx === 0
                ? 'PL2 在 MC2 吸合（反轉運轉）時無法由 PLC 輸出點亮（請檢查 MC2a 輔助接點）'
                : 'PL2 在 MC2 釋放（門全閉）時無法由 PLC 輸出點亮（請檢查 MC2b 並聯或獨立 Y 迴路）';
          } else {
            missingStateNote = `${loadId} 尚未構成完整受控交流迴路（請確認 COM 接 AC L、負載回 AC N 與串聯接點）`;
          }
        }
      }

      if (stuckOn) {
        loadErrors.push(`${loadId} 未經 PLC 輸出即常時通電`);
        continue;
      }
      if (missingStateNote !== null) {
        loadErrors.push(missingStateNote);
        continue;
      }

      const expectedDomain = powerSpec.loadPowerDomains[loadId] ?? 'AC';
      for (const yAddr of driverYSet) {
        const set = yToDrivenLoads.get(yAddr) ?? new Set<string>();
        set.add(loadId);
        yToDrivenLoads.set(yAddr, set);

        const mapped = ioMapping.outputs.find((o) => o.address === yAddr);
        if (mapped !== undefined) {
          const domSet = comExpectedDomains.get(mapped.comGroup) ?? new Set<'AC' | 'DC'>();
          domSet.add(expectedDomain);
          comExpectedDomains.set(mapped.comGroup, domSet);
          if (mapped.powerDomain !== expectedDomain) {
            loadErrors.push(
              `${loadId}(${yAddr}/${mapped.comGroup}) 額定為 AC 220V，但該 COM 誤接 ${mapped.powerDomain} 電源`,
            );
          }
        }
      }
    }

    for (const [yAddr, loads] of yToDrivenLoads.entries()) {
      if (loads.size > 1) {
        loadErrors.push(`${Array.from(loads).join(' / ')} 共用同一個輸出點 ${yAddr}，須分別獨立控制`);
      }
    }
    for (const [comGroup, domSet] of comExpectedDomains.entries()) {
      if (domSet.size > 1) {
        loadErrors.push(`共用端 ${comGroup} 混接 AC 與 DC 負載，請分組接線`);
      }
    }
  } else {
    loadErrors.push('請先完成 PLC 交流電源接線');
  }

  const requiredLoadsLabel = spec.requiredLoads.join(' / ');
  checks.push({
    id: 'CHECK_Q5_AC_LOADS',
    title: `交流輸出負載與 Y/COM 電源域匹配（${requiredLoadsLabel}）`,
    passed: powerOk && loadErrors.length === 0,
    detail:
      powerOk && loadErrors.length === 0
        ? `全 ${spec.requiredLoads.length} 組交流負載（${requiredLoadsLabel}）皆受控且接入 AC 220V COM 群組`
        : loadErrors.join('；'),
  });

  // === 7. §6.1 PL1/PL2 須經 MC1/MC2 輔助接點（禁止 PLC 直驅） ===
  const plMcComp = runComplianceChecks(netlist, {
    clauseLabel: '§6 其它規定',
    plMcViaContactsPairs: [
      { lampId: 'PL1', contactorId: 'MC1' },
      { lampId: 'PL2', contactorId: 'MC2' },
    ],
  });
  const plMcPassed = powerOk && plMcComp.failures.length === 0;

  checks.push({
    id: 'CHECK_Q5_PL_VIA_MC',
    title: '§6.1 PL1 / PL2 運轉指示經 MC1 / MC2 輔助接點（禁直驅）',
    passed: plMcPassed,
    detail: plMcPassed
      ? 'PL1 與 PL2 均經對應 MC1 / MC2 輔助接點控制（無 PLC 直接點亮旁路）'
      : !powerOk
        ? '請先完成 PLC 交流電源接線'
        : plMcComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 8. §6.2 MC1 與 MC2 雙向外部常閉硬體互鎖 ===
  const interlockComp = runComplianceChecks(netlist, {
    clauseLabel: '§6 其它規定',
    mcInterlockPairs: [['MC1', 'MC2']],
  });
  const interlockPassed = powerOk && interlockComp.failures.length === 0;

  checks.push({
    id: 'CHECK_Q5_MC_INTERLOCK',
    title: '§6.2 MC1 與 MC2 外部常閉硬體互鎖（MC1↔MC2b / MC2↔MC1b）',
    passed: interlockPassed,
    detail: interlockPassed
      ? 'MC1 與 MC2 線圈均已正確串接對向常閉輔助接點（MC2b / MC1b），防止正反轉同時激磁短路'
      : !powerOk
        ? '請先完成 PLC 交流電源接線'
        : interlockComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 9. §6.5 線圈串接測試斷路器（CB1→MC1 / CB2→MC2） ===
  const breakerErrors: string[] = [];
  const breakerPairs = spec.seriesBreakerLoads ?? [
    { breakerId: 'CB1', loadId: 'MC1' },
    { breakerId: 'CB2', loadId: 'MC2' },
  ];
  if (powerOk) {
    for (const pair of breakerPairs) {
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
          `${pair.breakerId} 閉合時 ${pair.loadId} 無法得電，請確認串接方向與交流迴路`,
        );
      } else if (trippedRes.plantLoads[pair.loadId] === true) {
        breakerErrors.push(
          `${pair.breakerId} 跳開時 ${pair.loadId} 仍得電，請將 ${pair.breakerId} (NC) 串接於 ${pair.loadId} 線圈迴路中`,
        );
      }
    }
  } else {
    breakerErrors.push('請先完成 PLC 交流電源接線');
  }

  checks.push({
    id: 'CHECK_Q5_SERIES_BREAKERS',
    title: '§6.5 輸出確認測試斷路器串聯切斷（CB1→MC1、CB2→MC2）',
    passed: powerOk && breakerErrors.length === 0,
    detail:
      powerOk && breakerErrors.length === 0
        ? 'CB1→MC1 與 CB2→MC2 均正確串接常閉測試斷路器，跳開時可獨立切斷對應接觸器線圈'
        : breakerErrors.join('；'),
  });

  // === 10. 交直流控制線色規範（DC 藍線 / AC 黃線） ===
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
      ? '全數直流輸入控制線（含 MC1a/MC2a 回饋）均採藍線，交流受電與輸出負載線均採黃線'
      : hasShortOrConflict
        ? '請先排除短路或交直流混接後再檢查線色'
        : netlist.edges.length === 0
          ? '畫布尚無任何導線（DC 迴路請用藍線、AC 受電與輸出請用黃線）'
          : colorDiags
              .slice(0, 3)
              .map((d) => d.message)
              .join('；'),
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
