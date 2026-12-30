import type { LadderProgram } from '@laddernet/core-plc';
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
});
