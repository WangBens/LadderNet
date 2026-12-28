import { createBlankGridProgram, DEFAULT_GRID_COLS } from '@laddernet/core-plc';
import { q2GoldenHmi } from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  clearWorkspaceSnapshot,
  getLobbyProgressSummary,
  getWorkspaceStorageKey,
  loadWorkspaceSnapshot,
  resolveSnapshotStageKey,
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

  it('persists Q2 hmiConfig/hmiStagePassed/stageKey, derives HMI_PASSED, and stays compatible with legacy Q1 snapshots (Phase 4.2)', () => {
    const storage = createMemoryStorage();

    // Legacy Q1 snapshot without stageKey resolves cleanly via numeric stage
    const legacyQ1 = makeSnapshot({ questionId: 'q1', stage: 2 });
    delete legacyQ1.stageKey;
    expect(resolveSnapshotStageKey(legacyQ1)).toBe('ladder');
    saveWorkspaceSnapshot(legacyQ1, storage);

    // Q2 snapshot with HMI config & HMI_PASSED status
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

    const loadedQ2 = loadWorkspaceSnapshot('q2', storage);
    expect(loadedQ2?.stageKey).toBe('hmi');
    expect(loadedQ2?.hmiStagePassed).toBe(true);
    expect(loadedQ2?.stageLadderUnlocked).toBe(true);
    expect(loadedQ2?.hmiConfig?.elements.length).toBe(q2GoldenHmi.elements.length);

    const q2Lobby = getLobbyProgressSummary('q2', storage);
    expect(q2Lobby.status).toBe('HMI_PASSED');

    // Q1 stays isolated
    const loadedQ1 = loadWorkspaceSnapshot('q1', storage);
    expect(loadedQ1?.hmiConfig).toBeUndefined();
    expect(loadedQ1?.stage).toBe(2);
  });
});
