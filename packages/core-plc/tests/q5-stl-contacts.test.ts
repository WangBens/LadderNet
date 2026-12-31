import { describe, expect, it } from 'vitest';
import {
  astToGrid,
  compileLadderToDsl,
  evaluateGridPowerFlow,
  gridToAst,
  PlcVM,
  type LadderProgram,
} from '../src/index.js';

describe('Phase 7.1：一般階梯讀取步進狀態接點 S（LDI S0 / ANI S20 / S30 / S32 / S21 / S31）', () => {
  const program: LadderProgram = {
    rungs: [
      {
        rungIndex: 0,
        comment: '一般階梯：運轉中過載鎖定 M0（排除 S0/S20/S30/S32 停轉狀態）',
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NC', operand: 'X15' },
            { type: 'CONTACT_NC', operand: 'S0' },
            { type: 'CONTACT_NC', operand: 'S20' },
            { type: 'CONTACT_NC', operand: 'S30' },
            { type: 'CONTACT_NC', operand: 'S32' },
          ],
        },
        outputs: [{ output: { type: 'COIL_SET', operand: 'M0' } }],
      },
      {
        rungIndex: 1,
        comment: '一般階梯：關門活體偵測（排除開門 S21/S31）',
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: 'X6' },
            { type: 'CONTACT_NC', operand: 'S21' },
            { type: 'CONTACT_NC', operand: 'S31' },
          ],
        },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'M3' } }],
      },
      {
        rungIndex: 2,
        condition: { type: 'CONTACT_NO', operand: 'M8002' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S0' } }],
      },
      {
        rungIndex: 3,
        stlState: 'S0',
        condition: { type: 'CONTACT_NO', operand: 'X0' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
      },
      {
        rungIndex: 4,
        stlState: 'S20',
        condition: { type: 'CONTACT_NO', operand: 'X1' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S21' } }],
      },
      {
        rungIndex: 5,
        stlState: 'S21',
        condition: null,
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y11' } }],
      },
      {
        rungIndex: 6,
        condition: { type: 'CONTACT_NO', operand: 'X2' },
        outputs: [{ output: { type: 'COIL_SET', operand: 'S22' } }],
      },
      {
        rungIndex: 7,
        stlState: 'S22',
        condition: null,
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y12' } }],
      },
      {
        rungIndex: 8,
        isRet: true,
        condition: null,
        outputs: [],
      },
    ],
  };

  it('可正確編譯、在 VM 跨狀態執行並於 2D 柵格監控即時高亮電力流', () => {
    const dsl = compileLadderToDsl(program);
    expect(dsl.some((i) => i.op === 'ANI' && i.operand === 'S20')).toBe(true);
    expect(dsl.some((i) => i.op === 'ANI' && i.operand === 'S21')).toBe(true);

    const grid = astToGrid(program);
    const roundTrip = gridToAst(grid);
    expect(roundTrip.ok).toBe(true);
    expect(roundTrip.errors).toHaveLength(0);

    const vm = new PlcVM(compileLadderToDsl(roundTrip.program!));

    // Scan 0：M8002 初始化 S0（X15=true 正常開機）
    vm.step({ X0: false, X15: true }, 20);
    expect(vm.getMemorySnapshot().S[0]).toBe(true);
    expect(vm.getMemorySnapshot().M[0]).toBeFalsy();

    // S0 活躍下 X15=false（TH 跳脫）因 /S0=false 不得觸發 M0
    vm.step({ X0: false, X15: false }, 20);
    expect(vm.getMemorySnapshot().S[0]).toBe(true);
    expect(vm.getMemorySnapshot().M[0]).toBeFalsy();

    // 進入 S20（待機）：X15=false 仍因 S20=true 不得觸發 M0
    vm.step({ X0: true, X15: false }, 20);
    expect(vm.getMemorySnapshot().S[20]).toBe(true);
    expect(vm.getMemorySnapshot().M[0]).toBeFalsy();

    // 先由 S20 按 X1 轉入 S21（開門中），再於 S21 期間觸發活體 X6=true -> 因 /S21=false，M3 必為 false
    vm.step({ X1: true, X15: true }, 20);
    expect(vm.getMemorySnapshot().S[21]).toBe(true);
    vm.step({ X6: true, X15: true }, 20);
    expect(vm.getMemorySnapshot().M[3]).toBe(false);
    expect(vm.getMemorySnapshot().M[0]).toBeFalsy();

    vm.step({ X6: true, X15: false }, 20);
    let mem = vm.getMemorySnapshot();
    expect(mem.M[0]).toBe(true);
    expect(mem.M[3]).toBe(false);

    // 驗證一般階梯（rung 0）之 S 接點電力流即時高亮
    const flow = evaluateGridPowerFlow(grid, mem);
    expect(flow.rungs[0]!.energizedCells[0]![0]).toBe(true); // /X15
    expect(flow.rungs[0]!.energizedCells[0]![1]).toBe(true); // /S0
    expect(flow.rungs[0]!.energizedCells[0]![2]).toBe(true); // /S20

    // 進入 S22（關門中）：X6=true（活體接近）因 /S21 & /S31 皆導通而觸發 M3=true
    vm.step({ X2: true, X6: true, X15: true }, 20);
    vm.step({ X6: true, X15: true }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.S[22]).toBe(true);
    expect(mem.M[3]).toBe(true);
  });
});
