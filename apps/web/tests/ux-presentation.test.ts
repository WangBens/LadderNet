import { runTestbench, validateWiringStage, type GradeReport } from '@laddernet/core-grader';
import { extractIoMapping, type Netlist } from '@laddernet/core-wiring';
import {
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q1TestbenchSuite,
} from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import { createEmptyExamNetlist } from '../src/store/useWorkspaceStore.js';
import { classifyWiringAuditResult } from '../src/utils/auditPresentation.js';
import {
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
});
