import { validateWiringStage } from '@laddernet/core-grader';
import { extractIoMapping, solveWiring, type Netlist } from '@laddernet/core-wiring';
import { q3BuiltinHmi, q3GoldenNetlist } from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import {
  createQ3BaseNodes,
  createQ3NodesForComponent,
  Q3_COMPONENT_CATALOG,
} from '../src/store/q3WiringCatalog.js';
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

describe('Phase 5.2: Q3 Registration, Zero-Dangling FX3U-32MT Pins, 3-State Audit & Dual-Page HMI Refs', () => {
  beforeAll(async () => {
    await loadQuestionUi('q3');
  });

  it('registers Q3 with hasHmi=false (4 stages), builtinHmi, FX3U-32MT and 100% matched pin IDs', async () => {
    const q3Ui = await loadQuestionUi('q3');
    expect(q3Ui.hasHmi).toBe(false);
    expect(q3Ui.hasHmiPowerUnit).toBe(true);
    expect(q3Ui.hasServoDrive).toBe(true);
    expect(q3Ui.plcModel).toBe('FX3U_32MT');
    expect(q3Ui.builtinHmi?.pages?.length).toBe(2);

    // 確認 baseNodes + 8 field components 與 golden-netlist.json 100% 端點對應、無任何懸空或遺漏節點
    const generatedNodeIds = new Set<string>(createQ3BaseNodes().map((n) => n.id));
    for (const item of Q3_COMPONENT_CATALOG) {
      for (const n of createQ3NodesForComponent(item.id, item.goldenContactType)) {
        generatedNodeIds.add(n.id);
      }
    }
    expect(generatedNodeIds.has('pwr_24v')).toBe(false);
    expect(generatedNodeIds.has('pwr_0v')).toBe(false);

    const goldenNodeIds = new Set(q3GoldenNetlist.nodes.map((n) => n.id));
    expect(generatedNodeIds.size).toBe(goldenNodeIds.size);
    for (const id of goldenNodeIds) {
      expect(generatedNodeIds.has(id), `遺漏節點 ${id}`).toBe(true);
    }
  });

  it('classifies blank Q3 exam canvas as 0 errors (only pending) and detects LSL Dark-ON as red error', () => {
    const emptyNet = createEmptyExamNetlist('q3');
    const emptyAudit = validateWiringStage(emptyNet, 'q3');
    const emptySummary = classifyWiringAuditResult(
      emptyAudit,
      emptyNet,
      extractIoMapping(emptyNet),
      false,
    );
    expect(emptySummary.errorCount).toBe(0);
    expect(emptySummary.pendingCount).toBeGreaterThan(0);
    expect(emptySummary.overallState).toBe('pending');

    // 拆掉 LSL 的 L→V+ 跨接，應精準觸發 CHECK_PHOTOELECTRIC_SENSORS 為 error
    const darkLslNet: Netlist = {
      nodes: q3GoldenNetlist.nodes,
      edges: q3GoldenNetlist.edges.filter((e) => e.id !== 'e_24v_lsl_l'),
    };
    const darkAudit = validateWiringStage(darkLslNet, 'q3');
    const darkSummary = classifyWiringAuditResult(
      darkAudit,
      darkLslNet,
      extractIoMapping(darkLslNet),
      false,
    );
    expect(darkSummary.overallState).toBe('error');
    const photoCheck = darkSummary.checks.find(
      (c) => c.item.id === 'CHECK_PHOTOELECTRIC_SENSORS',
    );
    expect(photoCheck?.severity).toBe('error');
  });

  it('builds Q3 device comments & HMI binding table covering numeric inputs, blink bits and alarms', () => {
    const ioMapping = extractIoMapping(q3GoldenNetlist);
    const solved = solveWiring(q3GoldenNetlist, { NFB: true, RDY: true }, {});
    const comments = buildDeviceCommentMap(ioMapping, q3BuiltinHmi, solved.servoChannel);

    expect(comments.Y1).toBe('PP軸2脈');
    expect(comments.Y5).toBe('NP軸2向');
    expect(comments.X10).toBe('RDY備妥');
    expect(comments.D100).toBe('寸動速');
    expect(comments.D124).toBe('目前位置');
    expect(comments.M190).toBeDefined();
    expect(comments.M350).toContain('左極限');
    expect(comments.M354).toContain('緊急停機');

    const bindings = extractHmiDeviceBindings(q3BuiltinHmi);
    expect(bindings.some((b) => b.category === 'NUMERIC_IN' && b.address === 'D100')).toBe(true);
    expect(bindings.some((b) => b.category === 'NUMERIC_DISP' && b.address === 'DD104')).toBe(true);
    expect(bindings.some((b) => b.category === 'BLINK' && b.address === 'M190')).toBe(true);
    expect(bindings.some((b) => b.category === 'ALARM' && b.address === 'M354')).toBe(true);
  });

  it('persists Q3 progress independently in localStorage without affecting Q1 or Q2', () => {
    const storage = createMemoryStorage();
    const snap: PersistedWorkspaceV1 = {
      version: 1,
      questionId: 'q3',
      savedAt: 1700000000000,
      stage: 3,
      stageKey: 'simulate',
      stage2Unlocked: true,
      wiringStagePassed: true,
      placedComponents: [],
      netlist: q3GoldenNetlist,
      grid: { rungs: [] },
      compiledProgram: { rungs: [] },
      stage3Unlocked: true,
      ladderStagePassed: true,
      lastGradePassed: true,
      lastGradeSummary: {
        primaryPassed: 32,
        primaryTotal: 32,
        secondaryFailed: 0,
        secondaryMaxAllowed: 22,
      },
    };
    expect(saveWorkspaceSnapshot(snap, storage)).toBe(true);
    expect(loadWorkspaceSnapshot('q3', storage)?.lastGradePassed).toBe(true);
    expect(loadWorkspaceSnapshot('q1', storage)).toBeNull();
    expect(loadWorkspaceSnapshot('q2', storage)).toBeNull();
    expect(getLobbyProgressSummary('q3', storage).status).toBe('GRADE_PASSED');
  });
});
