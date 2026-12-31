import { describe, expect, it } from 'vitest';
import {
  q5GoldenLadderStl,
  q5GoldenNetlist,
} from '../../../data/questions/src/index.js';
import { sliceForFailure } from '../src/index.js';

describe('Phase 7.1: core-slicer 支援第 5 題一般階梯讀取 S 接點與循環步進防膨脹', () => {
  it('對 BZ 警報失敗進行反向切片時，能納入一般階梯 M0/M2/M3（含 S 接點）並維持切片精簡', () => {
    const slice = sliceForFailure(
      q5GoldenNetlist,
      q5GoldenLadderStl,
      {
        caseName: '項次 捌',
        stepIndex: 10,
        timeMs: 12000,
        tier: 'SECONDARY',
        failCode: 'ERR_Q5_8_11_MID_TH_RESET_KEEP_BZ',
        errorMsg: '開門中途復歸 TH 後 BZ 須續響至 LS1 ON',
        failedComponent: 'BZ',
        expected: 'BZ ON',
        actual: 'BZ OFF',
      },
      { questionId: '01300-10802105', maxStlHops: 2 },
    );

    expect(slice.targetOutputs).toContain('Y0');
    // 須包含 R2 (M0 含 S 接點), R3 (RST M0), R7 (Y0 BZ)
    expect(slice.includedRungIndices).toContain(2);
    expect(slice.includedRungIndices).toContain(3);
    expect(slice.includedRungIndices).toContain(7);
    // 確認切片有效壓縮（非整份 61 條階梯全數拉入）
    expect(slice.includedRungIndices.length).toBeLessThan(slice.totalRungCount);
    expect(slice.sliceHash.length).toBeGreaterThan(0);
  });
});
