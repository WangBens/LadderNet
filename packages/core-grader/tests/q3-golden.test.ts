import { compileLadderToDsl, PlcVM, type LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q3BuiltinHmi,
  q3GoldenLadderStl,
  q3GoldenNetlist,
  q3TestbenchSuite,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import { runTestbench, validateWiringStage } from '../src/index.js';

function convertQ3ToAxis1(
  netlist: Netlist,
  program: LadderProgram,
): { netlist: Netlist; program: LadderProgram } {
  const axis1Netlist: Netlist = {
    nodes: netlist.nodes,
    edges: netlist.edges.map((e) => {
      if (e.id === 'e_out_pp') return { ...e, from: 'plc_y0' };
      if (e.id === 'e_out_np') return { ...e, from: 'plc_y4' };
      return e;
    }),
  };

  // 將程式內軸二軟元件（Y1/Y5, M8350/M8353/M8354/M8359, D8350）鏡像為軸一（Y0/Y4, M8340/M8343/M8344/M8349, D8340）
  const rawJson = JSON.stringify(program)
    .replace(/"Y1"/g, '"Y0"')
    .replace(/"Y5"/g, '"Y4"')
    .replace(/"M8350"/g, '"M8340"')
    .replace(/"M8353"/g, '"M8343"')
    .replace(/"M8354"/g, '"M8344"')
    .replace(/"M8359"/g, '"M8349"')
    .replace(/"D8350"/g, '"D8340"');

  return {
    netlist: axis1Netlist,
    program: JSON.parse(rawJson) as LadderProgram,
  };
}

describe('Phase 5.1 第 3 題官方 9 大項（107 次要點）黃金接線／黃金 STL 與雙軸／6 大破壞變異測試', () => {
  it('軸二（Y1/Y5）黃金接線通過 10/10 接線審核，且黃金 STL 100% 滿分通過全部 9 大項與 §9 合規', () => {
    const wiringAudit = validateWiringStage(q3GoldenNetlist, 'q3');
    expect(wiringAudit.passed).toBe(true);
    expect(wiringAudit.passedCount).toBe(10);
    expect(wiringAudit.totalCount).toBe(10);

    const report = runTestbench(q3GoldenNetlist, q3GoldenLadderStl, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryTotal).toBe(107);
    expect(report.secondaryFailed).toBe(0);
    expect(report.secondaryMaxAllowed).toBe(22);
    expect(report.caseResults.find((c) => c.caseId === '合規')?.caseName).toContain('§9 其他規定');
  }, 15000);

  it('軸一（Y0/Y4）改線與改軸程式同樣 10/10 接線過關且 9/9 大項 100% 滿分通過', () => {
    const { netlist, program } = convertQ3ToAxis1(q3GoldenNetlist, q3GoldenLadderStl);
    const wiringAudit = validateWiringStage(netlist, 'q3');
    expect(wiringAudit.passed).toBe(true);

    const report = runTestbench(netlist, program, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryFailed).toBe(0);
  }, 15000);

  it('反例 1：拔除伺服 OPC (CN1-7) → 接線審核失敗且批改精準抓出滑台無實際位移', () => {
    const noOpcNet: Netlist = {
      nodes: q3GoldenNetlist.nodes,
      edges: q3GoldenNetlist.edges.filter((e) => e.id !== 'e_24v_opc'),
    };
    const audit = validateWiringStage(noOpcNet, 'q3');
    expect(audit.passed).toBe(false);

    const report = runTestbench(noOpcNet, q3GoldenLadderStl, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_SERVO_OPC_MISSING')).toBe(true);
  }, 15000);

  it('反例 2：拔除伺服 SG (CN1-24) → 接線審核失敗且 RDY 恆 OFF 批改不合格', () => {
    const noSgNet: Netlist = {
      nodes: q3GoldenNetlist.nodes,
      edges: q3GoldenNetlist.edges.filter((e) => e.id !== 'e_0v_sg'),
    };
    const audit = validateWiringStage(noSgNet, 'q3');
    expect(audit.passed).toBe(false);

    const report = runTestbench(noSgNet, q3GoldenLadderStl, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_SERVO_SG_MISSING')).toBe(true);
  }, 15000);

  it('反例 3：極限光電 LSL 拆掉 L→V+ 誤接為 Dark-ON (NO) → 觸發 §9 合規失敗', () => {
    const darkLslNet: Netlist = {
      nodes: q3GoldenNetlist.nodes,
      edges: q3GoldenNetlist.edges.filter((e) => e.id !== 'e_24v_lsl_l'),
    };
    const audit = validateWiringStage(darkLslNet, 'q3');
    expect(audit.passed).toBe(false);

    const report = runTestbench(darkLslNet, q3GoldenLadderStl, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_LIMIT_NOT_LIGHT_ON_NC')).toBe(true);
  }, 15000);

  it('反例 4：移除 A 點（M190）1Hz 閃爍 → 精準抓出肆／陸原點復歸閃爍異常', () => {
    const noABlinkProg: LadderProgram = {
      rungs: q3GoldenLadderStl.rungs.filter((r) => r.rungIndex !== 4),
    };
    const report = runTestbench(q3GoldenNetlist, noABlinkProg, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.secondaryFailed).toBeGreaterThan(0);
    expect(
      report.failures.some(
        (f) => f.failedComponent === 'M190' && f.failCode === 'ERR_Q3_HOME_HIGH_SPEED',
      ),
    ).toBe(true);
  }, 15000);

  it('反例 5：將送電與 EMS 解除延遲改為 1 秒（T1 K10 < 5 秒）→ 精準抓出壹／玖延遲保護失敗', () => {
    const shortDelayProg = JSON.parse(
      JSON.stringify(q3GoldenLadderStl).replace('"preset":50', '"preset":10'),
    ) as LadderProgram;
    const report = runTestbench(q3GoldenNetlist, shortDelayProg, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(
      report.failures.some(
        (f) =>
          f.failCode === 'ERR_Q3_POWER_ON_DELAY_EARLY' ||
          f.failCode === 'ERR_Q3_EMS_5S_DELAY_EARLY',
      ),
    ).toBe(true);
  }, 15000);

  it('反例 6：連續運轉按 STOP 誤改為中途立即跳回 S0 停機 → 精準抓出柒未完成本循環錯誤', () => {
    const abruptStopProg = JSON.parse(
      JSON.stringify(q3GoldenLadderStl),
    ) as LadderProgram;
    // 將 Rung 3（連續中按 STOP）輸出由 SET M12 篡改為立即 ZRST S10 S19 + SET S0
    abruptStopProg.rungs[3] = {
      rungIndex: 3,
      condition: abruptStopProg.rungs[3]!.condition,
      outputs: [
        { output: { type: 'COIL_ZRST', start: 'S10', end: 'S19' } },
        { output: { type: 'COIL_SET', operand: 'S0' } },
      ],
    };
    const report = runTestbench(q3GoldenNetlist, abruptStopProg, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(
      report.failures.some(
        (f) =>
          f.failCode === 'ERR_Q3_AUTO_STOP_NO_IMMEDIATE_HALT' ||
          f.failCode === 'ERR_Q3_AUTO_STOP_FINISH_AT_A',
      ),
    ).toBe(true);
  }, 15000);

  it('Hardening P1 反例 7：不同輸入共用同一 X 端子（COS2_1/COS2_2 併接 X15，或 COS2_1 誤接 MPG X3）→ 接線審核必敗並列出衝突端子', () => {
    // 1. COS2_2 改併接至 X15（與 COS2_1 共用）
    const sharedCosNet: Netlist = {
      nodes: q3GoldenNetlist.nodes,
      edges: q3GoldenNetlist.edges.map((e) =>
        e.id === 'e_in_cos2_2' ? { ...e, to: 'plc_x15' } : e,
      ),
    };
    const auditShared = validateWiringStage(sharedCosNet, 'q3');
    expect(auditShared.passed).toBe(false);
    const cosCheck = auditShared.checks.find((c) => c.id === 'CHECK_Q3_COS1_COS2');
    expect(cosCheck?.passed).toBe(false);
    expect(cosCheck?.detail).toContain('X15');

    // 2. COS2_1 誤接至 MPG 保留端子 X3
    const mpgCollisionNet: Netlist = {
      nodes: q3GoldenNetlist.nodes,
      edges: q3GoldenNetlist.edges.map((e) =>
        e.id === 'e_in_cos2_1' ? { ...e, to: 'plc_x3' } : e,
      ),
    };
    const auditMpg = validateWiringStage(mpgCollisionNet, 'q3');
    expect(auditMpg.passed).toBe(false);
    expect(auditMpg.checks.find((c) => c.id === 'CHECK_Q3_COS1_COS2')?.detail).toContain('X3');
  });

  it('Hardening P1 反例 8：將 JOG+ 長按計時器 T20 篡改為固定 K5 (0.5s) → 精準抓出未滿 TC 提前連續進給', () => {
    const mutated = JSON.parse(JSON.stringify(q3GoldenLadderStl)) as LadderProgram;
    const r31 = mutated.rungs.find((r) => r.rungIndex === 31);
    if (r31?.outputs[0]?.output.type === 'COIL_TMR') {
      r31.outputs[0].output.preset = 5;
      delete r31.outputs[0].output.presetOperand;
    }
    const report = runTestbench(q3GoldenNetlist, mutated, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q3_JOG_BEFORE_TC_PREMATURE')).toBe(
      true,
    );
  }, 15000);

  it('Hardening P1 反例 9：將寸動脈波數 D40 寫死 K1000（忽略 10mm 切換）→ 精準抓出 10mm 實走位移不符', () => {
    const mutated = JSON.parse(JSON.stringify(q3GoldenLadderStl)) as LadderProgram;
    const r6 = mutated.rungs.find((r) => r.rungIndex === 6);
    if (r6 !== undefined) {
      r6.outputs = r6.outputs.map((b) =>
        b.output.type === 'COIL_MATH' && b.output.d === 'D40'
          ? { output: { type: 'COIL_MOV', s: 'K1000', d: 'D40' } }
          : b,
      );
    }
    const report = runTestbench(q3GoldenNetlist, mutated, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q3_JOG_PLUS_STEP_10MM')).toBe(true);
  }, 15000);

  it('Hardening P1 反例 10：左極限觸發時誤封鎖 JOG+ 脫離 → 精準抓出 Case 伍左極限無法點動脫離', () => {
    const mutated = JSON.parse(JSON.stringify(q3GoldenLadderStl)) as LadderProgram;
    const r28 = mutated.rungs.find((r) => r.rungIndex === 28);
    // 在 JOG+ (SET S20) 條件誤串 X6，使觸及左極限 (!X6) 時無法按 JOG+ 脫離
    if (r28?.outputs[0]?.condition?.type === 'SERIES') {
      r28.outputs[0].condition.children.push({ type: 'CONTACT_NO', operand: 'X6' });
    }
    const report = runTestbench(q3GoldenNetlist, mutated, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q3_LSL_JOG_PLUS_ESCAPE')).toBe(true);
  }, 15000);

  it('Hardening P1 反例 11：對調連續運轉停留計時器 T1 (D136) 與 T2 (D137) → 精準抓出 Case 柒互異停留時間錯誤', () => {
    const mutated = JSON.parse(JSON.stringify(q3GoldenLadderStl)) as LadderProgram;
    for (const rung of mutated.rungs) {
      for (const b of rung.outputs) {
        if (b.output.type === 'COIL_TMR' && b.output.presetOperand === 'D136') {
          b.output.presetOperand = 'D137';
        } else if (b.output.type === 'COIL_TMR' && b.output.presetOperand === 'D137') {
          b.output.presetOperand = 'D136';
        }
      }
    }
    const report = runTestbench(q3GoldenNetlist, mutated, q3TestbenchSuite, {
      hmiConfig: q3BuiltinHmi,
    });
    expect(report.passed).toBe(false);
    expect(
      report.failures.some(
        (f) =>
          f.failCode === 'ERR_Q3_AUTO_LEAVE_B_AFTER_T1' ||
          f.failCode === 'ERR_Q3_AUTO_DWELL_C_T2',
      ),
    ).toBe(true);
  }, 15000);

  it('Hardening P0：Q3 寸動頻率 D104<=0 放開 JOG+ 正常退回 S2 不死鎖，且 S16 回原點觸左極限 (!X6) 退回 S0 不誤入 S17', () => {
    const vm = new PlcVM(compileLadderToDsl(q3GoldenLadderStl));
    // 1. D100=0 → D104=0，COS1=2 (X14=true)、RDY=true (X10=true)、LSL/LSR/EMS NC=true (X6/X7/X17=true)
    const jogBase = { X2: false, X6: true, X7: true, X10: true, X13: false, X14: true, X17: true };
    vm.step(jogBase, 20);
    vm.step(jogBase, 20);
    // 按下 JOG+ (M111=true) 進入 S20
    vm.writeHmiBit('M111', true);
    vm.step(jogBase, 20);
    expect(vm.getMemorySnapshot().S[20]).toBe(true);
    // 放開 JOG+ (M111=false)，即使 D104=0 (M20 未置位)，亦須安全退回 S2 不死鎖
    vm.writeHmiBit('M111', false);
    vm.step(jogBase, 20);
    expect(vm.getMemorySnapshot().S[2]).toBe(true);
    expect(vm.getMemorySnapshot().S[20]).toBe(false);

    // 2. 驗證 S16 循環回原點若誤觸左極限 (!X6) 獨立退回 S0（不可進入 S17）
    const vm2 = new PlcVM(compileLadderToDsl(q3GoldenLadderStl));
    const contIn = { X2: false, X6: true, X7: true, X10: true, X13: true, X14: false, X17: true };
    vm2.step(contIn, 20);
    vm2.writeDataRegister(121, 0, false); // B=0, C=0, D=0 → 快速穿越至 S16
    vm2.writeDataRegister(122, 0, false);
    vm2.writeDataRegister(123, 0, false);
    vm2.writeDataRegister(136, 0, false);
    vm2.writeDataRegister(137, 0, false);
    vm2.writeDataRegister(138, 0, false);
    vm2.writeDataRegister(141, 60, false);
    vm2.writeDataRegister(142, 60, false);
    vm2.writeDataRegister(143, 60, false);
    vm2.writeHmiBit('M101', true);
    for (let i = 0; i < 20; i += 1) {
      vm2.step(contIn, 20);
      if (i === 1) vm2.writeHmiBit('M101', false);
      if (vm2.getMemorySnapshot().S[16] === true) break;
    }
    expect(vm2.getMemorySnapshot().S[16]).toBe(true);
    // S16 中觸發左極限 (!X6) → 須退回 S0，不可進 S17
    vm2.step({ ...contIn, X6: false }, 20);
    expect(vm2.getMemorySnapshot().S[0]).toBe(true);
    expect(vm2.getMemorySnapshot().S[17]).toBeFalsy();
  });
});
