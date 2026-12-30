import { validateWiringStage } from '@laddernet/core-grader';
import {
  extractIoMapping,
  solveWiring,
  type Netlist,
} from '@laddernet/core-wiring';
import { q4BuiltinHmi, q4GoldenNetlist } from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import {
  createQ4BaseNodes,
  createQ4NodesForComponent,
  Q4_COMPONENT_CATALOG,
} from '../src/store/q4WiringCatalog.js';
import { createEmptyExamNetlist } from '../src/store/useWorkspaceStore.js';
import {
  getLobbyProgressSummary,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
  type StorageLike,
} from '../src/store/workspacePersistence.js';
import { classifyWiringAuditResult } from '../src/utils/auditPresentation.js';
import {
  buildDeviceCommentMap,
  extractHmiDeviceBindings,
} from '../src/utils/deviceComments.js';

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

describe('Phase 6.2: Q4 Registration, Zero-Dangling FX3U-32MR/RS-485/DSW Pins, 3-State Audit & Persistence', () => {
  beforeAll(async () => {
    await loadQuestionUi('q4');
  });

  it('registers Q4 with hasHmi=false (4 stages), builtinHmi, FX3U-32MR_COMM and 100% matched pin IDs', async () => {
    const q4Ui = await loadQuestionUi('q4');
    expect(q4Ui.hasHmi).toBe(false);
    expect(q4Ui.hasHmiPowerUnit).toBe(true);
    expect(q4Ui.hasLoadCellModule).toBe(true);
    expect(q4Ui.hasThumbwheelModule).toBe(true);
    expect(q4Ui.plcModel).toBe('FX3U_32MR_COMM');
    expect(q4Ui.stageWiringCheckCount).toBe(10);
    expect(q4Ui.complianceClauseLabel).toBe('§2 其它規定');
    expect(q4Ui.builtinHmi?.questionId).toBe('q4');

    // 確認 baseNodes + 16 顆現場元件與 golden-netlist.json 100% 端點對應、零懸空零遺漏
    const generatedNodeIds = new Set<string>(createQ4BaseNodes().map((n) => n.id));
    for (const item of Q4_COMPONENT_CATALOG) {
      for (const n of createQ4NodesForComponent(item.id, item.goldenContactType)) {
        generatedNodeIds.add(n.id);
      }
    }
    const goldenNodeIds = new Set(q4GoldenNetlist.nodes.map((n) => n.id));
    expect(generatedNodeIds.size).toBe(goldenNodeIds.size);
    for (const id of goldenNodeIds) {
      expect(generatedNodeIds.has(id), `遺漏節點 ${id}`).toBe(true);
    }
  });

  it('classifies blank Q4 canvas as 0 errors (only pending) and detects RS-485 reversal & PB4 NO as red errors', () => {
    const emptyNet = createEmptyExamNetlist('q4');
    const emptyAudit = validateWiringStage(emptyNet, 'q4');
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

    // 1. 反接 RS-485 D+/D- → CHECK_LOADCELL_RS485 應精準標為 error
    const revNet: Netlist = JSON.parse(JSON.stringify(q4GoldenNetlist)) as Netlist;
    for (const edge of revNet.edges) {
      if (edge.id === 'e_rs485_dp') edge.to = 'lc_dn';
      if (edge.id === 'e_rs485_dn') edge.to = 'lc_dp';
    }
    const revAudit = validateWiringStage(revNet, 'q4');
    const revSummary = classifyWiringAuditResult(
      revAudit,
      revNet,
      extractIoMapping(revNet),
      true,
    );
    expect(revSummary.overallState).toBe('error');
    expect(
      revSummary.checks.find((c) => c.item.id === 'CHECK_LOADCELL_RS485')?.severity,
    ).toBe('error');

    // 2. 將 PB4 (EMS) 改為 NO → CHECK_Q4_FAILSAFE_NC 應精準標為 error
    const noPb4Net: Netlist = JSON.parse(JSON.stringify(q4GoldenNetlist)) as Netlist;
    for (const n of noPb4Net.nodes) {
      if (n.componentId === 'PB4' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const pb4Audit = validateWiringStage(noPb4Net, 'q4');
    const pb4Summary = classifyWiringAuditResult(
      pb4Audit,
      noPb4Net,
      extractIoMapping(noPb4Net),
      true,
    );
    expect(pb4Summary.overallState).toBe('error');
    expect(
      pb4Summary.checks.find((c) => c.item.id === 'CHECK_Q4_FAILSAFE_NC')?.severity,
    ).toBe('error');
  });

  it('builds Q4 device comments (including DSW X14–X17 / Y10–Y13) and Fig 4-7 HMI reference rows', () => {
    const ioMapping = extractIoMapping(q4GoldenNetlist);
    const solved = solveWiring(q4GoldenNetlist, { NFB: true, LT1: true, LT2: true, LT3: true }, {});
    const comments = buildDeviceCommentMap(
      ioMapping,
      q4BuiltinHmi,
      undefined,
      solved.commChannel,
    );

    expect(comments.X0).toBe('LT1高料');
    expect(comments.X5).toBe('LS-G閘門');
    expect(comments.X14).toBe('DSW-1');
    expect(comments.X17).toBe('DSW-8');
    expect(comments.Y10).toBe('DSW位0');
    expect(comments.Y13).toBe('DSW位3');
    expect(comments.D0).toBe('設定值');
    expect(comments.D1).toBe('切斷值');
    expect(comments.D2).toBe('計量值');
    expect(comments.D3).toBe('計時器');
    expect(comments.M0).toBe('LT1高料');
    expect(comments.M2).toBe('LT3低料');

    const bindings = extractHmiDeviceBindings(q4BuiltinHmi);
    expect(bindings.some((b) => b.category === 'NUMERIC_DISP' && b.address === 'D0')).toBe(true);
    expect(bindings.some((b) => b.category === 'NUMERIC_DISP' && b.address === 'D3')).toBe(true);
    expect(bindings.some((b) => b.category === 'LAMP' && b.address === 'M0')).toBe(true);
  });

  it('persists Q4 progress independently in localStorage without affecting Q1, Q2, or Q3', () => {
    const storage = createMemoryStorage();
    const snap: PersistedWorkspaceV1 = {
      version: 1,
      questionId: 'q4',
      savedAt: 1700000000000,
      stage: 3,
      stageKey: 'simulate',
      stage2Unlocked: true,
      wiringStagePassed: true,
      placedComponents: [],
      netlist: q4GoldenNetlist,
      grid: { rungs: [] },
      compiledProgram: { rungs: [] },
      stage3Unlocked: true,
      ladderStagePassed: true,
      lastGradePassed: true,
      lastGradeSummary: {
        primaryPassed: 40,
        primaryTotal: 40,
        secondaryFailed: 0,
        secondaryMaxAllowed: 11,
      },
    };
    expect(saveWorkspaceSnapshot(snap, storage)).toBe(true);
    expect(loadWorkspaceSnapshot('q4', storage)?.lastGradePassed).toBe(true);
    expect(loadWorkspaceSnapshot('q1', storage)).toBeNull();
    expect(loadWorkspaceSnapshot('q2', storage)).toBeNull();
    expect(loadWorkspaceSnapshot('q3', storage)).toBeNull();
    expect(getLobbyProgressSummary('q4', storage).status).toBe('GRADE_PASSED');
  });
});
