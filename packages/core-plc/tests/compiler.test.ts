import { describe, expect, it } from 'vitest';
import { compileLadderToDsl, formatDslToText } from '../src/compiler.js';
import { CompileError, InvalidAddressError, type LadderProgram } from '../src/types.js';

describe('core-plc AST compiler', () => {
  it('compiles self-holding ladder AST to expected PLC-DSL and formats text', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 1,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X000' },
                  { type: 'CONTACT_NO', operand: 'Y0' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const dsl = compileLadderToDsl(program);
    expect(dsl.map((i) => `${i.op}${i.operand ? ` ${i.operand}` : ''}`)).toEqual([
      'LD X0',
      'OR Y0',
      'ANI X1',
      'OUT Y0',
      'END',
    ]);
    expect(formatDslToText(dsl)).toBe(
      ['0000 LD X0', '0001 OR Y0', '0002 ANI X1', '0003 OUT Y0', '0004 END'].join('\n'),
    );
  });

  it('emits ANB and ORB for compound SERIES/PARALLEL blocks', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X0' },
                  { type: 'CONTACT_NO', operand: 'X1' },
                ],
              },
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X2' },
                  { type: 'CONTACT_NC', operand: 'X3' },
                ],
              },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          condition: {
            type: 'PARALLEL',
            children: [
              {
                type: 'SERIES',
                children: [
                  { type: 'CONTACT_NO', operand: 'X4' },
                  { type: 'CONTACT_NO', operand: 'X5' },
                ],
              },
              {
                type: 'SERIES',
                children: [
                  { type: 'CONTACT_NO', operand: 'X6' },
                  { type: 'CONTACT_NC', operand: 'X7' },
                ],
              },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
      ],
    };

    const dsl = compileLadderToDsl(program);
    expect(formatDslToText(dsl).split('\n')).toEqual([
      '0000 LD X0',
      '0001 OR X1',
      '0002 LD X2',
      '0003 ORI X3',
      '0004 ANB',
      '0005 OUT Y0',
      '0006 LD X4',
      '0007 AND X5',
      '0008 LD X6',
      '0009 ANI X7',
      '0010 ORB',
      '0011 OUT Y1',
      '0012 END',
    ]);
  });

  it('emits LD M8000 for null condition and MPS/MRD/MPP for multi-output branches', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: null,
          outputs: [
            {
              condition: { type: 'CONTACT_NO', operand: 'X0' },
              output: { type: 'COIL_OUT', operand: 'Y0' },
            },
            {
              output: { type: 'COIL_SET', operand: 'M0' },
            },
            {
              condition: { type: 'CONTACT_NC', operand: 'X1' },
              output: { type: 'COIL_TMR', operand: 'T0', preset: 50 },
            },
          ],
        },
      ],
    };

    const dsl = compileLadderToDsl(program);
    expect(formatDslToText(dsl).split('\n')).toEqual([
      '0000 LD M8000',
      '0001 MPS',
      '0002 AND X0',
      '0003 OUT Y0',
      '0004 MRD',
      '0005 SET M0',
      '0006 MPP',
      '0007 ANI X1',
      '0008 TMR T0 K50',
      '0009 END',
    ]);
  });

  it('throws CompileError on empty SERIES/PARALLEL, negative TMR/CNT preset, leading INV, or illegal octal addresses', () => {
    // Empty SERIES
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'SERIES', children: [] },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
          },
        ],
      }),
    ).toThrow(CompileError);

    // Empty PARALLEL
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'PARALLEL', children: [] },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
          },
        ],
      }),
    ).toThrow(CompileError);

    // Negative TMR preset
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'CONTACT_NO', operand: 'X0' },
            outputs: [{ output: { type: 'COIL_TMR', operand: 'T0', preset: -1 } }],
          },
        ],
      }),
    ).toThrow(CompileError);

    // Negative CNT preset
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'CONTACT_NO', operand: 'X0' },
            outputs: [{ output: { type: 'COIL_CNT', operand: 'C0', preset: -5 } }],
          },
        ],
      }),
    ).toThrow(CompileError);

    // INV at first position of SERIES
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: {
              type: 'SERIES',
              children: [
                { type: 'INV' },
                { type: 'CONTACT_NO', operand: 'X0' },
              ],
            },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
          },
        ],
      }),
    ).toThrow(CompileError);

    // Standalone INV as rung condition
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'INV' },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
          },
        ],
      }),
    ).toThrow(CompileError);

    // Illegal octal operand X8 / Y9
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'CONTACT_NO', operand: 'X8' },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
          },
        ],
      }),
    ).toThrow(InvalidAddressError);

    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'CONTACT_NO', operand: 'X0' },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'Y9' } }],
          },
        ],
      }),
    ).toThrow(InvalidAddressError);

    // Read-only special relay write
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'CONTACT_NO', operand: 'X0' },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'M8000' } }],
          },
        ],
      }),
    ).toThrow(InvalidAddressError);
  });
});
