import { validateWiringStage } from '@laddernet/core-grader';
import { extractIoMapping, type Netlist } from '@laddernet/core-wiring';
import { q5GoldenNetlist, q5TestbenchSuite } from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import {
  createQ5BaseNodes,
  createQ5NodesForComponent,
  Q5_COMPONENT_CATALOG,
} from '../src/store/q5WiringCatalog.js';
import { createEmptyExamNetlist } from '../src/store/useWorkspaceStore.js';
import {
  getLobbyProgressSummary,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
  type StorageLike,
} from '../src/store/workspacePersistence.js';
import { classifyWiringAuditResult } from '../src/utils/auditPresentation.js';
import { buildDeviceCommentMap } from '../src/utils/deviceComments.js';
import { translateFailCode } from '../src/utils/graderPresentation.js';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Phase 7.2: Q5 Registration, 2-Unit FX3U-32MR 1:1 Pins, 3-State Audit, Comments & Grader Translations', () => {
  beforeAll(async () => {
    await loadQuestionUi('q5');
  });

  it('registers Q5 with 4 stages, no HMI, no external PSU, FX3U_32MR and 100% matched 95 pin IDs', async () => {
    const q5Ui = await loadQuestionUi('q5');
    expect(q5Ui.hasHmi).toBe(false);
    expect(q5Ui.builtinHmi).toBeUndefined();
    expect(q5Ui.hasExternalPsu).toBe(false);
    expect(q5Ui.hasHmiPowerUnit).toBe(false);
    expect(q5Ui.hasServoDrive).toBe(false);
    expect(q5Ui.hasTraditionalDemo).toBe(false);
    expect(q5Ui.plcModel).toBe('FX3U_32MR');
    expect(q5Ui.stageWiringCheckCount).toBe(10);
    expect(q5Ui.complianceClauseLabel).toBe('§6 其它規定');
    expect(q5Ui.functionalCaseCountLabel).toBe('12 大項');

    // 確認 2 座常駐主體 + 25 顆現場元件與 golden-netlist.json 全數 95 節點 1:1 對應
    const generatedIds = new Set<string>(createQ5BaseNodes().map((n) => n.id));
    for (const item of Q5_COMPONENT_CATALOG) {
      for (const n of createQ5NodesForComponent(item.id, item.goldenContactType)) {
        generatedIds.add(n.id);
      }
    }
    const goldenIds = new Set(q5GoldenNetlist.nodes.map((n) => n.id));
    expect(Q5_COMPONENT_CATALOG.length).toBe(25);
    expect(generatedIds.size).toBe(goldenIds.size);
    for (const id of goldenIds) {
      expect(generatedIds.has(id), `遺漏節點 ${id}`).toBe(true);
    }

    // 黃金接線審核 10/10 全過
    const audit = validateWiringStage(q5GoldenNetlist, 'q5');
    expect(audit.passed).toBe(true);
    expect(audit.passedCount).toBe(10);
    expect(audit.totalCount).toBe(10);
  });

  it('classifies blank Q5 canvas as 0 red errors and detects TH NO, PL direct drive & missing interlock as red errors', () => {
    const emptyNet = createEmptyExamNetlist('q5');
    const emptyAudit = validateWiringStage(emptyNet, 'q5');
    const emptySummary = classifyWiringAuditResult(
      emptyAudit,
      emptyNet,
      extractIoMapping(emptyNet),
      true,
    );
    expect(emptySummary.passCount).toBe(1);
    expect(emptySummary.errorCount).toBe(0);
    expect(emptySummary.pendingCount).toBe(9);
    expect(emptySummary.overallState).toBe('pending');

    // 1. TH 誤改 NO → CHECK_Q5_TH_FAILSAFE_NC 標為 error
    const noThNet: Netlist = JSON.parse(JSON.stringify(q5GoldenNetlist)) as Netlist;
    for (const n of noThNet.nodes) {
      if (n.componentId === 'TH' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const thSummary = classifyWiringAuditResult(
      validateWiringStage(noThNet, 'q5'),
      noThNet,
      extractIoMapping(noThNet),
      true,
    );
    expect(thSummary.overallState).toBe('error');
    expect(
      thSummary.checks.find((c) => c.item.id === 'CHECK_Q5_TH_FAILSAFE_NC')?.severity,
    ).toBe('error');

    // 2. PL1 改由 PLC Y1 直驅 → CHECK_Q5_PL_VIA_MC 標為 error
    const directPlNet: Netlist = JSON.parse(JSON.stringify(q5GoldenNetlist)) as Netlist;
    directPlNet.edges.push({
      id: 'e_bad_y1_pl1',
      from: 'plc_y1',
      to: 'pl1_a',
      wireColor: 'AC_YELLOW',
    });
    const plSummary = classifyWiringAuditResult(
      validateWiringStage(directPlNet, 'q5'),
      directPlNet,
      extractIoMapping(directPlNet),
      true,
    );
    expect(plSummary.overallState).toBe('error');
    expect(
      plSummary.checks.find((c) => c.item.id === 'CHECK_Q5_PL_VIA_MC')?.severity,
    ).toBe('error');

    // 3. 拆除 MC2b-1 互鎖直連 MC1 → CHECK_Q5_MC_INTERLOCK 標為 error
    const noIlNet: Netlist = JSON.parse(JSON.stringify(q5GoldenNetlist)) as Netlist;
    noIlNet.edges = noIlNet.edges.filter(
      (e) => e.id !== 'e_cb1_mc2il' && e.id !== 'e_mc2il_mc1',
    );
    noIlNet.edges.push({
      id: 'e_bad_cb1_mc1',
      from: 'cb1_b',
      to: 'mc1_a',
      wireColor: 'AC_YELLOW',
    });
    const ilSummary = classifyWiringAuditResult(
      validateWiringStage(noIlNet, 'q5'),
      noIlNet,
      extractIoMapping(noIlNet),
      true,
    );
    expect(ilSummary.overallState).toBe('error');
    expect(
      ilSummary.checks.find((c) => c.item.id === 'CHECK_Q5_MC_INTERLOCK')?.severity,
    ).toBe('error');
  });

  it('builds Q5-scoped physical and internal comments without affecting Q1-Q4 defaults', () => {
    const ioMapping = extractIoMapping(q5GoldenNetlist);
    const q5Comments = buildDeviceCommentMap(ioMapping, null, null, null, 'q5');
    expect(q5Comments.X0).toBe('COS手/自');
    expect(q5Comments.X1).toBe('PB1開門');
    expect(q5Comments.X2).toBe('PB2關門');
    expect(q5Comments.X3).toBe('PB3復歸');
    expect(q5Comments.X4).toBe('LS1全開');
    expect(q5Comments.X5).toBe('LS2全閉');
    expect(q5Comments.X6).toBe('PH活體');
    expect(q5Comments.X7).toBe('MC1a回授');
    expect(q5Comments.X10).toBe('MC2a回授');
    expect(q5Comments.X15).toBe('TH過載');
    expect(q5Comments.Y0).toBe('BZ警報');
    expect(q5Comments.Y1).toBe('PL1開門');
    expect(q5Comments.Y11).toBe('MC1開門');
    expect(q5Comments.M0).toBe('運轉過載');
    expect(q5Comments.M50).toBe('輸出鎖定');
    expect(q5Comments.T30).toBe('預告10秒');
    expect(q5Comments.T50).toBe('輸出確認');
  });

  it('translates every Q5 failCode and compliance code to Traditional Chinese with zero raw code leakage', () => {
    expect(translateFailCode('ERR_MC_INTERLOCK_MISSING')).toContain('互鎖');
    expect(translateFailCode('ERR_PL_DIRECT_PLC_DRIVE')).toContain('MC');
    for (const c of q5TestbenchSuite.cases) {
      for (const step of c.steps) {
        if (step.failCode) {
          const zh = translateFailCode(step.failCode);
          expect(zh, `未翻譯錯誤碼 ${step.failCode}`).not.toBe('檢核項目未通過');
          expect(zh).not.toContain('ERR_');
        }
      }
    }
  });

  it('persists Q5 progress independently in localStorage without affecting Q1-Q4', () => {
    const storage = createMemoryStorage();
    const snap: PersistedWorkspaceV1 = {
      version: 1,
      questionId: 'q5',
      savedAt: 1700000000000,
      stage: 3,
      stageKey: 'simulate',
      stage2Unlocked: true,
      wiringStagePassed: true,
      placedComponents: [],
      netlist: q5GoldenNetlist,
      grid: { rungs: [] },
      compiledProgram: { rungs: [] },
      stage3Unlocked: true,
      ladderStagePassed: true,
      lastGradePassed: true,
      lastGradeSummary: {
        primaryPassed: 90,
        primaryTotal: 90,
        secondaryFailed: 0,
        secondaryMaxAllowed: 21,
      },
    };
    expect(saveWorkspaceSnapshot(snap, storage)).toBe(true);
    expect(loadWorkspaceSnapshot('q5', storage)?.lastGradePassed).toBe(true);
    expect(loadWorkspaceSnapshot('q1', storage)).toBeNull();
    expect(loadWorkspaceSnapshot('q4', storage)).toBeNull();
    expect(getLobbyProgressSummary('q5', storage).status).toBe('GRADE_PASSED');
  });
});
