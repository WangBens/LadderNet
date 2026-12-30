import { describe, expect, it } from 'vitest';
import { astToGrid, gridToAst } from '@laddernet/core-plc';
import {
  q1GoldenLadder,
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q1TestbenchSuite,
} from '@laddernet/questions';
import { runTestbench } from '../src/index.js';

describe('Phase 2.5 Mandatory Round-Trip: gridToAst(astToGrid(q1GoldenLadder)) -> 11-case grader', () => {
  it('converts all 26 Q1 golden rungs to 12-col 2D grid and back with 0 errors and 100% PASS (157/157 primary, 0/65 secondary)', () => {
    const grid = astToGrid(q1GoldenLadder);
    expect(grid.rungs).toHaveLength(q1GoldenLadder.rungs.length);
    for (const rung of grid.rungs) {
      expect(rung.cols).toBe(12);
    }

    const compiled = gridToAst(grid);
    expect(compiled.errors).toEqual([]);
    expect(compiled.ok).toBe(true);
    expect(compiled.program).not.toBeNull();

    const start = Date.now();
    const report = runTestbench(q1GoldenNetlist, compiled.program!, q1TestbenchSuite, {
      nowMs: () => Date.now(),
    });
    const wallMs = Date.now() - start;

    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryTotal).toBe(157);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryTotal).toBe(65);
    expect(report.secondaryFailed).toBe(0);
    expect(report.secondaryMaxAllowed).toBe(13);
    expect(wallMs).toBeLessThan(3000);
  }, 15000);

  it('Phase 3 Mandatory Round-Trip: converts all Q1 STL golden rungs to 12-col 2D grid and back with 0 errors and 100% PASS (157/157 primary, 0/65 secondary)', () => {
    const grid = astToGrid(q1GoldenLadderStl);
    expect(grid.rungs).toHaveLength(q1GoldenLadderStl.rungs.length);
    for (const rung of grid.rungs) {
      expect(rung.cols).toBe(12);
    }

    const compiled = gridToAst(grid);
    expect(compiled.errors).toEqual([]);
    expect(compiled.ok).toBe(true);
    expect(compiled.program).not.toBeNull();

    const report = runTestbench(q1GoldenNetlist, compiled.program!, q1TestbenchSuite, {
      nowMs: () => Date.now(),
    });
    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.primaryTotal).toBe(157);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryTotal).toBe(65);
    expect(report.secondaryFailed).toBe(0);
  });
});
