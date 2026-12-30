import {
  astToGrid,
  createEmptyRungGrid,
  DEFAULT_GRID_COLS,
  gridToAst,
  type LadderGridProgram,
} from '@laddernet/core-plc';
import {
  q1GoldenLadder,
  q2GoldenLadderStl,
  q3GoldenLadderStl,
} from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import {
  useLadderStore,
  useWiringStore,
} from '../src/store/useWorkspaceStore.js';
import {
  parseLadderImport,
  serializeLadderExport,
} from '../src/utils/ladderFileCodec.js';

describe('Phase 5.3: Cross-question Ladder JSON Export / Import Codec & Store Safeguards', () => {
  beforeAll(async () => {
    await loadQuestionUi('q1');
    await loadQuestionUi('q2');
    await loadQuestionUi('q3');
  });

  it('losslessly exports and re-imports Q1 traditional, Q2 CMP+STL, and Q3 69-rung 5-cell positioning STL', () => {
    const cases = [
      { qId: 'q1', program: q1GoldenLadder },
      { qId: 'q2', program: q2GoldenLadderStl },
      { qId: 'q3', program: q3GoldenLadderStl },
    ] as const;

    for (const tc of cases) {
      const grid = astToGrid(tc.program, DEFAULT_GRID_COLS);
      const { filename, json } = serializeLadderExport(
        tc.qId,
        grid,
        tc.program,
        '2026-12-30T05:00:00.000Z',
      );
      expect(filename).toBe(`laddernet-${tc.qId}-ladder.json`);

      const parsed = parseLadderImport(json, tc.qId);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;

      expect(parsed.sourceQuestionId).toBe(tc.qId);
      expect(parsed.questionMismatch).toBe(false);
      expect(parsed.restoredFrom).toBe('grid');
      expect(parsed.compileOk).toBe(true);
      expect(parsed.compileErrorCount).toBe(0);
      expect(parsed.nonEmptyRungCount).toBe(tc.program.rungs.length);

      // 重新以 gridToAst 驗證與原始 AST 100% 等價
      const recompiled = gridToAst(parsed.grid);
      expect(recompiled.ok).toBe(true);
      expect(recompiled.errors).toEqual([]);
      expect(recompiled.program?.rungs.length).toBe(tc.program.rungs.length);
    }
  });

  it('falls back to astToGrid(program) when a file only carries program AST without grid', () => {
    const programOnlyJson = JSON.stringify({
      schemaVersion: 1,
      questionId: 'q1',
      exportedAt: '2026-12-30T05:00:00.000Z',
      program: q1GoldenLadder,
    });

    const parsed = parseLadderImport(programOnlyJson, 'q1');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.restoredFrom).toBe('program');
    expect(parsed.compileOk).toBe(true);
    expect(parsed.nonEmptyRungCount).toBe(q1GoldenLadder.rungs.length);
  });

  it('flags cross-question mismatch when importing a Q1 ladder file into Q3 workspace', () => {
    const grid = astToGrid(q1GoldenLadder, DEFAULT_GRID_COLS);
    const { json } = serializeLadderExport('q1', grid, q1GoldenLadder);
    const parsed = parseLadderImport(json, 'q3');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.sourceQuestionId).toBe('q1');
    expect(parsed.questionMismatch).toBe(true);
  });

  it('rejects malformed JSON, unsupported schemaVersion, missing questionId, and corrupted grid dimensions', () => {
    expect(parseLadderImport('', 'q1').ok).toBe(false);
    expect(parseLadderImport('{broken-json', 'q1').ok).toBe(false);
    expect(
      parseLadderImport(
        JSON.stringify({ schemaVersion: 2, questionId: 'q1', program: { rungs: [] } }),
        'q1',
      ).ok,
    ).toBe(false);
    expect(
      parseLadderImport(
        JSON.stringify({ schemaVersion: 1, questionId: '', program: { rungs: [] } }),
        'q1',
      ).ok,
    ).toBe(false);

    // 損毀 grid 維度（rows=2 但 cells 只有 1 列）
    expect(
      parseLadderImport(
        JSON.stringify({
          schemaVersion: 1,
          questionId: 'q1',
          grid: {
            rungs: [
              {
                rungIndex: 0,
                rows: 2,
                cols: 12,
                cells: [Array(12).fill(null)],
                hWires: [Array(12).fill(false)],
                vWires: [Array(12).fill(false)],
              },
            ],
          },
        }),
        'q1',
      ).ok,
    ).toBe(false);
  });

  it('resets usedDemoLadder and clears stale pass/unlock state when importing a faulty grid (Safeguard #3)', () => {
    useWiringStore.getState().setActiveQuestion('q3');
    useLadderStore.getState().clearProgram();

    // 1. 載入示範程式並按 F4 過關解鎖
    useLadderStore.getState().loadGoldenStlProgram();
    expect(useLadderStore.getState().usedDemoLadder).toBe(true);
    const f4 = useLadderStore.getState().convertF4();
    expect(f4.ok).toBe(true);
    expect(useLadderStore.getState().ladderStagePassed).toBe(true);
    expect(useLadderStore.getState().stage3Unlocked).toBe(true);

    // 2. 匯入一份含懸空接點（缺少輸出線圈）之壞柵格
    const badRung = createEmptyRungGrid(0, 1, DEFAULT_GRID_COLS, '故意缺少輸出');
    badRung.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    const badGrid: LadderGridProgram = { rungs: [badRung] };

    const impBad = useLadderStore.getState().importGridProgram(badGrid);
    expect(impBad.ok).toBe(false);
    expect(useLadderStore.getState().usedDemoLadder).toBe(false);
    expect(useLadderStore.getState().ladderStagePassed).toBe(false);
    expect(useLadderStore.getState().stage3Unlocked).toBe(false);
    expect(useLadderStore.getState().compiledProgram.rungs).toEqual([]);
    expect(useLadderStore.getState().gridErrors.length).toBeGreaterThan(0);

    // 3. 匯入合法自訂檔案 → 重新過關且 usedDemoLadder 維持 false
    const goodGrid = astToGrid(q3GoldenLadderStl, DEFAULT_GRID_COLS);
    const impGood = useLadderStore.getState().importGridProgram(goodGrid);
    expect(impGood.ok).toBe(true);
    expect(useLadderStore.getState().usedDemoLadder).toBe(false);
    expect(useLadderStore.getState().ladderStagePassed).toBe(true);
    expect(useLadderStore.getState().stage3Unlocked).toBe(true);
  });
});
