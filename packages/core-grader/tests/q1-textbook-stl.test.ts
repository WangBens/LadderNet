import type { LadderProgram } from '@laddernet/core-plc';
import { q1GoldenNetlist, q1TestbenchSuite } from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import { runTestbench } from '../src/index.js';

/**
 * 完整還原台灣工業配線乙級（01300）課本第 1-17～1-19 頁原汁原味控制迴路程式
 * （依使用者確認對齊勘誤：TH2=X12、PL1~PL3=Y11~Y13；完整保留並行雙步進 S0->S20/S80、S81 ZRST Y1 Y17 與 T250~T254）。
 */
function buildVerbatimTextbookProgram(withStandbyS31M3Fix = false): LadderProgram {
  const s31Outputs = withStandbyS31M3Fix
    ? [
        { output: { type: 'COIL_SET' as const, operand: 'M101' } },
        { output: { type: 'COIL_SET' as const, operand: 'S32' } },
      ]
    : [{ output: { type: 'COIL_SET' as const, operand: 'S32' } }];

  const s32Y3Condition = withStandbyS31M3Fix
    ? {
        type: 'PARALLEL' as const,
        children: [
          { type: 'CONTACT_NO' as const, operand: 'T251' },
          { type: 'CONTACT_NO' as const, operand: 'T252' },
          { type: 'CONTACT_NO' as const, operand: 'M101' },
        ],
      }
    : {
        type: 'PARALLEL' as const,
        children: [
          { type: 'CONTACT_NO' as const, operand: 'T251' },
          { type: 'CONTACT_NO' as const, operand: 'T252' },
        ],
      };

  return {
    rungs: [
      // Step 0: LD M8002 -> SET S0, ZRST S20 S100
      {
        rungIndex: 0,
        condition: { type: 'CONTACT_NO', operand: 'M8002' },
        outputs: [
          { output: { type: 'COIL_SET', operand: 'S0' } },
          { output: { type: 'COIL_ZRST', start: 'S20', end: 'S100' } },
        ],
      },
      // Step 8~16: Y1->Y11, Y2->Y12, Y3->Y13, M8000->Y14, !M100->Y15
      {
        rungIndex: 1,
        condition: { type: 'CONTACT_NO', operand: 'Y1' },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y11' } }],
      },
      {
        rungIndex: 2,
        condition: { type: 'CONTACT_NO', operand: 'Y2' },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y12' } }],
      },
      {
        rungIndex: 3,
        condition: { type: 'CONTACT_NO', operand: 'Y3' },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y13' } }],
      },
      {
        rungIndex: 4,
        condition: { type: 'CONTACT_NO', operand: 'M8000' },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y14' } }],
      },
      {
        rungIndex: 5,
        condition: { type: 'CONTACT_NC', operand: 'M100' },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y15' } }],
      },
      // Step 18: (X17 & M100) OR (X16 & !M100) -> OUT Y0 (BZ)
      {
        rungIndex: 6,
        condition: {
          type: 'PARALLEL',
          children: [
            {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X17' },
                { type: 'CONTACT_NO', operand: 'M100' },
              ],
            },
            {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X16' },
                { type: 'CONTACT_NC', operand: 'M100' },
              ],
            },
          ],
        },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
      },
      // Step 24: X11 & X12 & X13 -> OUT M100
      {
        rungIndex: 7,
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: 'X11' },
            { type: 'CONTACT_NO', operand: 'X12' },
            { type: 'CONTACT_NO', operand: 'X13' },
          ],
        },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'M100' } }],
      },
      // Step 28: STL S0 -> SET S20, SET S80
      {
        rungIndex: 8,
        stlState: 'S0',
        condition: null,
        outputs: [
          { output: { type: 'COIL_SET', operand: 'S20' } },
          { output: { type: 'COIL_SET', operand: 'S80' } },
        ],
      },
      // Step 33: STL S20 -> ZRST T250 T254 (+ RST M101 when fix enabled)
      {
        rungIndex: 9,
        stlState: 'S20',
        condition: null,
        outputs: withStandbyS31M3Fix
          ? [
              { output: { type: 'COIL_ZRST', start: 'T250', end: 'T254' } },
              { output: { type: 'COIL_RST', operand: 'M101' } },
            ]
          : [{ output: { type: 'COIL_ZRST', start: 'T250', end: 'T254' } }],
      },
      // Step 39: LD M100, ANI X1 -> SET S31
      {
        rungIndex: 10,
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: 'M100' },
            { type: 'CONTACT_NC', operand: 'X1' },
          ],
        },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S31' } }],
      },
      // Step 43: LD M100, AND X2 -> SET S21
      {
        rungIndex: 11,
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: 'M100' },
            { type: 'CONTACT_NO', operand: 'X2' },
          ],
        },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S21' } }],
      },
      // Step 47~63: STL S21
      {
        rungIndex: 12,
        stlState: 'S21',
        condition: null,
        outputs: [
          { output: { type: 'COIL_OUT', operand: 'Y1' } },
          {
            condition: { type: 'CONTACT_NO', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y14' },
          },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'S80' },
              ],
            },
            output: { type: 'COIL_TMR', operand: 'T250', preset: 50 },
          },
        ],
      },
      {
        rungIndex: 13,
        condition: { type: 'CONTACT_NC', operand: 'X1' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S31' } }],
      },
      {
        rungIndex: 14,
        condition: { type: 'CONTACT_NO', operand: 'T250' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S22' } }],
      },
      {
        rungIndex: 15,
        condition: { type: 'CONTACT_NC', operand: 'X11' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
      },
      // Step 65~85: STL S22
      {
        rungIndex: 16,
        stlState: 'S22',
        condition: null,
        outputs: [
          { output: { type: 'COIL_OUT', operand: 'Y1' } },
          { output: { type: 'COIL_OUT', operand: 'Y2' } },
          {
            condition: { type: 'CONTACT_NO', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y14' },
          },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'S80' },
              ],
            },
            output: { type: 'COIL_TMR', operand: 'T251', preset: 100 },
          },
        ],
      },
      {
        rungIndex: 17,
        condition: { type: 'CONTACT_NC', operand: 'X1' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S31' } }],
      },
      {
        rungIndex: 18,
        condition: { type: 'CONTACT_NO', operand: 'T251' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S23' } }],
      },
      {
        rungIndex: 19,
        condition: { type: 'CONTACT_NC', operand: 'X11' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S32' } }],
      },
      {
        rungIndex: 20,
        condition: { type: 'CONTACT_NC', operand: 'X12' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
      },
      // Step 87~102: STL S23
      {
        rungIndex: 21,
        stlState: 'S23',
        condition: null,
        outputs: [
          { output: { type: 'COIL_OUT', operand: 'Y1' } },
          { output: { type: 'COIL_OUT', operand: 'Y2' } },
          { output: { type: 'COIL_OUT', operand: 'Y3' } },
        ],
      },
      {
        rungIndex: 22,
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: 'X6' },
            { type: 'CONTACT_NC', operand: 'X1' },
          ],
        },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S31' } }],
      },
      {
        rungIndex: 23,
        condition: { type: 'CONTACT_NC', operand: 'X11' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S32' } }],
      },
      {
        rungIndex: 24,
        condition: { type: 'CONTACT_NC', operand: 'X12' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S33' } }],
      },
      {
        rungIndex: 25,
        condition: { type: 'CONTACT_NC', operand: 'X13' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
      },
      // Step 104~127: STL S31
      {
        rungIndex: 26,
        stlState: 'S31',
        condition: null,
        outputs: [
          { output: { type: 'COIL_OUT', operand: 'Y1' } },
          { output: { type: 'COIL_OUT', operand: 'Y2' } },
          { output: { type: 'COIL_OUT', operand: 'Y3' } },
          {
            condition: { type: 'CONTACT_NO', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y14' },
          },
          {
            condition: { type: 'CONTACT_NC', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y11' },
          },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'S80' },
              ],
            },
            output: { type: 'COIL_TMR', operand: 'T252', preset: 50 },
          },
        ],
      },
      {
        rungIndex: 27,
        condition: { type: 'CONTACT_NO', operand: 'T252' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S32' } }],
      },
      {
        rungIndex: 28,
        condition: { type: 'CONTACT_NC', operand: 'X11' },
        outputs: s31Outputs,
      },
      {
        rungIndex: 29,
        condition: { type: 'CONTACT_NC', operand: 'X12' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S33' } }],
      },
      {
        rungIndex: 30,
        condition: { type: 'CONTACT_NC', operand: 'X13' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
      },
      // Step 129~155: STL S32
      {
        rungIndex: 31,
        stlState: 'S32',
        condition: null,
        outputs: [
          { output: { type: 'COIL_OUT', operand: 'Y2' } },
          {
            condition: s32Y3Condition,
            output: { type: 'COIL_OUT', operand: 'Y3' },
          },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'S80' },
              ],
            },
            output: { type: 'COIL_TMR', operand: 'T251', preset: 100 },
          },
          {
            condition: { type: 'CONTACT_NO', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y14' },
          },
          {
            condition: { type: 'CONTACT_NC', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y12' },
          },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'S80' },
              ],
            },
            output: { type: 'COIL_TMR', operand: 'T253', preset: 100 },
          },
        ],
      },
      {
        rungIndex: 32,
        condition: { type: 'CONTACT_NO', operand: 'T253' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S33' } }],
      },
      {
        rungIndex: 33,
        condition: { type: 'CONTACT_NC', operand: 'X12' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S33' } }],
      },
      {
        rungIndex: 34,
        condition: { type: 'CONTACT_NC', operand: 'X13' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
      },
      // Step 157~172: STL S33
      {
        rungIndex: 35,
        stlState: 'S33',
        condition: null,
        outputs: [
          { output: { type: 'COIL_OUT', operand: 'Y3' } },
          {
            condition: { type: 'CONTACT_NO', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y14' },
          },
          {
            condition: { type: 'CONTACT_NC', operand: 'M8013' },
            output: { type: 'COIL_OUT', operand: 'Y13' },
          },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NO', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'S80' },
              ],
            },
            output: { type: 'COIL_TMR', operand: 'T254', preset: 50 },
          },
        ],
      },
      {
        rungIndex: 36,
        condition: {
          type: 'PARALLEL',
          children: [
            { type: 'CONTACT_NO', operand: 'T254' },
            { type: 'CONTACT_NC', operand: 'X13' },
          ],
        },
        outputs: [
          { output: { type: 'COIL_SET', operand: 'S20' } },
          { output: { type: 'COIL_SET', operand: 'S80' } },
        ],
      },
      // Step 174: STL S80 -> LDI X6 -> SET S81
      {
        rungIndex: 37,
        stlState: 'S80',
        condition: { type: 'CONTACT_NC', operand: 'X6' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S81' } }],
      },
      // Step 178~190: STL S81 -> ZRST Y1 Y17, OUT Y14, LDI X6 & M8013 -> OUT Y0, LD X6 & X2 -> SET S80
      {
        rungIndex: 38,
        stlState: 'S81',
        condition: null,
        outputs: [
          { output: { type: 'COIL_ZRST', start: 'Y1', end: 'Y17' } },
          { output: { type: 'COIL_OUT', operand: 'Y14' } },
          {
            condition: {
              type: 'SERIES',
              children: [
                { type: 'CONTACT_NC', operand: 'X6' },
                { type: 'CONTACT_NO', operand: 'M8013' },
              ],
            },
            output: { type: 'COIL_OUT', operand: 'Y0' },
          },
        ],
      },
      {
        rungIndex: 39,
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: 'X6' },
            { type: 'CONTACT_NO', operand: 'X2' },
          ],
        },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S80' } }],
      },
      // Step 192: RET
      { rungIndex: 40, isRet: true, condition: null, outputs: [] },
    ],
  };
}

