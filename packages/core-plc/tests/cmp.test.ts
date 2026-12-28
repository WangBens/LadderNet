import { describe, expect, it } from 'vitest';
import {
  astToGrid,
  compileLadderToDsl,
  formatDslToText,
  gridToAst,
  parseLadderCommand,
  PlcVM,
  type LadderProgram,
} from '../src/index.js';

describe('Phase 4.1: Mitsubishi FX CMP (FNC 10) instruction, D0-D255 & S0-S599', () => {
  it('executes CMP K1 C0 M10 accurately for >, ==, < and holds state when rung condition is FALSE', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_PULSE_UP', operand: 'M3' },
          outputs: [{ output: { type: 'COIL_CNT', operand: 'C0', preset: 3 } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'C0' },
          outputs: [{ output: { type: 'COIL_RST', operand: 'C0' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            {
              output: { type: 'COIL_CMP', s1: 'K1', s2: 'C0', dest: 'M10' },
            },
          ],
        },
      ],
    };

    const dsl = compileLadderToDsl(program);
    expect(formatDslToText(dsl)).toContain('CMP K1 C0 M10');

    const vm = new PlcVM(dsl);
    // C0 = 0, X0 = ON -> K1 > C0 -> M10=ON, M11=OFF, M12=OFF
    vm.step({ X0: true }, 20);
    let mem = vm.getMemorySnapshot();
    expect(mem.M[10]).toBe(true);
    expect(mem.M[11]).toBe(false);
    expect(mem.M[12]).toBe(false);

    // X0 = OFF 時必須保持原結果不清除
    vm.step({ X0: false }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.M[10]).toBe(true);

    // 送第 1 顆 M3 脈波 -> C0 = 1 -> K1 == C0 -> M11=ON
    vm.writeHmiBit('M3', true);
    vm.step({ X0: true }, 20);
    vm.writeHmiBit('M3', false);
    vm.step({ X0: true }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.C[0]?.acc).toBe(1);
    expect(mem.M[10]).toBe(false);
    expect(mem.M[11]).toBe(true);
    expect(mem.M[12]).toBe(false);

    // 送第 2 顆 M3 脈波 -> C0 = 2 -> K1 < C0 -> M12=ON
    vm.writeHmiBit('M3', true);
    vm.step({ X0: true }, 20);
    vm.writeHmiBit('M3', false);
    vm.step({ X0: true }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.C[0]?.acc).toBe(2);
    expect(mem.M[10]).toBe(false);
    expect(mem.M[11]).toBe(false);
    expect(mem.M[12]).toBe(true);
  });

  it('supports D0-D255 and T0-T255 numeric sources and clears D on powerCycle()', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            { output: { type: 'COIL_TMR', operand: 'T0', preset: 20 } },
            { output: { type: 'COIL_CMP', s1: 'D0', s2: 'T0', dest: 'M20' } },
          ],
        },
      ],
    };
    const vm = new PlcVM(compileLadderToDsl(program));
    vm.writeDataRegister(0, 5); // D0 = 5（等同 T0 0.5s 格數）

    // t=0..400ms (T0 = 4 ticks < D0=5) -> M20 (>) ON
    for (let i = 0; i < 20; i += 1) vm.step({}, 20);
    expect(vm.getMemorySnapshot().M[20]).toBe(true);

    // 再推進 100ms (T0 = 5 ticks == D0=5) -> M21 (==) ON
    for (let i = 0; i < 5; i += 1) vm.step({}, 20);
    expect(vm.getMemorySnapshot().M[21]).toBe(true);

    // 再推進 100ms (T0 = 6 ticks > D0=5) -> M22 (<) ON
    for (let i = 0; i < 5; i += 1) vm.step({}, 20);
    expect(vm.getMemorySnapshot().M[22]).toBe(true);

    // powerCycle() 須清除 D0 與 M20..M22
    vm.powerCycle();
    const afterCycle = vm.getMemorySnapshot();
    expect(afterCycle.D[0]).toBeUndefined();
    expect(afterCycle.M[22]).toBeUndefined();
  });

  it('parses cmp direct-entry, supports S0-S599 ZRST/STL, and round-trips 4-cell CMP grid cleanly', () => {
    const parsed = parseLadderCommand('cmp k1 c0 m10');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.normalizedText).toBe('CMP K1 C0 M10');
      expect(parsed.command.kind).toBe('OUTPUT');
    }

    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [
            { output: { type: 'COIL_ZRST', start: 'S10', end: 'S500' } },
            { output: { type: 'COIL_SET', operand: 'S300' } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_CMP', s1: 'K1', s2: 'C0', dest: 'M10' } }],
        },
        {
          rungIndex: 2,
          stlState: 'S300',
          condition: null,
          outputs: [{ output: { type: 'COIL_ZRST', start: 'Y0', end: 'Y17' } }],
        },
        {
          rungIndex: 3,
          isRet: true,
          condition: null,
          outputs: [],
        },
      ],
    };

    const grid = astToGrid(prog, 12);
    const roundtrip = gridToAst(grid);
    expect(roundtrip.ok).toBe(true);
    expect(roundtrip.errors).toHaveLength(0);
    expect(formatDslToText(compileLadderToDsl(roundtrip.program!))).toBe(
      formatDslToText(compileLadderToDsl(prog)),
    );
  });
});
