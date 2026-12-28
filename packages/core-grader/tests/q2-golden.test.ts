import { describe, expect, it } from 'vitest';
import type { LadderProgram } from '@laddernet/core-plc';
import { validateHmiConfig } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q2GoldenHmi,
  q2GoldenLadderStl,
  q2GoldenNetlist,
  q2TestbenchSuite,
} from '@laddernet/questions';
import { runTestbench, validateWiringStage } from '../src/index.js';

function cloneLadder(program: LadderProgram): LadderProgram {
  return JSON.parse(JSON.stringify(program)) as LadderProgram;
}

function cloneNetlist(netlist: Netlist): Netlist {
  return JSON.parse(JSON.stringify(netlist)) as Netlist;
}

describe('01300 Question 2 (兩部抽水機控制) Golden Assets & Negative Mutations', () => {
  it('passes Q2 Stage 1 wiring audit 9/9 and HMI config validation 5/5', () => {
    const wiringAudit = validateWiringStage(q2GoldenNetlist, 'q2');
    expect(wiringAudit.passed, JSON.stringify(wiringAudit.checks, null, 2)).toBe(true);
    expect(wiringAudit.passedCount).toBe(wiringAudit.totalCount);
    expect(wiringAudit.ioMapping.hmiDcPowered).toBe(true);
    expect(wiringAudit.ioMapping.hmiPoweredByPsu).toBe(true);
    expect(wiringAudit.ioMapping.polarity).toBe('SOURCE');

    const hmiAudit = validateHmiConfig(q2GoldenHmi, 'q2');
    expect(hmiAudit.passed, JSON.stringify(hmiAudit.checks, null, 2)).toBe(true);
    expect(hmiAudit.passedCount).toBe(5);
  });

  it('passes 100% of Q2 full black-box testbench (9 cases, 0 primary & 0 secondary failures)', () => {
    const report = runTestbench(q2GoldenNetlist, q2GoldenLadderStl, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(report.failures, JSON.stringify(report.failures, null, 2)).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryFailed).toBe(0);
    expect(report.primaryTotal).toBeGreaterThan(20);
    expect(report.secondaryTotal).toBeGreaterThan(20);
  });

  it('catches mutation: double-overload BZ mistakenly auto-stops at 10s (must stay 1Hz until PB1)', () => {
    const mutated = cloneLadder(q2GoldenLadderStl);
    const s102 = mutated.rungs.find((r) => r.stlState === 'S102');
    expect(s102).toBeDefined();
    // 故意在雙機過載 S102 加上 T101 K100 並於 10 秒後切斷 BZ
    s102!.outputs = [
      { output: { type: 'COIL_ZRST', start: 'S10', end: 'S99' } },
      { output: { type: 'COIL_TMR', operand: 'T102', preset: 100 } },
      {
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NC', operand: 'T102' },
            { type: 'CONTACT_NO', operand: 'M8013' },
          ],
        },
        output: { type: 'COIL_OUT', operand: 'Y0' },
      },
      {
        condition: { type: 'CONTACT_NO', operand: 'M1' },
        output: { type: 'COIL_SET', operand: 'S103' },
      },
      {
        condition: { type: 'CONTACT_NO', operand: 'M34' },
        output: { type: 'COIL_SET', operand: 'S0' },
      },
    ];

    const report = runTestbench(q2GoldenNetlist, mutated, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(
      report.failures.some((f) => f.failCode === 'ERR_Q2_DOUBLE_OL_BZ_NO_AUTOSTOP'),
    ).toBe(true);
  });

  it('catches mutation: PB1 fails to silence double-overload BZ', () => {
    const mutated = cloneLadder(q2GoldenLadderStl);
    const s102 = mutated.rungs.find((r) => r.stlState === 'S102');
    expect(s102).toBeDefined();
    s102!.outputs = s102!.outputs.filter(
      (b) => !(b.output.type === 'COIL_SET' && b.output.operand === 'S103'),
    );

    const report = runTestbench(q2GoldenNetlist, mutated, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(
      report.failures.some((f) => f.failCode === 'ERR_Q2_DOUBLE_OL_PB1_SILENCE'),
    ).toBe(true);
  });

  it('catches mutation: removing §7.4(1) output confirmation fails CB1 trip & FORCE_MC2 checks', () => {
    const mutated = cloneLadder(q2GoldenLadderStl);
    // 移除 T99 -> SET S300
    mutated.rungs = mutated.rungs.filter((r) => r.rungIndex !== 7);

    const report = runTestbench(q2GoldenNetlist, mutated, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(report.passed).toBe(false);
    expect(
      report.failures.some((f) => f.failCode === 'ERR_Q2_OUTPUT_CONFIRM_CB1'),
    ).toBe(true);
  });

  it('catches mutation: removing §7.4(2) unrunning motor TH trip lock fails Case 9', () => {
    const mutated = cloneLadder(q2GoldenLadderStl);
    // 移除主母線未運轉 TH 檢核 Rung 5
    mutated.rungs = mutated.rungs.filter((r) => r.rungIndex !== 5);

    const report = runTestbench(q2GoldenNetlist, mutated, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(report.passed).toBe(false);
    expect(
      report.failures.some((f) => f.failCode === 'ERR_Q2_UNRUNNING_TH_LOCK'),
    ).toBe(true);
  });

  it('catches mutation: disconnecting external PSU -> HMI DC 24V power fails wiring audit and black-box grade', () => {
    const broken = cloneNetlist(q2GoldenNetlist);
    broken.edges = broken.edges.filter((e) => e.id !== 'e_hmi_24v');

    const wiringAudit = validateWiringStage(broken, 'q2');
    expect(wiringAudit.passed).toBe(false);
    expect(
      wiringAudit.checks.find((c) => c.id === 'CHECK_HMI_DC_POWER')?.passed,
    ).toBe(false);

    const report = runTestbench(broken, q2GoldenLadderStl, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'MISSING_HMI_DC_POWER')).toBe(
      true,
    );
  });

  it('catches mutation: wiring TH1 as NO instead of Fail-Safe NC fails §7.3 compliance', () => {
    const broken = cloneNetlist(q2GoldenNetlist);
    for (const node of broken.nodes) {
      if (node.componentId === 'TH1') {
        node.contactType = 'NO';
      }
    }

    const wiringAudit = validateWiringStage(broken, 'q2');
    expect(wiringAudit.passed).toBe(false);
    expect(
      wiringAudit.checks.find((c) => c.id === 'CHECK_INPUT_SAFETY_COMPLIANCE')?.passed,
    ).toBe(false);

    const report = runTestbench(broken, q2GoldenLadderStl, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(report.passed).toBe(false);
    expect(
      report.failures.some(
        (f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC' && f.failedComponent === 'TH1',
      ),
    ).toBe(true);
  });
});