describe('Phase 3.1 Textbook 1-17~1-19 Parallel Dual-STL Verbatim Verification', () => {
  it('verbatim textbook program passes 100% of Cases 壹~玖 and 拾壹 (0 primary, 0 secondary errors)', () => {
    const verbatim = buildVerbatimTextbookProgram(false);
    const report = runTestbench(q1GoldenNetlist, verbatim, q1TestbenchSuite);

    const nonCase10 = report.caseResults.filter((c) => c.caseId !== '拾');
    for (const c of nonCase10) {
      expect(c.passed, `Case ${c.caseId} should pass 100% verbatim`).toBe(true);
      expect(c.primaryFailed).toBe(0);
      expect(c.secondaryFailed).toBe(0);
    }
  });

  it('textbook program with single M101 standby-S31 M3 retention passes full 11-case suite under official 20% secondary tolerance (157/157 primary, 2/65 <= 13 secondary -> PASS)', () => {
    const textbookWithM101 = buildVerbatimTextbookProgram(true);
    const report = runTestbench(q1GoldenNetlist, textbookWithM101, q1TestbenchSuite);

    expect(report.passed).toBe(true);
    expect(report.primaryTotal).toBe(157);
    expect(report.primaryFailed).toBe(0);
    expect(report.secondaryFailed).toBeGreaterThan(0);
    expect(report.secondaryFailed).toBeLessThanOrEqual(report.secondaryMaxAllowed);
  });
});
