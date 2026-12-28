import { validateWiringStage } from '@laddernet/core-grader';
import { extractIoMapping } from '@laddernet/core-wiring';
import { q1GoldenNetlist, q2GoldenNetlist } from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  Q2_OFFICIAL_RUBRIC_ITEMS,
  Q2_TUTORIAL_UNITS,
} from '../src/data/q2ActionGuideData.js';
import { lookupQ2RagRule } from '../src/data/q2KnowledgeBase.js';
import {
  classifyWiringAuditResult,
  getNormalInputsForQuestion,
} from '../src/utils/auditPresentation.js';

describe('Q2 action guide, RAG & Safeguard #1 normalInputs separation', () => {
  it('provides 5 tutorial units and 9 official rubric items', () => {
    expect(Q2_TUTORIAL_UNITS).toHaveLength(5);
    expect(Q2_OFFICIAL_RUBRIC_ITEMS).toHaveLength(9);
  });

  it('matches Q2 RAG rules for §7.4, COS1, and dual overload', () => {
    const r = lookupQ2RagRule({
      tier: 'PRIMARY',
      failCode: 'ERR_Q2_OUTPUT_CONFIRM_CB1',
      failedComponent: 'CB1',
      timeMs: 2500,
      expected: 'ALL OFF',
      actual: 'MC1 ON',
      errorMsg: '輸出確認異常：CB1 跳開後 2 秒內未進入全綠燈鎖定',
    });
    expect(r.section).toContain('7.4');

    const cosRule = lookupQ2RagRule({
      tier: 'PRIMARY',
      failCode: 'ERR_Q2_AUTO_PUMP1_START',
      failedComponent: 'MC1',
      timeMs: 500,
      expected: 'MC1 ON',
      actual: 'MC1 OFF',
      errorMsg: '水塔低水位未啟動 #1 抽水機',
    });
    expect(cosRule.offlineChecklist.join(' ')).toContain('CMP');

    const dualOl = lookupQ2RagRule({
      tier: 'PRIMARY',
      failCode: 'ERR_Q2_DOUBLE_OL_BZ_NO_AUTOSTOP',
      failedComponent: 'BZ',
      timeMs: 11000,
      expected: '1Hz 斷續',
      actual: 'SILENT',
      errorMsg: '雙機過載 BZ 不應自動停響',
    });
    expect(dualOl.title).toContain('1Hz');
  });

  it('keeps Q1 and Q2 normalInputs strictly isolated (Safeguard #1)', () => {
    const q1 = getNormalInputsForQuestion('q1');
    const q2 = getNormalInputsForQuestion('q2');
    expect(q1.CB2).toBe(true);
    expect(q2.CB2).toBe(false);
    expect(q2.CB1).toBe(false);
    expect(q2.COS2).toBe(true);
    expect(q2.LS1D).toBe(false);
    expect(q2.LS1U).toBe(false);
  });

  it('classifies Q1 and Q2 golden netlists as pass with zero errors', () => {
    const q1Audit = validateWiringStage(q1GoldenNetlist, 'q1');
    expect(q1Audit.passed).toBe(true);
    const q1Pres = classifyWiringAuditResult(
      q1Audit,
      q1GoldenNetlist,
      extractIoMapping(q1GoldenNetlist),
      true,
    );
    expect(q1Pres.overallState).toBe('pass');
    expect(q1Pres.errorCount).toBe(0);

    const q2Audit = validateWiringStage(q2GoldenNetlist, 'q2');
    expect(q2Audit.passed).toBe(true);
    const q2Pres = classifyWiringAuditResult(
      q2Audit,
      q2GoldenNetlist,
      extractIoMapping(q2GoldenNetlist),
      true,
    );
    expect(q2Pres.overallState).toBe('pass');
    expect(q2Pres.errorCount).toBe(0);
  });

  it('flags missing HMI DC 24V power cleanly in Q2 audit presentation', () => {
    const broken = structuredClone(q2GoldenNetlist);
    broken.edges = broken.edges.filter((e) => e.id !== 'e_hmi_24v');
    const audit = validateWiringStage(broken, 'q2');
    expect(audit.passed).toBe(false);
    const hmiCheck = audit.checks.find((c) => c.id === 'CHECK_HMI_DC_POWER');
    expect(hmiCheck?.passed).toBe(false);

    const pres = classifyWiringAuditResult(
      audit,
      broken,
      extractIoMapping(broken),
      true,
    );
    expect(pres.overallState).not.toBe('pass');
    const classifiedHmi = pres.checks.find((c) => c.item.id === 'CHECK_HMI_DC_POWER');
    expect(classifiedHmi?.severity).toBeDefined();
  });

  it('flags missing CB1 series breaker cutoff in Q2 audit', () => {
    const broken = structuredClone(q2GoldenNetlist);
    // 直接把 Y1 跳過 CB1 接到 MC1
    broken.edges = broken.edges.filter(
      (e) => !(e.from === 'cb1_a' || e.to === 'cb1_a' || e.from === 'cb1_b' || e.to === 'cb1_b'),
    );
    broken.edges.push({
      id: 'e_bypass_cb1',
      from: 'plc_y1',
      to: 'mc1_a',
      wireColor: 'AC_YELLOW',
    });
    const audit = validateWiringStage(broken, 'q2');
    expect(audit.passed).toBe(false);
    const brkCheck = audit.checks.find((c) => c.id === 'CHECK_SERIES_BREAKER_CUTOFF');
    expect(brkCheck?.passed).toBe(false);
  });
});
