import { solveWiring, type Netlist } from '@laddernet/core-wiring';
import type { ComplianceCheckConfig, FailureReportItem } from './types.js';

const DEFAULT_CLAUSE_LABEL = '§4 其它規定';

function resolveComplianceCaseName(config?: ComplianceCheckConfig): string {
  if (config?.caseName !== undefined && config.caseName.trim() !== '') {
    return config.caseName;
  }
  const clause = config?.clauseLabel ?? DEFAULT_CLAUSE_LABEL;
  return `硬體與接線合規檢核（${clause}）`;
}

function recordsEqual(
  a: Record<string, boolean>,
  b: Record<string, boolean>,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (Boolean(a[key]) !== Boolean(b[key])) {
      return false;
    }
  }
  return true;
}

/**
 * 執行 Q1_GROUND_TRUTH.md §4「其它規定」之無 I/O 綁定黑箱合規探測：
 * 1. §4.1 PL1~PL3 運轉指示不得脫離對應 MC 實體輔助接點由 PLC 單獨直驅。
 * 2. §4.4 PB6(EMO) 不得直連 PLC 輸入點，須經安全電驛介入。
 * 3. §4.2 TH1~TH3 須為 NC 斷線即跳脫（同時確認正常 !== 跳脫以防止未接線誤判合格）。
 */
