import { createBlankGridProgram, DEFAULT_GRID_COLS } from '@laddernet/core-plc';
import { q2GoldenHmi } from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import { useLadderStore, useWiringStore } from '../src/store/useWorkspaceStore.js';
import {
  clearWorkspaceSnapshot,
  getLobbyProgressSummary,
  getWorkspaceStorageKey,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
  type StorageLike,
} from '../src/store/workspacePersistence.js';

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

function makeSnapshot(
  overrides: Partial<PersistedWorkspaceV1> = {},
): PersistedWorkspaceV1 {
  return {
    version: 1,
    questionId: 'q1',
    savedAt: 1_700_000_000_000,
    stage: 1,
    stage2Unlocked: false,
    wiringStagePassed: false,
    placedComponents: [
      { id: 'PB1', position: { x: 240, y: 180 }, contactType: 'NC' },
    ],
    netlist: {
      nodes: [
        { id: 'plc_24v', type: 'POWER_POS' },
        { id: 'pb1_a', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NC', pin: 'A' },
      ],
      edges: [
        { id: 'custom_user_wire_1', from: 'plc_24v', to: 'pb1_a', wireColor: 'DC_BLUE' },
      ],
    },
    grid: createBlankGridProgram(DEFAULT_GRID_COLS),
    compiledProgram: { rungs: [] },
    stage3Unlocked: false,
    ladderStagePassed: false,
    lastGradePassed: false,
    ...overrides,
  };
}

describe('Phase 4.1: Per-Question localStorage Workspace Persistence', () => {
  beforeAll(async () => {
    await loadQuestionUi('q1');
    await loadQuestionUi('q2');
  });

  it('saves, loads, and preserves exact user custom netlist & component positions by questionId', () => {
    const storage = createMemoryStorage();
    const q1Snap = makeSnapshot({ questionId: 'q1' });
    const q2Snap = makeSnapshot({
      questionId: 'q2',
      placedComponents: [],
      netlist: { nodes: [], edges: [] },
    });

    expect(saveWorkspaceSnapshot(q1Snap, storage)).toBe(true);
    expect(saveWorkspaceSnapshot(q2Snap, storage)).toBe(true);

    const restoredQ1 = loadWorkspaceSnapshot('q1', storage);
    expect(restoredQ1).not.toBeNull();
    expect(restoredQ1!.netlist.edges).toHaveLength(1);
    expect(restoredQ1!.netlist.edges[0]?.id).toBe('custom_user_wire_1');
    expect(restoredQ1!.placedComponents[0]?.position).toEqual({ x: 240, y: 180 });

    const restoredQ2 = loadWorkspaceSnapshot('q2', storage);
    expect(restoredQ2).not.toBeNull();
    expect(restoredQ2!.netlist.edges).toEqual([]);

    clearWorkspaceSnapshot('q1', storage);
    expect(loadWorkspaceSnapshot('q1', storage)).toBeNull();
    expect(loadWorkspaceSnapshot('q2', storage)).not.toBeNull();
  });

  it('safely degrades on corrupted JSON, mismatched version/questionId, or throwing storage (Incognito/Node)', () => {
    const storage = createMemoryStorage();
    storage.setItem(getWorkspaceStorageKey('q1'), '{broken-json');
    expect(loadWorkspaceSnapshot('q1', storage)).toBeNull();

    storage.setItem(
      getWorkspaceStorageKey('q1'),
      JSON.stringify({ version: 99, questionId: 'q1' }),
    );
    expect(loadWorkspaceSnapshot('q1', storage)).toBeNull();

    // 模擬無痕模式或儲存權限被拒（throwing storage）與無 localStorage 的 Node 環境
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(saveWorkspaceSnapshot(makeSnapshot(), throwingStorage)).toBe(false);
    expect(loadWorkspaceSnapshot('q1', throwingStorage)).toBeNull();
    expect(() => clearWorkspaceSnapshot('q1', throwingStorage)).not.toThrow();

    // 直接在 Node 環境不傳 override 亦不可拋錯
    expect(loadWorkspaceSnapshot('q1', null)).toBeNull();
    expect(getLobbyProgressSummary('q1', null).status).toBe('NOT_STARTED');
  });

  it('derives accurate Question Lobby progress badges across all lifecycle states', () => {
    const storage = createMemoryStorage();

    expect(getLobbyProgressSummary('q1', storage).status).toBe('NOT_STARTED');

    saveWorkspaceSnapshot(makeSnapshot(), storage);
    expect(getLobbyProgressSummary('q1', storage).status).toBe('IN_PROGRESS');

    saveWorkspaceSnapshot(
      makeSnapshot({ wiringStagePassed: true, stage2Unlocked: true }),
      storage,
    );
    expect(getLobbyProgressSummary('q1', storage).status).toBe('WIRING_PASSED');

    saveWorkspaceSnapshot(
      makeSnapshot({
        wiringStagePassed: true,
        stage2Unlocked: true,
        ladderStagePassed: true,
        stage3Unlocked: true,
        compiledProgram: {
          rungs: [
            {
              rungIndex: 0,
              condition: { type: 'CONTACT_NO', operand: 'X0' },
              outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
            },
          ],
        },
      }),
      storage,
    );
    expect(getLobbyProgressSummary('q1', storage).status).toBe('LADDER_PASSED');

    saveWorkspaceSnapshot(
      makeSnapshot({
        wiringStagePassed: true,
        ladderStagePassed: true,
        lastGradePassed: true,
        lastGradeSummary: {
          primaryPassed: 157,
          primaryTotal: 157,
          secondaryFailed: 0,
          secondaryMaxAllowed: 13,
        },
      }),
      storage,
    );
    const passedSummary = getLobbyProgressSummary('q1', storage);
    expect(passedSummary.status).toBe('GRADE_PASSED');
    expect(passedSummary.detail).toContain('157/157');
  });

  it('persists Q2 hmiConfig, hmiStagePassed, stageKey & HMI_PASSED Lobby badge independently from Q1', () => {
    const storage = createMemoryStorage();

    // 寫入 Q1 舊格式（無 stageKey / hmiConfig）確保向下相容
    saveWorkspaceSnapshot(makeSnapshot({ questionId: 'q1', wiringStagePassed: true }), storage);

    // 寫入 Q2 含 HMI 進度
    const q2Snap = makeSnapshot({
      questionId: 'q2',
      stage: 2,
      stageKey: 'hmi',
      wiringStagePassed: true,
      stage2Unlocked: true,
      hmiConfig: q2GoldenHmi,
      hmiStagePassed: true,
      stageLadderUnlocked: true,
    });
    expect(saveWorkspaceSnapshot(q2Snap, storage)).toBe(true);

    const restoredQ2 = loadWorkspaceSnapshot('q2', storage);
    expect(restoredQ2).not.toBeNull();
    expect(restoredQ2!.stageKey).toBe('hmi');
    expect(restoredQ2!.hmiStagePassed).toBe(true);
    expect(restoredQ2!.stageLadderUnlocked).toBe(true);
    expect(restoredQ2!.hmiConfig?.elements.length).toBe(q2GoldenHmi.elements.length);

    const q2Lobby = getLobbyProgressSummary('q2', storage);
    expect(q2Lobby.status).toBe('HMI_PASSED');
    expect(q2Lobby.label).toBe('HMI 審核通過');

    // 確認 Q1 存檔絲毫不受污染
    const q1Lobby = getLobbyProgressSummary('q1', storage);
    expect(q1Lobby.status).toBe('WIRING_PASSED');
    const restoredQ1 = loadWorkspaceSnapshot('q1', storage);
    expect(restoredQ1!.hmiConfig).toBeUndefined();
  });

  it('Phase 4.3 Safeguard #4: tracks & persists usedDemoWiring and resets it ONLY on clearWires()', () => {
    const storage = createMemoryStorage();
    useWiringStore.getState().setActiveQuestion('q1');
    expect(useWiringStore.getState().usedDemoWiring).toBe(false);

    useWiringStore.getState().loadGoldenWiring();
    expect(useWiringStore.getState().usedDemoWiring).toBe(true);

    // 刪除一條示範導線不可洗掉 usedDemoWiring
    const firstEdge = useWiringStore.getState().netlist.edges[0]!;
    useWiringStore.getState().removeWire(firstEdge.id);
    expect(useWiringStore.getState().usedDemoWiring).toBe(true);

    // 寫入並還原快照須保留 usedDemoWiring 與 usedDemoHmi
    const snap = makeSnapshot({
      questionId: 'q2',
      usedDemoWiring: true,
      usedDemoHmi: true,
      hmiConfig: q2GoldenHmi,
    });
    saveWorkspaceSnapshot(snap, storage);
    const restored = loadWorkspaceSnapshot('q2', storage);
    expect(restored?.usedDemoWiring).toBe(true);
    expect(restored?.usedDemoHmi).toBe(true);

    // 唯有清空重接 clearWires() 才會重置回 false
    useWiringStore.getState().clearWires();
    expect(useWiringStore.getState().usedDemoWiring).toBe(false);

    // 套用示範並前進同樣標記為 true
    useWiringStore.getState().skipWiringAndEnterStage2();
    expect(useWiringStore.getState().usedDemoWiring).toBe(true);
  });

  it('Phase 5.3: tracks & persists usedDemoLadder and resets it on clearProgram()', () => {
    const storage = createMemoryStorage();
    useWiringStore.getState().setActiveQuestion('q1');
    useLadderStore.getState().clearProgram();
    expect(useLadderStore.getState().usedDemoLadder).toBe(false);

    useLadderStore.getState().loadGoldenStlProgram();
    expect(useLadderStore.getState().usedDemoLadder).toBe(true);

    const snap = makeSnapshot({
      questionId: 'q1',
      usedDemoLadder: true,
    });
    saveWorkspaceSnapshot(snap, storage);
    const restored = loadWorkspaceSnapshot('q1', storage);
    expect(restored?.usedDemoLadder).toBe(true);

    useLadderStore.getState().hydrateFromSnapshot(restored);
    expect(useLadderStore.getState().usedDemoLadder).toBe(true);

    useLadderStore.getState().clearProgram();
    expect(useLadderStore.getState().usedDemoLadder).toBe(false);
  });

  it('Hardening v4: getLobbyProgressSummary displays unified functional-case counts while staying backward-compatible with legacy snapshots', () => {
    const storage = createMemoryStorage();

    // 1. 新版存檔（含 functionalPassed / functionalTotal）→ 顯示官方大項口徑
    saveWorkspaceSnapshot(
      makeSnapshot({
        questionId: 'q5',
        wiringStagePassed: true,
        ladderStagePassed: true,
        lastGradePassed: true,
        lastGradeSummary: {
          primaryPassed: 225,
          primaryTotal: 225,
          secondaryFailed: 0,
          secondaryMaxAllowed: 21,
          functionalPassed: 12,
          functionalTotal: 12,
        },
      }),
      storage,
    );
    const q5Summary = getLobbyProgressSummary('q5', storage);
    expect(q5Summary.status).toBe('GRADE_PASSED');
    expect(q5Summary.detail).toBe('功能 12/12 大項通過 · 次要錯誤 0/21');

    // 2. 舊版存檔（無 functionalPassed / functionalTotal）→ 向下相容並明確標註「主要檢核點」單位
    saveWorkspaceSnapshot(
      makeSnapshot({
        questionId: 'q1',
        wiringStagePassed: true,
        ladderStagePassed: true,
        lastGradePassed: true,
        lastGradeSummary: {
          primaryPassed: 157,
          primaryTotal: 157,
          secondaryFailed: 2,
          secondaryMaxAllowed: 13,
        },
      }),
      storage,
    );
    const legacySummary = getLobbyProgressSummary('q1', storage);
    expect(legacySummary.status).toBe('GRADE_PASSED');
    expect(legacySummary.detail).toBe('主要檢核點 157/157 · 次要錯誤 2/13');
  });
});
