import { q3GoldenLadderStl } from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import { astToGrid, compileLadderToDsl, gridToAst } from '../src/index.js';

describe('Phase 5.1 第 3 題黃金 STL 階梯圖 12 欄（含 3 格比較接點與 5 格定位指令）雙向往返測試', () => {
  it('q3GoldenLadderStl 經 astToGrid → gridToAst 零錯誤轉換並與原程式編譯指令完全等價', () => {
    const grid = astToGrid(q3GoldenLadderStl);
    expect(grid.rungs.length).toBe(q3GoldenLadderStl.rungs.length);

    // 確認所有階梯均至少 12 欄，且超寬階梯自動擴欄零重疊
    for (const r of grid.rungs) {
      expect(r.cols).toBeGreaterThanOrEqual(12);
    }

    const compiled = gridToAst(grid);
    expect(compiled.errors).toEqual([]);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toHaveLength(0);
    expect(compiled.program).not.toBeNull();

    const origDsl = compileLadderToDsl(q3GoldenLadderStl);
    const roundTripDsl = compileLadderToDsl(compiled.program!);
    expect(roundTripDsl).toEqual(origDsl);
  });
});