export function runComplianceChecks(
  netlist: Netlist,
  config?: ComplianceCheckConfig,
): { total: number; failures: FailureReportItem[]; caseName: string } {
  const caseName = resolveComplianceCaseName(config);
  if (config === undefined) {
    return { total: 0, failures: [], caseName };
  }

  const failures: FailureReportItem[] = [];
  let total = 0;

  // 建立所有合法八進位輸出 Y0~Y17 全 ON 之探測向量
  const allYTrue: Record<string, boolean> = {};
  for (const node of netlist.nodes) {
    if (node.type === 'PLC_OUT' && node.address !== undefined) {
      allYTrue[node.address] = true;
    }
  }

  const baseNormalInputs: Record<string, boolean> = {
    NFB: true,
    CB1: false,
    CB2: false,
    PB1: false,
    PB2: false,
    PB3: false,
    PB4: false,
    PB5: false,
    PB6: false,
    EMO: false,
    EMS: false,
    COS: false,
    COS_1: false,
    COS_2: false,
    COS2: true,
    COS4_1: true,
    COS4_2: false,
    COS5: true,
    SMC_OL: false,
    INV_OL: false,
    SMC_BYPASS: false,
    PXS1: false,
    PXS2: false,
    PXS3: false,
    PXS4: false,
    PXS5: false,
    PXS6: false,
    LT1: true,
    LT2: true,
    LT3: true,
    LS1D: false,
    LS1U: false,
    LS1: false,
    LS2: false,
    PH: false,
    TH: false,
    TH1: false,
    TH2: false,
    TH3: false,
    SR: true,
    MC1: false,
    MC2: false,
    MC3: false,
  };

  // 1. §4.1 PL1~PL3 不得脫離 MC 輔助接點由 PLC 直驅（Q1：單純串接 MCa）
  if (config.plMcPairs !== undefined) {
    for (let i = 0; i < config.plMcPairs.length; i += 1) {
      const pair = config.plMcPairs[i];
      if (pair === undefined) continue;
      total += 1;

      const probe = solveWiring(
        netlist,
        { ...baseNormalInputs, [pair.contactorId]: false },
        allYTrue,
      );
      if (probe.plantLoads[pair.lampId] === true) {
        failures.push({
          caseName,
          stepIndex: i,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_PL_DIRECT_PLC_DRIVE',
          errorMsg: `${pair.lampId} 違反 §4.1 規定：當 ${pair.contactorId} 未吸合時仍可由 PLC 輸出單獨點亮，須串接 ${pair.contactorId} 實體常開輔助接點`,
          failedComponent: pair.lampId,
          expected: `${pair.contactorId}=OFF 時 ${pair.lampId} 必須為 OFF`,
          actual: `${pair.lampId} 被 PLC 直接點亮 (ON)`,
        });
      }
    }
  }

  // 1B. §6.1 PL1/PL2 須經對應 MC 輔助接點（Q5：同時容許單輸出 MCa//MCb 與雙輸出 MCa+MCb，禁止 PLC 直驅）
  // 嚴格保留外部螺絲共線跨接：僅將 contactorId 的內部 NO/NC 接點邏輯斷開（保留 CONTACT_PIN 節點與所有導線邊）
  if (config.plMcViaContactsPairs !== undefined) {
    for (const pair of config.plMcViaContactsPairs) {
      total += 1;

      const whenMcOn = solveWiring(
        netlist,
        { ...baseNormalInputs, [pair.contactorId]: true },
        allYTrue,
      );
      const openedMcNetlist: Netlist = {
        nodes: netlist.nodes.map((n) =>
          n.type === 'CONTACT_PIN' && n.componentId === pair.contactorId
            ? { ...n, componentId: undefined }
            : n,
        ),
        edges: netlist.edges,
      };
      const whenAllMcContactsOpen = solveWiring(
        openedMcNetlist,
        { ...baseNormalInputs, [pair.contactorId]: false },
        allYTrue,
      );

      if (whenAllMcContactsOpen.plantLoads[pair.lampId] === true) {
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_PL_DIRECT_PLC_DRIVE',
          errorMsg: `${pair.lampId} 違反 §6.1 規定：存在未經 ${pair.contactorId} 實體輔助接點即由 PLC 輸出直接點亮之路徑（須經 ${pair.contactorId} 輔助接點控制）`,
          failedComponent: pair.lampId,
          expected: `邏輯斷開 ${pair.contactorId} 全部內部接點時 ${pair.lampId} 必須熄滅`,
          actual: `${pair.lampId} 繞過 ${pair.contactorId} 接點仍被 PLC 直接點亮`,
        });
      } else if (whenMcOn.plantLoads[pair.lampId] !== true) {
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_PL_DIRECT_PLC_DRIVE',
          errorMsg: `${pair.lampId} 違反 §6.1 規定：當 ${pair.contactorId} 吸合運轉時無法透過 ${pair.contactorId}a 常開輔助接點點亮`,
          failedComponent: pair.lampId,
          expected: `${pair.contactorId}=ON 時 ${pair.lampId} 應可經 ${pair.contactorId}a 點亮`,
          actual: `${pair.contactorId}=ON 時 ${pair.lampId} 無法點亮（疑缺接 ${pair.contactorId}a 輔點）`,
        });
      }
    }
  }

  // 1C. §6.2 接觸器雙向外部常閉硬體互鎖（Q5：MC1 串 MC2b、MC2 串 MC1b）
  if (config.mcInterlockPairs !== undefined) {
    for (const [mcA, mcB] of config.mcInterlockPairs) {
      total += 1;
      const bothIdle = solveWiring(
        netlist,
        { ...baseNormalInputs, [mcA]: false, [mcB]: false },
        allYTrue,
      );
      const bEnergized = solveWiring(
        netlist,
        { ...baseNormalInputs, [mcA]: false, [mcB]: true },
        allYTrue,
      );
      const aEnergized = solveWiring(
        netlist,
        { ...baseNormalInputs, [mcA]: true, [mcB]: false },
        allYTrue,
      );

      if (bothIdle.plantLoads[mcA] !== true || bothIdle.plantLoads[mcB] !== true) {
        const unwired = [
          bothIdle.plantLoads[mcA] !== true ? mcA : '',
          bothIdle.plantLoads[mcB] !== true ? mcB : '',
        ]
          .filter(Boolean)
          .join('、');
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_MC_INTERLOCK_MISSING',
          errorMsg: `${unwired} 線圈尚未構成完整交流受控迴路，無法驗證 §6.2 外部硬體互鎖`,
          failedComponent: unwired || mcA,
          expected: `${mcA} 與 ${mcB} 互鎖閉合且 PLC 輸出 ON 時皆可受電`,
          actual: `${unwired} 無法受電`,
        });
      } else if (bEnergized.plantLoads[mcA] === true || aEnergized.plantLoads[mcB] === true) {
        const missingSides: string[] = [];
        if (bEnergized.plantLoads[mcA] === true) {
          missingSides.push(`${mcA} 線圈未串接 ${mcB}b 常閉互鎖`);
        }
        if (aEnergized.plantLoads[mcB] === true) {
          missingSides.push(`${mcB} 線圈未串接 ${mcA}b 常閉互鎖`);
        }
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_MC_INTERLOCK_MISSING',
          errorMsg: `違反 §6.2 規定（${mcA} 與 ${mcB} 須做外部連鎖）：${missingSides.join('；')}`,
          failedComponent: bEnergized.plantLoads[mcA] === true ? mcA : mcB,
          expected: `${mcB}=ON 時 ${mcA} 必斷電，且 ${mcA}=ON 時 ${mcB} 必斷電`,
          actual: missingSides.join('；'),
        });
      }
    }
  }

  // 2. §4.4 EMO/PB6 不得直連 PLC 輸入點，須經安全電驛
  if (config.emoForbiddenDirectIds !== undefined && config.emoForbiddenDirectIds.length > 0) {
    total += 1;
    const forbiddenSet = new Set(config.emoForbiddenDirectIds);
    const emoPinIds = new Set(
      netlist.nodes
        .filter(
          (n) =>
            n.type === 'CONTACT_PIN' &&
            n.componentId !== undefined &&
            forbiddenSet.has(n.componentId),
        )
        .map((n) => n.id),
    );
    const plcInIds = new Set(
      netlist.nodes.filter((n) => n.type === 'PLC_IN').map((n) => n.id),
    );

    if (emoPinIds.size > 0 && plcInIds.size > 0) {
      // 在純導線無向圖（不跨電源）中檢查 EMO 接點是否連通至任一 PLC_IN
      const adj = new Map<string, string[]>();
      const powerIds = new Set(
        netlist.nodes
          .filter(
            (n) =>
              n.type === 'POWER_POS' ||
              n.type === 'POWER_GND' ||
              n.type === 'PSU_DC_POS' ||
              n.type === 'PSU_DC_GND' ||
              n.type === 'POWER_AC_L' ||
              n.type === 'POWER_AC_N',
          )
          .map((n) => n.id),
      );
      for (const edge of netlist.edges) {
        if (powerIds.has(edge.from) || powerIds.has(edge.to)) {
          continue;
        }
        const a = adj.get(edge.from) ?? [];
        a.push(edge.to);
        adj.set(edge.from, a);
        const b = adj.get(edge.to) ?? [];
        b.push(edge.from);
        adj.set(edge.to, b);
      }

      const visited = new Set<string>(emoPinIds);
      const queue = [...emoPinIds];
      let foundDirect = false;
      while (queue.length > 0 && !foundDirect) {
        const cur = queue.shift();
        if (cur === undefined) break;
        for (const next of adj.get(cur) ?? []) {
          if (plcInIds.has(next)) {
            foundDirect = true;
            break;
          }
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }

      if (foundDirect) {
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_EMO_DIRECT_TO_PLC',
          errorMsg: 'PB6(EMO) 違反 §4.4 規定：急停接點直接連接至 PLC 輸入端，須改經安全電驛模組（SR）控制',
          failedComponent: 'PB6',
          expected: 'PB6(EMO) 僅透過安全電驛模組（SR）介入控制迴路',
          actual: '偵測到 PB6(EMO) 直接接線至 PLC_IN',
        });
      }
    }
  }

  // 3. §4.2 TH1~TH3 須為 NC 斷線即跳脫（含未接線防呆：normal !== tripped 且 broken === tripped）
  if (config.failSafeNcComponents !== undefined) {
    for (const compId of config.failSafeNcComponents) {
      total += 1;

      const normalRes = solveWiring(
        netlist,
        { ...baseNormalInputs, [compId]: false },
        {},
      );
      const trippedRes = solveWiring(
        netlist,
        { ...baseNormalInputs, [compId]: true },
        {},
      );

      // 模擬該積熱電驛接點開路／斷線：僅斷開該元件本身之動態接點（保留螺絲端子上的共線逐點串接）
      const brokenNetlist: Netlist = {
        nodes: netlist.nodes.map((n) =>
          n.type === 'CONTACT_PIN' && n.componentId === compId
            ? { ...n, componentId: undefined }
            : n,
        ),
        edges: netlist.edges,
      };
      const brokenRes = solveWiring(
        brokenNetlist,
        { ...baseNormalInputs, [compId]: false },
        {},
      );

      const isWiredToPlc = !recordsEqual(normalRes.plcInputs, trippedRes.plcInputs);
      const breakEqualsTrip = recordsEqual(brokenRes.plcInputs, trippedRes.plcInputs);

      if (!isWiredToPlc) {
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_TH_NOT_FAILSAFE_NC',
          errorMsg: `${compId} 未正確接線至 PLC 輸入迴路（正常狀態與跳脫狀態之 PLC 輸入完全相同）`,
          failedComponent: compId,
          expected: `${compId} 正常與跳脫時對應 PLC 輸入狀態應改變`,
          actual: '未偵測到 PLC 輸入變化（疑為未接線或漏接 S/S 電源）',
        });
      } else if (!breakEqualsTrip) {
        const isEms =
          compId === 'EMS' || compId === 'EMO' || compId === 'PB4' || compId === 'PB6';
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_TH_NOT_FAILSAFE_NC',
          errorMsg: isEms
            ? `${compId} 違反規定：急停接點斷線時未等同急停動作（須使用 NC b 接點 Fail-Safe 接法）`
            : `${compId} 違反規定：控制接點斷線時未等同過載跳脫（須使用 NC b 接點 Fail-Safe 接法）`,
          failedComponent: compId,
          expected: '斷線狀態之 PLC 輸入 === 跳脫狀態之 PLC 輸入（NC）',
          actual: '斷線狀態不等同跳脫狀態（疑為誤接 NO 接點）',
        });
      }
    }
  }

  // 4. Phase 5.1（§9 其他規定）：四端子槽型光電感測器 Light-ON NC（L→V+）與 Dark-ON NO（L 懸空）
  const baseServoProbe =
    (config.lightOnNcSensors && config.lightOnNcSensors.length > 0) ||
    (config.darkOnNoSensors && config.darkOnNoSensors.length > 0) ||
    config.requireServoOpc === true ||
    config.requireServoSg === true ||
    config.requireMpgX5Free === true
      ? solveWiring(netlist, baseNormalInputs, {})
      : null;

  if (config.lightOnNcSensors !== undefined) {
    for (const sensorId of config.lightOnNcSensors) {
      total += 1;
      const mode = baseServoProbe?.servoChannel?.sensorModes[sensorId];
      if (mode !== 'LIGHT_ON_NC') {
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_LIMIT_NOT_LIGHT_ON_NC',
          errorMsg: `${sensorId} 違反 §9 安全失效規定：極限光電感測器須將 L 腳接至 V+（Light-ON / NC 斷線即保護），目前為 ${mode ?? '未供電'}`,
          failedComponent: sensorId,
          expected: `${sensorId} 接成 Light-ON (NC)，遮光或斷線時 PLC 輸入斷開`,
          actual: mode === 'DARK_ON_NO' ? '誤接為 Dark-ON (NO)' : '未接妥電源或訊號線',
        });
      }
    }
  }

  if (config.darkOnNoSensors !== undefined) {
    for (const sensorId of config.darkOnNoSensors) {
      total += 1;
      const mode = baseServoProbe?.servoChannel?.sensorModes[sensorId];
      if (mode !== 'DARK_ON_NO') {
        failures.push({
          caseName,
          stepIndex: total - 1,
          timeMs: 0,
          tier: 'PRIMARY',
          failCode: 'ERR_DOG_NOT_DARK_ON_NO',
          errorMsg: `${sensorId} 原點槽型光電感測器須採 Dark-ON (NO，L 腳懸空)，目前為 ${mode ?? '未供電'}`,
          failedComponent: sensorId,
          expected: `${sensorId} 接成 Dark-ON (NO)`,
          actual: mode === 'LIGHT_ON_NC' ? '誤接為 Light-ON (NC)' : '未接妥電源或訊號線',
        });
      }
    }
  }

  if (config.requireServoOpc === true) {
    total += 1;
    if (baseServoProbe?.servoChannel?.opcPowered !== true) {
      failures.push({
        caseName,
        stepIndex: total - 1,
        timeMs: 0,
        tier: 'PRIMARY',
        failCode: 'ERR_SERVO_OPC_MISSING',
        errorMsg: '伺服驅動器 CN1-7 (OPC) 未接妥 DC 24V+，PLC 脈波無法驅動實體滑台移動',
        failedComponent: 'SERVO',
        expected: 'CN1-7 (OPC) 連接 DC 24V+',
        actual: 'OPC 未供電（開路）',
      });
    }
  }

  if (config.requireServoSg === true) {
    total += 1;
    if (baseServoProbe?.servoChannel?.sgGrounded !== true) {
      failures.push({
        caseName,
        stepIndex: total - 1,
        timeMs: 0,
        tier: 'PRIMARY',
        failCode: 'ERR_SERVO_SG_MISSING',
        errorMsg: '伺服驅動器 CN1-24 (SG) 未接妥 DC 0V，導致 SON 無法激磁且 RDY 恆 OFF',
        failedComponent: 'SERVO',
        expected: 'CN1-24 (SG) 連接 DC 0V',
        actual: 'SG 未接地（開路）',
      });
    }
  }

  if (config.requireMpgX5Free === true) {
    total += 1;
    if (baseServoProbe?.servoChannel?.mpgX5Occupied === true) {
      failures.push({
        caseName,
        stepIndex: total - 1,
        timeMs: 0,
        tier: 'PRIMARY',
        failCode: 'MPG_X5_CONFLICT',
        errorMsg: '高速計數器 C253 保留 X5，禁止將其他外部訊號接入 X5',
        failedComponent: 'MPG',
        expected: 'X5 端子空置未接線',
        actual: '偵測到 X5 遭其他導線佔用',
      });
    }
  }

  // 5. Phase 8.1（§七）：檢核 3 線式 PNP/NPN 近接開關供電正確且與 PLC S/S 極性匹配
  if (config.requireProxWiringValid === true) {
    const proxProbe = solveWiring(netlist, baseNormalInputs, {});
    const sensors = Object.values(proxProbe.proxChannel?.sensors ?? {});
    if (sensors.length === 0) {
      total += 1;
      failures.push({
        caseName,
        stepIndex: total - 1,
        timeMs: 0,
        tier: 'PRIMARY',
        failCode: 'PROX_POWER_MISSING',
        errorMsg: '未偵測到第 6 題 3 線式近接開關（PXS1–PXS6）接線',
        failedComponent: 'PXS1',
        expected: 'PXS1–PXS6 均已正確接妥 DC 24V 與對應極性之 PLC S/S',
        actual: '查無近接開關端子',
      });
    } else {
      for (const s of sensors) {
        total += 1;
        if (s.powerState === 'REVERSED') {
          failures.push({
            caseName,
            stepIndex: total - 1,
            timeMs: 0,
            tier: 'PRIMARY',
            failCode: 'PROX_POWER_REVERSED',
            errorMsg: `${s.componentId}（${s.polarity}）違反 §七 規定：DC 24V 電源反接（V+ 須接 +24V、V- 須接 0V）`,
            failedComponent: s.componentId,
            expected: `${s.componentId} V+ 接 +24V、V- 接 0V`,
            actual: '電源極性反接',
          });
        } else if (s.powerState !== 'OK' || s.outInputAddress === null) {
          failures.push({
            caseName,
            stepIndex: total - 1,
            timeMs: 0,
            tier: 'PRIMARY',
            failCode: 'PROX_POWER_MISSING',
            errorMsg: `${s.componentId}（${s.polarity}）尚未完整接入 DC 24V 電源或 OUT 訊號線`,
            failedComponent: s.componentId,
            expected: `${s.componentId} V+/V-/OUT 均接妥`,
            actual: s.powerState === 'UNPOWERED' ? '缺 DC 24V 供電' : 'OUT 未接入 PLC X',
          });
        } else if (!s.polarityMatchesSs) {
          failures.push({
            caseName,
            stepIndex: total - 1,
            timeMs: 0,
            tier: 'PRIMARY',
            failCode: 'PROX_POLARITY_MISMATCH',
            errorMsg: `${s.componentId}（${s.polarity}）違反 §七 規定：與 PLC 輸入共用端 S/S 極性不符（${
              s.polarity === 'PNP' ? 'PNP 須配 S/S → 0V' : 'NPN 須配 S/S → +24V'
            }）`,
            failedComponent: s.componentId,
            expected: s.polarity === 'PNP' ? 'S/S 接 0V（源型）' : 'S/S 接 +24V（漏型）',
            actual: 'S/S 極性與近接開關型式不符',
          });
        }
      }
    }
  }

  return { total, failures, caseName };
}
