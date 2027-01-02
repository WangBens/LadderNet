import { runTestbench, validateWiringStage, type GradeReport } from '@laddernet/core-grader';
import { extractIoMapping, type Netlist } from '@laddernet/core-wiring';
import {
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q1TestbenchSuite,
  q2TestbenchSuite,
  q3GoldenNetlist,
  q3TestbenchSuite,
  q4GoldenNetlist,
  q4TestbenchSuite,
  q5GoldenNetlist,
  q5TestbenchSuite,
  q6GoldenNetlistPnp,
  q6TestbenchSuite,
} from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import { createEmptyExamNetlist } from '../src/store/useWorkspaceStore.js';
import { classifyWiringAuditResult } from '../src/utils/auditPresentation.js';
import {
  FAIL_CODE_LABELS,
  getCandidateComponentLabel,
  summarizeGradeForCandidate,
  translateFailCode,
} from '../src/utils/graderPresentation.js';

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('Phase 3.6: 3-state wiring audit semantics (structured-data-first)', () => {
  beforeAll(async () => {
    await loadQuestionUi('q1');
  });

  it('classifies empty exam netlist as calm pending (0 errors, no wall of red alerts)', () => {
    const emptyNet = createEmptyExamNetlist('q1');
    const audit = validateWiringStage(emptyNet, 'q1');
    const ioMap = extractIoMapping(emptyNet);
    const res = classifyWiringAuditResult(audit, emptyNet, ioMap, true);

    expect(res.overallState).toBe('pending');
    expect(res.errorCount).toBe(0);
    expect(res.pendingCount).toBe(9); // 第 1 項「無短路」通過，其餘 9 項皆為中性待辦
    expect(res.passCount).toBe(1);
  });

  it('flags real wire color error & TH wired as NO as high-contrast error', () => {
    // 1. 故意將 AC 黃線改成 DC 藍線
    const badColorNet: Netlist = cloneJson(q1GoldenNetlist);
    const acEdge = badColorNet.edges.find((e) => e.wireColor === 'AC_YELLOW');
    expect(acEdge).toBeDefined();
    acEdge!.wireColor = 'DC_BLUE';

    const auditColor = validateWiringStage(badColorNet, 'q1');
    const resColor = classifyWiringAuditResult(
      auditColor,
      badColorNet,
      extractIoMapping(badColorNet),
      true,
    );
    expect(resColor.overallState).toBe('error');
    const colorCheck = resColor.checks.find((c) => c.item.id === 'CHECK_WIRE_COLORS');
    expect(colorCheck?.severity).toBe('error');

    // 2. 故意將 TH1 改接常開 NO（違反 §4.2）
    const badThNet: Netlist = cloneJson(q1GoldenNetlist);
    for (const n of badThNet.nodes) {
      if (n.componentId === 'TH1' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const auditTh = validateWiringStage(badThNet, 'q1');
    const resTh = classifyWiringAuditResult(
      auditTh,
      badThNet,
      extractIoMapping(badThNet),
      true,
    );
    const safetyCheck = resTh.checks.find(
      (c) => c.item.id === 'CHECK_INPUT_SAFETY_COMPLIANCE',
    );
    expect(safetyCheck?.severity).toBe('error');
  });

  it('classifies golden wiring as 10/10 pass', () => {
    const audit = validateWiringStage(q1GoldenNetlist, 'q1');
    const res = classifyWiringAuditResult(
      audit,
      q1GoldenNetlist,
      extractIoMapping(q1GoldenNetlist),
      true,
    );
    expect(res.overallState).toBe('pass');
    expect(res.passCount).toBe(10);
    expect(res.errorCount).toBe(0);
    expect(res.pendingCount).toBe(0);
  });
});

describe('Phase 3.6: candidate-friendly grader summary & Top-2 priority fixes', () => {
  it('produces clean PASS summary with 0 failed cases and empty priorityFixes', () => {
    const report = runTestbench(q1GoldenNetlist, q1GoldenLadderStl, q1TestbenchSuite);
    const summary = summarizeGradeForCandidate(report);

    expect(summary.passed).toBe(true);
    expect(summary.functionalCaseCount).toBe(11);
    expect(summary.failedPrimaryCaseCount).toBe(0);
    expect(summary.passedFunctionalCaseCount).toBe(11);
    expect(summary.compliancePassed).toBe(true);
    expect(summary.secondaryWithinLimit).toBe(true);
    expect(summary.priorityFixes).toHaveLength(0);
    expect(summary.prioritySummaryLine).toBeNull();
  });

  it('ranks Top-2 priority fix components with human-readable Chinese labels on FAIL', () => {
    // 故意以空程式交卷批改，驗證不合格摘要與 Top-2 優先修復排序
    const report = runTestbench(q1GoldenNetlist, { rungs: [] }, q1TestbenchSuite);
    const summary = summarizeGradeForCandidate(report);

    expect(summary.passed).toBe(false);
    expect(summary.failedPrimaryCaseCount).toBeGreaterThan(0);
    expect(summary.primaryHeadline).toContain('11 大項中');
    expect(summary.primaryHeadline).toContain('0 容錯');
    expect(summary.secondaryHeadline).toContain('門檻 ≤ 13 項');
    expect(summary.priorityFixes).toHaveLength(2);
    expect(summary.priorityFixes[0]!.primaryHits).toBeGreaterThan(0);
    expect(summary.prioritySummaryLine).toContain('建議先修好');
  });

  it('Phase 4.3: keeps unified counting consistent when a case fails ONLY secondary assertions & translates all fail codes', () => {
    const mockReport: GradeReport = {
      questionId: 'q2',
      passed: true,
      primaryPassed: 40,
      primaryTotal: 40,
      primaryFailed: 0,
      secondaryPassed: 19,
      secondaryTotal: 20,
      secondaryFailed: 1,
      secondaryMaxAllowed: 10,
      elapsedWallMs: 120,
      simulatedVirtualMs: 42000,
      caseResults: [
        {
          caseId: 'HMI',
          caseName: 'HMI 合規檢核',
          passed: true,
          primaryTotal: 5,
          primaryFailed: 0,
          secondaryTotal: 0,
          secondaryFailed: 0,
          failures: [],
        },
        {
          caseId: '一',
          caseName: '一、初始與自動交替抽水',
          passed: true,
          primaryTotal: 20,
          primaryFailed: 0,
          secondaryTotal: 10,
          secondaryFailed: 0,
          failures: [],
        },
        {
          caseId: '二',
          caseName: '二、過載與警報檢核',
          passed: false,
          primaryTotal: 15,
          primaryFailed: 0,
          secondaryTotal: 10,
          secondaryFailed: 1,
          failures: [
            {
              caseId: '二',
              caseName: '二、過載與警報檢核',
              tier: 'SECONDARY',
              failCode: 'ERR_Q2_SINGLE_OL_BZ_10S_AUTOSTOP',
              failedComponent: 'BZ',
              timeMs: 12000,
              expected: 'OFF',
              actual: 'ON',
              errorMsg: '單機過載 BZ 逾 10 秒未自動停響',
            },
          ],
        },
      ],
    };

    const summary = summarizeGradeForCandidate(mockReport);
    expect(summary.functionalCaseCount).toBe(2);
    expect(summary.fullyPassedFunctionalCount).toBe(1);
    expect(summary.primaryFailedCaseCount).toBe(0);
    expect(summary.secondaryOnlyFailedCaseCount).toBe(1);
    expect(
      summary.fullyPassedFunctionalCount +
        summary.primaryFailedCaseCount +
        summary.secondaryOnlyFailedCaseCount,
    ).toBe(summary.functionalCaseCount);
    expect(summary.primaryHeadline).toContain('1 大項含次要扣分');
    expect(summary.primaryHeadline).not.toContain('全數達成');

    // 所有內部錯誤碼與 FORCE_MC2 皆須轉譯為繁體中文，絕不裸露 ERR_* / MISSING_*
    const codes = [
      'ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC',
      'ERR_Q1_SR_CB1_REDUNDANCY',
      'ERR_HMI_SWITCHES',
      'MISSING_HMI_DC_POWER',
      'ERR_UNKNOWN_FUTURE_CODE',
    ];
    for (const c of codes) {
      const zh = translateFailCode(c);
      expect(zh).not.toMatch(/^(ERR_|MISSING_)/);
      expect(zh.length).toBeGreaterThan(2);
    }
    expect(getCandidateComponentLabel('FORCE_MC2')).toContain('強制吸合異常');
  });

  it('Hardening v2: Q3/Q4 shared-X conflicts (incl. MPG X3 & DSW X14) classify as red error, not gray pending', () => {
    // 1. Q3：COS2_2 併接 X15 與 COS2_1 共用，以及 COS2_1 撞 MPG X3 → CHECK_Q3_COS1_COS2 必為 error
    const q3Shared: Netlist = cloneJson(q3GoldenNetlist);
    q3Shared.edges = q3Shared.edges.map((e) =>
      e.id === 'e_in_cos2_2' ? { ...e, to: 'plc_x15' } : e,
    );
    const q3Res = classifyWiringAuditResult(
      validateWiringStage(q3Shared, 'q3'),
      q3Shared,
      extractIoMapping(q3Shared),
      false,
    );
    expect(q3Res.overallState).toBe('error');
    expect(q3Res.checks.find((c) => c.item.id === 'CHECK_Q3_COS1_COS2')?.severity).toBe('error');

    const q3MpgCollision: Netlist = cloneJson(q3GoldenNetlist);
    q3MpgCollision.edges = q3MpgCollision.edges.map((e) =>
      e.id === 'e_in_cos2_1' ? { ...e, to: 'plc_x3' } : e,
    );
    const q3MpgRes = classifyWiringAuditResult(
      validateWiringStage(q3MpgCollision, 'q3'),
      q3MpgCollision,
      extractIoMapping(q3MpgCollision),
      false,
    );
    expect(q3MpgRes.overallState).toBe('error');
    expect(q3MpgRes.checks.find((c) => c.item.id === 'CHECK_Q3_COS1_COS2')?.severity).toBe('error');

    // 2. Q4：PB1 衝突指撥資料線 DSW_BIT_1 (X14) → CHECK_Q4_FIELD_INPUTS 必為 error（不可誤歸為灰色 pending）
    const q4DswCollision: Netlist = cloneJson(q4GoldenNetlist);
    q4DswCollision.edges = q4DswCollision.edges.map((e) =>
      e.id === 'e_pb1_x6' ? { ...e, to: 'plc_x14' } : e,
    );
    const q4Res = classifyWiringAuditResult(
      validateWiringStage(q4DswCollision, 'q4'),
      q4DswCollision,
      extractIoMapping(q4DswCollision),
      true,
    );
    expect(q4Res.overallState).toBe('error');
    expect(q4Res.checks.find((c) => c.item.id === 'CHECK_Q4_FIELD_INPUTS')?.severity).toBe('error');
  });

  it('Hardening v2 + Phase 8.1: every failCode in q1..q6 testbench.json has an exact Chinese label in FAIL_CODE_LABELS', () => {
    const allSuites = [
      q1TestbenchSuite,
      q2TestbenchSuite,
      q3TestbenchSuite,
      q4TestbenchSuite,
      q5TestbenchSuite,
      q6TestbenchSuite,
    ];
    const missing: string[] = [];
    for (const suite of allSuites) {
      for (const testCase of suite.cases) {
        for (const step of testCase.steps) {
          if (step.failCode !== undefined && !(step.failCode in FAIL_CODE_LABELS)) {
            missing.push(`${suite.questionId}:${step.failCode}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('Hardening v3: Q5 golden passes CHECK_Q5_AC_LOADS, shared MC1/MC2 output under valid §6.2 interlock classifies as red error, and ERR_DOG_NOT_DARK_ON_NO has exact Chinese label', () => {
    // 1. Q5 黃金接線（含 §6.2 外部常閉互鎖與 PL1/PL2 輔點）→ CHECK_Q5_AC_LOADS 必為 pass 且無誤判常時通電
    const q5GoldenRes = classifyWiringAuditResult(
      validateWiringStage(q5GoldenNetlist, 'q5'),
      q5GoldenNetlist,
      extractIoMapping(q5GoldenNetlist),
      true,
    );
    expect(q5GoldenRes.overallState).toBe('pass');
    expect(q5GoldenRes.checks.find((c) => c.item.id === 'CHECK_Q5_AC_LOADS')?.severity).toBe(
      'pass',
    );

    // 2. Q5 保留完整 §6.2 互鎖（MC1↔MC2b、MC2↔MC1b），僅將 MC2 併接與 MC1 共用 Y11 → CHECK_Q5_AC_LOADS 必判紅色 error
    const q5SharedMcY: Netlist = cloneJson(q5GoldenNetlist);
    q5SharedMcY.edges = q5SharedMcY.edges.map((e) =>
      e.id === 'e_y12_cb2' ? { ...e, from: 'plc_y11' } : e,
    );
    const q5SharedAudit = validateWiringStage(q5SharedMcY, 'q5');
    expect(q5SharedAudit.checks.find((c) => c.id === 'CHECK_Q5_MC_INTERLOCK')?.passed).toBe(true);
    expect(q5SharedAudit.checks.find((c) => c.id === 'CHECK_Q5_AC_LOADS')?.passed).toBe(false);

    const q5SharedRes = classifyWiringAuditResult(
      q5SharedAudit,
      q5SharedMcY,
      extractIoMapping(q5SharedMcY),
      true,
    );
    expect(q5SharedRes.overallState).toBe('error');
    expect(q5SharedRes.checks.find((c) => c.item.id === 'CHECK_Q5_AC_LOADS')?.severity).toBe(
      'error',
    );

    // 3. ERR_DOG_NOT_DARK_ON_NO 須有精準繁中轉譯（不可落回預設泛用文字）
    const dogLabel = translateFailCode('ERR_DOG_NOT_DARK_ON_NO');
    expect(dogLabel).toContain('DOG');
    expect(dogLabel).toContain('Dark-ON');
    expect(dogLabel).not.toBe('系統檢核異常');
    expect(dogLabel).not.toBe('ERR_DOG_NOT_DARK_ON_NO');
  });

  it('Hardening v4: Q5 half-wired PL1 (via MC1a//MC1b) without PL2 stays gray pending on CHECK_Q5_PL_VIA_MC, and ERR_HMI_HMI_CHECK_* map to exact labels', () => {
    // 1. Q5 僅接妥 PL1（經 MC1a//MC1b）、完全未接 PL2 → CHECK_Q5_PL_VIA_MC 必須是中性灰 pending，不可誤亮紅燈
    const q5HalfPl: Netlist = cloneJson(q5GoldenNetlist);
    const pl2EdgeIds = new Set([
      'e_y2_mc2no2',
      'e_mc2no2_nc2_a',
      'e_mc2no2_pl2',
      'e_mc2nc2_pl2',
      'e_pl1_pl2',
      'e_pl2_pl3',
    ]);
    q5HalfPl.edges = q5HalfPl.edges.filter((e) => !pl2EdgeIds.has(e.id));
    // 保持 PL1 與 PL3 之後之中性線 N 連續（跳過尚未接線的 PL2）
    q5HalfPl.edges.push({
      id: 'e_pl1_pl3_skip_pl2',
      from: 'pl1_b',
      to: 'pl3_b',
      wireColor: 'AC_YELLOW',
    });

    const halfAudit = validateWiringStage(q5HalfPl, 'q5');
    expect(halfAudit.checks.find((c) => c.id === 'CHECK_Q5_PL_VIA_MC')?.passed).toBe(false);
    const halfRes = classifyWiringAuditResult(
      halfAudit,
      q5HalfPl,
      extractIoMapping(q5HalfPl),
      true,
    );
    expect(halfRes.checks.find((c) => c.item.id === 'CHECK_Q5_PL_VIA_MC')?.severity).toBe(
      'pending',
    );
    expect(halfRes.overallState).toBe('pending');

    // 對照組：若真的將 PL1 直連 Y1（旁路 MC1 輔點），則必須立刻判紅色 error
    const q5Pl1Direct: Netlist = cloneJson(q5HalfPl);
    q5Pl1Direct.edges.push({
      id: 'e_y1_pl1_bypass',
      from: 'plc_y1',
      to: 'pl1_a',
      wireColor: 'AC_YELLOW',
    });
    const directRes = classifyWiringAuditResult(
      validateWiringStage(q5Pl1Direct, 'q5'),
      q5Pl1Direct,
      extractIoMapping(q5Pl1Direct),
      true,
    );
    expect(directRes.checks.find((c) => c.item.id === 'CHECK_Q5_PL_VIA_MC')?.severity).toBe(
      'error',
    );

    // 2. runner.ts 產出的 5 條 Q2 HMI 單項錯誤碼必須各自精準轉譯，絕不落回泛用字串
    const lampsLabel = translateFailCode('ERR_HMI_HMI_CHECK_LAMPS');
    const colorsLabel = translateFailCode('ERR_HMI_HMI_CHECK_COLORS');
    expect(lampsLabel).toContain('指示燈');
    expect(lampsLabel).not.toBe('HMI 畫面合規檢核未過');
    expect(colorsLabel).toContain('配色');
    expect(colorsLabel).not.toBe('HMI 畫面合規檢核未過');
    expect(translateFailCode('ERR_HMI_HMI_CHECK_SWITCHES')).toContain('按鈕');
    expect(translateFailCode('ERR_HMI_HMI_CHECK_COS1')).toContain('COS1');
    expect(translateFailCode('ERR_HMI_HMI_CHECK_TEXTS')).toContain('文字');
  });

  it('Hardening v5: classifies Q4 CHECK_DSW_4DIGIT_BCD as red error on non-consecutive/duplicate DSW pins and gray pending when blank or half-wired without conflicts', async () => {
    await loadQuestionUi('q4');

    // 1. 非連續 DSW 資料線（X14 / X16 / X17 / X15，無短路）→ CHECK_DSW_4DIGIT_BCD 必須為紅色 error
    const nonConsecDsw: Netlist = cloneJson(q4GoldenNetlist);
    nonConsecDsw.edges = nonConsecDsw.edges.map((e) => {
      if (e.id === 'e_dsw_b2') return { ...e, to: 'plc_x16' };
      if (e.id === 'e_dsw_b4') return { ...e, to: 'plc_x17' };
      if (e.id === 'e_dsw_b8') return { ...e, to: 'plc_x15' };
      return e;
    });
    const nonConsecAudit = validateWiringStage(nonConsecDsw, 'q4');
    expect(nonConsecAudit.checks.find((c) => c.id === 'CHECK_DSW_4DIGIT_BCD')?.passed).toBe(false);
    const nonConsecRes = classifyWiringAuditResult(
      nonConsecAudit,
      nonConsecDsw,
      extractIoMapping(nonConsecDsw),
      true,
    );
    expect(nonConsecRes.checks.find((c) => c.item.id === 'CHECK_DSW_4DIGIT_BCD')?.severity).toBe(
      'error',
    );
    expect(nonConsecRes.overallState).toBe('error');

    // 2. 兩條 DSW 資料線並接至同一 X14（無短路）→ CHECK_DSW_4DIGIT_BCD 必須為紅色 error
    const dupDswX: Netlist = cloneJson(q4GoldenNetlist);
    dupDswX.edges = dupDswX.edges.map((e) =>
      e.id === 'e_dsw_b2' ? { ...e, to: 'plc_x14' } : e,
    );
    const dupRes = classifyWiringAuditResult(
      validateWiringStage(dupDswX, 'q4'),
      dupDswX,
      extractIoMapping(dupDswX),
      true,
    );
    expect(dupRes.checks.find((c) => c.item.id === 'CHECK_DSW_4DIGIT_BCD')?.severity).toBe('error');

    // 3. 空白 Q4 畫布 → CHECK_DSW_4DIGIT_BCD 維持中性灰 pending
    const emptyQ4 = createEmptyExamNetlist('q4');
    const emptyRes = classifyWiringAuditResult(
      validateWiringStage(emptyQ4, 'q4'),
      emptyQ4,
      extractIoMapping(emptyQ4),
      true,
    );
    expect(emptyRes.checks.find((c) => c.item.id === 'CHECK_DSW_4DIGIT_BCD')?.severity).toBe(
      'pending',
    );
    expect(emptyRes.overallState).toBe('pending');

    // 4. 僅接一半且無衝突（接好 BIT1->X14、BIT2->X15、DIG0->Y10，其餘尚未接）→ 維持中性灰 pending
    const halfDsw: Netlist = cloneJson(q4GoldenNetlist);
    const removeIds = new Set(['e_dsw_b4', 'e_dsw_b8', 'e_dsw_d1', 'e_dsw_d2', 'e_dsw_d3']);
    halfDsw.edges = halfDsw.edges.filter((e) => !removeIds.has(e.id));
    const halfRes = classifyWiringAuditResult(
      validateWiringStage(halfDsw, 'q4'),
      halfDsw,
      extractIoMapping(halfDsw),
      true,
    );
    expect(halfRes.checks.find((c) => c.item.id === 'CHECK_DSW_4DIGIT_BCD')?.severity).toBe(
      'pending',
    );
    expect(halfRes.overallState).toBe('pending');
  });

  it('Phase 8 Polish (#3): Q6 CHECK_Q6_DRIVE_SIGNALS classifies shared Y (INV_FWD+INV_SPS, SMC_START+MC1) and unpowered SMC_START COM as red error', async () => {
    await loadQuestionUi('q6');

    // 1. INV_FWD 與 INV_SPS 並接共用同一 Y14 → #9 必判紅色 error
    const sharedInvNet: Netlist = cloneJson(q6GoldenNetlistPnp);
    sharedInvNet.edges = sharedInvNet.edges.map((e) =>
      e.id === 'e_y15_inv_sps' ? { ...e, from: 'plc_y14' } : e,
    );
    const sharedInvAudit = validateWiringStage(sharedInvNet, 'q6', { plcInputType: 'PNP' });
    expect(
      sharedInvAudit.checks.find((c) => c.id === 'CHECK_Q6_DRIVE_SIGNALS')?.passed,
    ).toBe(false);
    const sharedInvRes = classifyWiringAuditResult(
      sharedInvAudit,
      sharedInvNet,
      extractIoMapping(sharedInvNet),
      true,
      'PNP',
    );
    expect(
      sharedInvRes.checks.find((c) => c.item.id === 'CHECK_Q6_DRIVE_SIGNALS')?.severity,
    ).toBe('error');
    expect(sharedInvRes.overallState).toBe('error');

    // 2. SMC_START 與 MC1 共用同一 Y11 → #9 必判紅色 error
    const sharedSmcMcNet: Netlist = cloneJson(q6GoldenNetlistPnp);
    sharedSmcMcNet.edges = sharedSmcMcNet.edges.map((e) =>
      e.id === 'e_y13_smc' ? { ...e, from: 'plc_y11' } : e,
    );
    const sharedSmcMcAudit = validateWiringStage(sharedSmcMcNet, 'q6', { plcInputType: 'PNP' });
    expect(
      sharedSmcMcAudit.checks.find((c) => c.id === 'CHECK_Q6_DRIVE_SIGNALS')?.passed,
    ).toBe(false);
    const sharedSmcMcRes = classifyWiringAuditResult(
      sharedSmcMcAudit,
      sharedSmcMcNet,
      extractIoMapping(sharedSmcMcNet),
      true,
      'PNP',
    );
    expect(
      sharedSmcMcRes.checks.find((c) => c.item.id === 'CHECK_Q6_DRIVE_SIGNALS')?.severity,
    ).toBe('error');
    expect(sharedSmcMcRes.overallState).toBe('error');

    // 3. SMC_START 改接於未供電（浮空 powerDomain='NONE'）之 COM5 輸出 Y16，且另一腳仍接 AC 中性線 → #9 必判紅色 error
    const floatingComNet: Netlist = cloneJson(q6GoldenNetlistPnp);
    floatingComNet.nodes.push(
      { id: 'plc_com5', type: 'PLC_COM', comGroup: 'COM5' },
      { id: 'plc_y16', type: 'PLC_OUT', address: 'Y16', comGroup: 'COM5' },
    );
    floatingComNet.edges = floatingComNet.edges.map((e) =>
      e.id === 'e_y13_smc' ? { ...e, from: 'plc_y16' } : e,
    );
    const floatingComAudit = validateWiringStage(floatingComNet, 'q6', { plcInputType: 'PNP' });
    expect(
      floatingComAudit.checks.find((c) => c.id === 'CHECK_Q6_DRIVE_SIGNALS')?.passed,
    ).toBe(false);
    const floatingComRes = classifyWiringAuditResult(
      floatingComAudit,
      floatingComNet,
      extractIoMapping(floatingComNet),
      true,
      'PNP',
    );
    expect(
      floatingComRes.checks.find((c) => c.item.id === 'CHECK_Q6_DRIVE_SIGNALS')?.severity,
    ).toBe('error');
    expect(floatingComRes.overallState).toBe('error');

    // 對照組：空白 Q6 畫布 #9 仍維持中性灰 pending
    const emptyQ6 = createEmptyExamNetlist('q6');
    const emptyQ6Res = classifyWiringAuditResult(
      validateWiringStage(emptyQ6, 'q6', { plcInputType: 'PNP' }),
      emptyQ6,
      extractIoMapping(emptyQ6),
      true,
      'PNP',
    );
    expect(
      emptyQ6Res.checks.find((c) => c.item.id === 'CHECK_Q6_DRIVE_SIGNALS')?.severity,
    ).toBe('pending');
  });
});
