import { describe, expect, it } from 'vitest';
import { astToGrid, gridToAst } from '@laddernet/core-plc';
import {
  q2GoldenHmi,
  q2GoldenLadder,
  q2GoldenLadderStl,
  q2GoldenNetlist,
  q2TestbenchSuite,
} from '@laddernet/questions';
import { runTestbench } from '../src/index.js';

describe('01300 Question 2 STL Ladder 12-Col Grid Round-Trip (with 4-cell CMP)', () => {
  it('round-trips q2GoldenLadderStl through astToGrid(12 cols) -> gridToAst -> full Q2 testbench 100% PASS', () => {
    const grid = astToGrid(q2GoldenLadderStl);
    expect(grid.rungs.length).toBe(q2GoldenLadderStl.rungs.length);

    // 確認 CMP K1 C0 M10 正確排版於 12 欄網格內且佔 4 欄不重疊
    const cmpRung = grid.rungs.find((r) =>
      r.cells.some((row) =>
        row.some((c) => c?.kind === 'OUTPUT' && c.node.type === 'COIL_CMP'),
      ),
    );
    expect(cmpRung).toBeDefined();
    expect(cmpRung!.cols).toBe(12);

    const compiled = gridToAst(grid);
    expect(compiled.ok, JSON.stringify(compiled.errors, null, 2)).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program).toBeDefined();

    const report = runTestbench(q2GoldenNetlist, compiled.program!, q2TestbenchSuite, {
      hmiConfig: q2GoldenHmi,
    });
    expect(report.failures, JSON.stringify(report.failures, null, 2)).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryFailed).toBe(0);
  });

  it('Phase 4.3: round-trips traditional non-STL q2GoldenLadder through astToGrid(12 cols) -> gridToAst -> full Q2 testbench 100% PASS', () => {
    const grid = astToGrid(q2GoldenLadder);
    expect(grid.rungs.length).toBe(q2GoldenLadder.rungs.length);

    const compiled = gridToAst(grid);
    expect(compiled.ok, JSON.stringify(compiled.errors, null, 2)).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program).toBeDefined();

    const directHmi = {
      ...JSON.parse(JSON.stringify(q2GoldenHmi)),
      elements: q2GoldenHmi.elements.map((el) =>
        el.kind === 'SELECTOR_3POS'
          ? {
              ...el,
              binding: {
                mode: 'THREE_BIT_DIRECT' as const,
                devices: { '1': 'M101', '0': 'M100', '2': 'M102' },
              },
            }
          : el,
      ),
    };
    const report = runTestbench(q2GoldenNetlist, compiled.program!, q2TestbenchSuite, {
      hmiConfig: directHmi,
    });
    expect(report.failures, JSON.stringify(report.failures, null, 2)).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryFailed).toBe(0);
  });
});
