import { describe, expect, it } from 'vitest';
import { extractProgramWatchDevices } from '../src/watch.js';
import type { LadderProgram } from '../src/types.js';

describe('Phase 3.5: extractProgramWatchDevices dynamic T/C scanner', () => {
  it('returns empty array for programs without timers or counters', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };
    expect(extractProgramWatchDevices(program)).toEqual([]);
  });

  it('extracts deduplicated, sorted T and C devices across multi-branch rungs', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            { output: { type: 'COIL_TMR', operand: 'T251', preset: 100 } },
            { output: { type: 'COIL_CNT', operand: 'C2', preset: 4 } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [
            {
              condition: { type: 'CONTACT_NO', operand: 'M0' },
              output: { type: 'COIL_TMR', operand: 'T0', preset: 30 },
            },
            {
              output: { type: 'COIL_TMR', operand: 'T251', preset: 100 }, // 重複應自動去重
            },
            {
              output: { type: 'COIL_CNT', operand: 'C0', preset: 3 },
            },
          ],
        },
      ],
    };

    const list = extractProgramWatchDevices(program);
    expect(list).toEqual([
      {
        family: 'T',
        index: 0,
        address: 'T0',
        preset: 30,
        unitMs: 100,
        retentive: false,
      },
      {
        family: 'T',
        index: 251,
        address: 'T251',
        preset: 100,
        unitMs: 100,
        retentive: true,
      },
      {
        family: 'C',
        index: 0,
        address: 'C0',
        preset: 3,
      },
      {
        family: 'C',
        index: 2,
        address: 'C2',
        preset: 4,
      },
    ]);
  });
});
