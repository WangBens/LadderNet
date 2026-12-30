import { describe, expect, it } from 'vitest';
import { q4GoldenLadderStl } from '../../../data/questions/src/index.js';
import {
  astToGrid,
  compileLadderToDsl,
  gridToAst,
} from '../src/index.js';

describe('Phase 6.1: 第 4 題黃金步進階梯圖 12 欄自動擴欄（含 5 格 DSW / 6 格 ADPRW）往返測試', () => {
  it('q4GoldenLadderStl 經 astToGrid(12) → gridToAst() 零錯誤還原且編譯 DSL 等價', () => {
    const grid = astToGrid(q4GoldenLadderStl, 12);
    expect(grid.rungs.length).toBe(q4GoldenLadderStl.rungs.length);

    // 確認包含 5 格 DSW 與 6 格 ADPRW 元件
    const allCells = grid.rungs.flatMap((r) => r.cells.flat());
    expect(
      allCells.some((c) => c?.kind === 'OUTPUT' && c.node.type === 'COIL_DSW'),
    ).toBe(true);
    expect(
      allCells.some((c) => c?.kind === 'OUTPUT' && c.node.type === 'COIL_ADPRW'),
    ).toBe(true);

    const compiled = gridToAst(grid);
    expect(compiled.errors).toEqual([]);
    expect(compiled.ok).toBe(true);
    expect(compiled.program).not.toBeNull();

    const origDsl = compileLadderToDsl(q4GoldenLadderStl);
    const roundTripDsl = compileLadderToDsl(compiled.program!);
    expect(roundTripDsl).toEqual(origDsl);
  });
});
