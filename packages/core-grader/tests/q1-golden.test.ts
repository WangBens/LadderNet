import { describe, expect, it } from 'vitest';
import { compileLadderToDsl, PlcVM, type LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q1GoldenLadder,
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q1TestbenchSuite,
} from '@laddernet/questions';
import { runComplianceChecks, runTestbench } from '../src/index.js';

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

describe('Q1 01300-10802101 Headless Grader (11 official cases + §4 compliance + mutations)', () => {
  it('passes 100% of all 11 official cases and §4 compliance checks under 3000ms with golden solution', () => {
    const start = Date.now();
    const report = runTestbench(q1GoldenNetlist, q1GoldenLadder, q1TestbenchSuite, {
      nowMs: () => Date.now(),
    });
    const wallMs = Date.now() - start;

    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryTotal).toBe(65);
    expect(report.secondaryMaxAllowed).toBe(13);
    expect(report.secondaryFailed).toBe(0);
    expect(report.caseResults).toHaveLength(12); // §4 合規 + 壹~拾壹
    expect(wallMs).toBeLessThan(3000);
  }, 15000);

  it('Mutation A: catches missing TH1 overload clearing logic in Cases 陸 & 柒', () => {
    const brokenLadder = cloneJson<LadderProgram>(q1GoldenLadder);
    // 移除 rungIndex=2（TH1 跳脫且 M2 運轉時進入 M2 清料）並改為全停
    brokenLadder.rungs = brokenLadder.rungs.map((r) =>
      r.rungIndex === 2
        ? {
            ...r,
            outputs: [{ output: { type: 'COIL_ZRST', start: 'M0', end: 'M10' } }],
          }
        : r,
    );

    const report = runTestbench(q1GoldenNetlist, brokenLadder, q1TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(report.primaryFailed).toBeGreaterThan(0);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q1_FULL_TH1_M2M3')).toBe(true);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q1_M1M2_TH1_M2_ONLY')).toBe(true);
  });

  it('Mutation B: catches missing remaining-time continuation across EMO in Case 伍', () => {
    const brokenLadder = cloneJson<LadderProgram>(q1GoldenLadder);
    // 破壞 rungIndex=0：急停時把 T250~T254 一起清空（破壞積算計時器剩餘時間延續）
    const r0 = brokenLadder.rungs.find((r) => r.rungIndex === 0);
    if (r0 !== undefined) {
      r0.outputs.push({ output: { type: 'COIL_ZRST', start: 'T250', end: 'T254' } });
    }

    const report = runTestbench(q1GoldenNetlist, brokenLadder, q1TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(
      report.failures.some(
        (f) =>
          f.failCode === 'ERR_Q1_EMO_RESUME_M1M2' ||
          f.failCode === 'ERR_Q1_EMO_REMAINING_TIME',
      ),
    ).toBe(true);
  });

  it('Mutation C: catches PB6(EMO) bypassing Safety Relay directly into PLC_IN (§4.4 + Case 拾壹)', () => {
    const brokenNetlist = cloneJson<Netlist>(q1GoldenNetlist);
    // 將原本 SR 13-14 -> X6 改為直接接 PB6 NC -> X6
    brokenNetlist.nodes.push(
      { id: 'pb6_nc_a', type: 'CONTACT_PIN', componentId: 'PB6', contactType: 'NC', contactIndex: 0, pin: 'A' },
      { id: 'pb6_nc_b', type: 'CONTACT_PIN', componentId: 'PB6', contactType: 'NC', contactIndex: 0, pin: 'B' },
    );
    brokenNetlist.edges = brokenNetlist.edges.filter((e) => e.id !== 'e_x6_sr');
    brokenNetlist.edges.push(
      { id: 'e_bad_emo_a', from: 'pwr_24v', to: 'pb6_nc_a', wireColor: 'DC_BLUE' },
      { id: 'e_bad_emo_b', from: 'pb6_nc_b', to: 'plc_x6', wireColor: 'DC_BLUE' },
    );

    const report = runTestbench(brokenNetlist, q1GoldenLadder, q1TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_EMO_DIRECT_TO_PLC')).toBe(true);
  });

  it('Mutation D: catches PL1 directly driven by PLC bypassing MC1 auxiliary contact (§4.1)', () => {
    const brokenNetlist = cloneJson<Netlist>(q1GoldenNetlist);
    brokenNetlist.edges = brokenNetlist.edges.filter(
      (e) => e.id !== 'e_y11_mc1a' && e.id !== 'e_mc1a_pl1',
    );
    brokenNetlist.edges.push({ id: 'e_direct_pl1', from: 'plc_y11', to: 'pl1_a', wireColor: 'AC_YELLOW' });

    const compliance = runComplianceChecks(brokenNetlist, q1TestbenchSuite.complianceChecks);
    expect(compliance.failures.some((f) => f.failCode === 'ERR_PL_DIRECT_PLC_DRIVE' && f.failedComponent === 'PL1')).toBe(true);
  });

  it('Mutation E: catches unwired TH1 or TH1 wired as NO instead of Fail-Safe NC (§4.2)', () => {
    // 1. TH1 未接線防呆（不可誤判合格！）
    const unwiredNetlist = cloneJson<Netlist>(q1GoldenNetlist);
    unwiredNetlist.edges = unwiredNetlist.edges.filter((e) => e.id !== 'e_x11_th1');
    const unwiredCheck = runComplianceChecks(unwiredNetlist, q1TestbenchSuite.complianceChecks);
    expect(
      unwiredCheck.failures.some(
        (f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC' && f.failedComponent === 'TH1',
      ),
    ).toBe(true);

    // 2. TH1 誤接為 NO 接點
    const noTh1Netlist = cloneJson<Netlist>(q1GoldenNetlist);
    for (const node of noTh1Netlist.nodes) {
      if (node.componentId === 'TH1') {
        node.contactType = 'NO';
      }
    }
    const noCheck = runComplianceChecks(noTh1Netlist, q1TestbenchSuite.complianceChecks);
    expect(
      noCheck.failures.some(
        (f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC' && f.failedComponent === 'TH1',
      ),
    ).toBe(true);
  });

  it('Mutation F: catches in-phase PL1/PL4 flashing during PB1 clearing', () => {
    const brokenLadder = cloneJson<LadderProgram>(q1GoldenLadder);
    // 故意將 rungIndex=23 的 M31 分支改成 M8013（與 PL1 同相而非反相 !M8013）
    const r23 = brokenLadder.rungs.find((r) => r.rungIndex === 23);
    if (r23?.condition?.type === 'PARALLEL') {
      const m31Branch = r23.condition.children[1];
      if (m31Branch?.type === 'SERIES' && m31Branch.children[1]?.type === 'CONTACT_NC') {
        m31Branch.children[1] = { type: 'CONTACT_NO', operand: 'M8013' };
      }
    }

    const report = runTestbench(q1GoldenNetlist, brokenLadder, q1TestbenchSuite);
    expect(report.secondaryFailed).toBeGreaterThan(0);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q1_STOP_STAGE1')).toBe(true);
  });

  it('Phase 3: Q1 STL step-ladder golden solution passes 100% of all 11 official cases (157/157 primary, 0/65 secondary)', () => {
    const start = Date.now();
    const report = runTestbench(q1GoldenNetlist, q1GoldenLadderStl, q1TestbenchSuite, {
      nowMs: () => Date.now(),
    });
    const wallMs = Date.now() - start;

    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryTotal).toBe(157);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryTotal).toBe(65);
    expect(report.secondaryFailed).toBe(0);
    expect(report.caseResults).toHaveLength(12);
    expect(wallMs).toBeLessThan(3000);
  });

  it('Hardening P0: Q1 STL standby (S20) blocks PB1/PB2 transitions while Safety Relay SR (X6) is tripped (EMO latched)', () => {
    const vm = new PlcVM(compileLadderToDsl(q1GoldenLadderStl));
    // 1. 正常開機進入待機 S20 + S80（TH1-3 NC=true, PB1 NC=true, PB2 NO=false, SR=true）
    vm.step({ X1: true, X2: false, X6: true, X11: true, X12: true, X13: true, X16: true, X17: false }, 20);
    vm.step({ X1: true, X2: false, X6: true, X11: true, X12: true, X13: true, X16: true, X17: false }, 20);
    expect(vm.getMemorySnapshot().S[20]).toBe(true);
    expect(vm.getMemorySnapshot().S[80]).toBe(true);

    // 2. 待機中壓下 EMO（X6=false → 進入 S81 急停遮罩），此時誤按 PB2 (X2=true) 或 PB1 (X1=false) 不可偷轉出 S20
    vm.step({ X1: true, X2: true, X6: false, X11: true, X12: true, X13: true, X16: true, X17: false }, 20);
    vm.step({ X1: false, X2: false, X6: false, X11: true, X12: true, X13: true, X16: true, X17: false }, 20);
    const snap = vm.getMemorySnapshot();
    expect(snap.S[20]).toBe(true);
    expect(snap.S[21]).toBeFalsy();
    expect(snap.S[31]).toBeFalsy();
    expect(snap.S[81]).toBe(true);
  });
});
