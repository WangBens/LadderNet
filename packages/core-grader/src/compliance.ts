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
    PB6: false,
    EMO: false,
    EMS: false,
    COS: false,
    COS2: true,
    COS4_1: true,
    COS4_2: false,
    COS5: true,
    LT1: true,
    LT2: true,
    LT3: true,
    LS1D: false,
    LS1U: false,
    TH: false,
    TH1: false,
    TH2: false,
    TH3: false,
    SR: true,
    MC1: false,
    MC2: false,
    MC3: false,
  };

  // 1. §4.1 PL1~PL3 不得脫離 MC 輔助接點由 PLC 直驅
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
        const isEms = compId === 'EMS' || compId === 'EMO' || compId === 'PB4';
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

  return { total, failures, caseName };
}
