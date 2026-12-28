import { describe, expect, it } from 'vitest';
import {
  applyLadderCommandToGrid,
  astToGrid,
  compileLadderToDsl,
  createBlankGridProgram,
  createEmptyRungGrid,
  DEFAULT_GRID_COLS,
  evaluateGridPowerFlow,
  filterCommandSuggestions,
  formatCellSymbolToCommand,
  gridToAst,
  parseLadderCommand,
  PlcVM,
  type GridCursorPosition,
  type LadderGridProgram,
  type LadderProgram,
} from '../src/index.js';

function execCommands(
  cmds: ReadonlyArray<string>,
  startGrid: LadderGridProgram = createBlankGridProgram(),
  startCursor: GridCursorPosition = { rungIdx: 0, row: 0, col: 0 },
): { grid: LadderGridProgram; cursor: GridCursorPosition } {
  let grid = startGrid;
  let cursor = startCursor;
  for (const raw of cmds) {
    const parsed = parseLadderCommand(raw);
    expect(parsed.ok, `Command "${raw}" should parse`).toBe(true);
    if (!parsed.ok) throw new Error(parsed.error.message);
    const applied = applyLadderCommandToGrid(grid, cursor, parsed.command);
    expect(applied.ok, `Command "${raw}" should apply`).toBe(true);
    if (!applied.ok) throw new Error(applied.error);
    grid = applied.grid;
    cursor = applied.nextCursor;
  }
  return { grid, cursor };
}

describe('Phase 2.8: Mitsubishi FX Step Ladder (STL S0–S99 / RET) & F4 Compaction', () => {
  it('parses STL / RET commands, autocompletes them, and rejects invalid operands', () => {
    const stlOk = parseLadderCommand('  stl   s20 ');
    expect(stlOk.ok).toBe(true);
    if (stlOk.ok) {
      expect(stlOk.normalizedText).toBe('STL S20');
      expect(stlOk.command).toEqual({ kind: 'STL_HEADER', mnemonic: 'STL', operand: 'S20' });
    }

    const retOk = parseLadderCommand('ret');
    expect(retOk.ok).toBe(true);
    if (retOk.ok) {
      expect(retOk.normalizedText).toBe('RET');
      expect(retOk.command).toEqual({ kind: 'STL_RET', mnemonic: 'RET' });
    }

    expect(parseLadderCommand('stl x0').ok).toBe(false);
    expect(parseLadderCommand('stl m0').ok).toBe(false);
    expect(parseLadderCommand('stl s100').ok).toBe(true);
    expect(parseLadderCommand('stl s599').ok).toBe(true);
    expect(parseLadderCommand('stl s600').ok).toBe(false);
    expect(parseLadderCommand('ret s0').ok).toBe(false);

    expect(filterCommandSuggestions('s').map((e) => e.keyword)).toContain('STL');
    expect(filterCommandSuggestions('r').map((e) => e.keyword)).toContain('RET');
    expect(formatCellSymbolToCommand({ kind: 'STL', operand: 'S0' }, 0)).toBe('STL S0');
    expect(formatCellSymbolToCommand({ kind: 'RET' }, 0)).toBe('RET');
  });

  it('enforces full Mitsubishi FX STL semantics: delayed reset, duplicate OUT isolation, TMR/OUT off-cleanup, SET preservation, and main-bus RST cleanup', () => {
    const program: LadderProgram = {
      rungs: [
        // R0: 主母線 M8002 -> SET S0
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S0' } }],
        },
        // R1: [STL S0] 直驅 OUT Y0 + TMR T0 K10
        {
          rungIndex: 1,
          stlState: 'S0',
          condition: null,
          outputs: [
            { output: { type: 'COIL_OUT', operand: 'Y0' } },
            { output: { type: 'COIL_TMR', operand: 'T0', preset: 10 } },
          ],
        },
        // R2: S0 內 X2 -> SET Y1（鎖存）與 X0 -> SET S20（觸發轉移，須延遲復位 S0）
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X2' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'Y1' } }],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
        },
        // R4: 緊接在 SET S20 後之同區間階梯（驗證邊界防呆 #1 延遲復位：當週期仍須執行 SET M50！）
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M50' } }],
        },
        // R5: [STL S20] 異狀態重複使用 OUT Y0（在 S0 活躍時絕不可把 Y0 覆蓋成 false）並以 X1 -> OUT S21 轉移
        {
          rungIndex: 5,
          stlState: 'S20',
          condition: null,
          outputs: [
            { output: { type: 'COIL_OUT', operand: 'Y0' } },
            {
              condition: { type: 'CONTACT_NO', operand: 'X1' },
              output: { type: 'COIL_OUT', operand: 'S21' },
            },
          ],
        },
        // R6: [STL S21] 不驅動 Y0/T0，改驅動 Y2（用於驗證離開 S0/S20 後自動清除 Y0 與 T0，但保留 SET Y1 與 M50）
        {
          rungIndex: 6,
          stlState: 'S21',
          condition: null,
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y2' } }],
        },
        // R7: [RET] 返回主母線
        {
          rungIndex: 7,
          isRet: true,
          condition: null,
          outputs: [],
        },
        // R8: 主母線 X3 -> RST S21（驗證主母線關閉步進狀態同樣觸發 Off-Cleanup）
        {
          rungIndex: 8,
          condition: { type: 'CONTACT_NO', operand: 'X3' },
          outputs: [{ output: { type: 'COIL_RST', operand: 'S21' } }],
        },
      ],
    };

    // 驗證 AST -> 2D Grid -> AST 往返零誤差
    const grid = astToGrid(program);
    const roundTrip = gridToAst(grid);
    expect(roundTrip.ok).toBe(true);
    expect(roundTrip.errors).toEqual([]);

    const dsl = compileLadderToDsl(roundTrip.program!);
    const vm = new PlcVM(dsl);

    // Scan 0：M8002=true -> S0=true，S20=false（不覆蓋 Y0！），同時 X2=true 鎖存 Y1
    vm.step({ X0: false, X1: false, X2: true, X3: false }, 20);
    let mem = vm.getMemorySnapshot();
    expect(mem.S[0]).toBe(true);
    expect(mem.S[20]).toBeFalsy();
    expect(mem.Y['Y0']).toBe(true);
    expect(mem.Y['Y1']).toBe(true);
    expect(mem.Y['Y2']).toBe(false);

    // 累計 T0 達 400ms
    for (let i = 0; i < 20; i += 1) {
      vm.step({ X0: false, X1: false, X2: false, X3: false }, 20);
    }
    expect(vm.getMemorySnapshot().T[0]?.accMs).toBeGreaterThan(0);

    // 按下 X0 轉移 S0 -> S20：
    // 1) 同區間後續階梯 SET M50 當週期必須執行（延遲復位生效）
    // 2) 離開 S0 後 S0=false、S20=true
    // 3) S20 亦有 OUT Y0 -> Y0 維持平順 ON、S0 的 T0 自動歸零、鎖存 Y1 維持 ON
    vm.step({ X0: true, X1: false, X2: false, X3: false }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.M[50]).toBe(true);
    expect(mem.S[0]).toBe(false);
    expect(mem.S[20]).toBe(true);
    expect(mem.Y['Y0']).toBe(true);
    expect(mem.T[0]?.accMs).toBe(0);
    expect(mem.T[0]?.done).toBe(false);
    expect(mem.Y['Y1']).toBe(true);

    // 按下 X1 以 OUT S21 轉移 S20 -> S21：S21 無 OUT Y0 -> Y0 自動清除為 false，Y2=true，鎖存 Y1 仍維持 true
    vm.step({ X0: false, X1: true, X2: false, X3: false }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.S[20]).toBe(false);
    expect(mem.S[21]).toBe(true);
    expect(mem.Y['Y0']).toBe(false);
    expect(mem.Y['Y2']).toBe(true);
    expect(mem.Y['Y1']).toBe(true);

    // 主母線 X3 執行 RST S21 -> S21=false，S21 的普通 OUT Y2 自動熄滅，鎖存 Y1 仍保留
    vm.step({ X0: false, X1: false, X2: false, X3: true }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.S[21]).toBe(false);
    expect(mem.Y['Y2']).toBe(false);
    expect(mem.Y['Y1']).toBe(true);
  });

  it('compiles and runs STL S21 omitting contacts with direct parallel multi-output (OUT Y0 + TMR T0 K20)', () => {
    // 邊界防呆 #1：STL S21 省略接點直接並聯多輸出（須先補 LD M8000 再發 MPS/MPP 避免空堆疊）
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S21' } }],
        },
        {
          rungIndex: 1,
          stlState: 'S21',
          condition: null,
          outputs: [
            { output: { type: 'COIL_OUT', operand: 'Y0' } },
            { output: { type: 'COIL_TMR', operand: 'T0', preset: 20 } },
          ],
        },
        {
          rungIndex: 2,
          isRet: true,
          condition: null,
          outputs: [],
        },
      ],
    };

    const dsl = compileLadderToDsl(program);
    const ops = dsl.map((i) => i.op);
    expect(ops).toEqual(['LD', 'SET', 'STL', 'LD', 'MPS', 'OUT', 'MPP', 'TMR', 'RET', 'END']);

    const rt = gridToAst(astToGrid(program));
    expect(rt.ok).toBe(true);

    const vm = new PlcVM(dsl);
    for (let i = 0; i <= 100; i += 1) {
      vm.step({}, 20);
    }
    const mem = vm.getMemorySnapshot();
    expect(mem.S[21]).toBe(true);
    expect(mem.Y['Y0']).toBe(true);
    expect(mem.T[0]?.done).toBe(true);
  });

  it('supports header-style standalone [STL S0] followed by direct-drive rung out y0 across F4 compaction and power-flow monitor', () => {
    // 邊界防呆 #3：標題式 [STL S0] 單獨成列 + 下一條無接點直連 out y0 + [RET]
    let { grid, cursor } = execCommands(['ld x0', 'set s0']);
    // R01：標題式 [STL S0] 單獨成列
    const stlRes = execCommands(['stl s0'], grid, cursor);
    grid = stlRes.grid;
    // 移至下一條 R02 (0, 0) 直接輸入 out y0（無前置接點）
    const outRes = execCommands(['out y0'], grid, { rungIdx: 2, row: 0, col: 0 });
    grid = outRes.grid;
    // R03：ret
    const retRes = execCommands(['ret'], grid, outRes.cursor);
    grid = retRes.grid;

    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program?.rungs[1]?.stlState).toBe('S0');
    expect(compiled.program?.rungs[1]?.outputs).toEqual([]);
    expect(compiled.program?.rungs[2]?.condition).toBeNull();
    expect(compiled.program?.rungs[2]?.outputs[0]?.output).toEqual({
      type: 'COIL_OUT',
      operand: 'Y0',
    });

    // F4 壓縮回寫後往返一致
    const compacted = astToGrid(compiled.program!);
    const vm = new PlcVM(compileLadderToDsl(compiled.program!));

    // S0 未置位（X0=false）：監控中 R01 [STL S0] (col 0..1) 與 R02 直驅橫線／Y0 皆不可亮起
    const outCol = compacted.rungs[2]!.cols - 1;
    vm.step({ X0: false }, 20);
    const flowOff = evaluateGridPowerFlow(compacted, vm.getMemorySnapshot());
    expect(flowOff.rungs[1]?.energizedCells[0]?.[0]).toBe(false);
    expect(flowOff.rungs[1]?.energizedCells[0]?.[1]).toBe(false);
    expect(flowOff.rungs[2]?.energizedHWires[0]?.[0]).toBe(false);
    expect(flowOff.rungs[2]?.energizedCells[0]?.[outCol]).toBe(false);

    // X0=true 置位 S0：R01 [STL S0] (col 0..1) 與 R02 直驅橫線／Y0 同步高亮導通
    vm.step({ X0: true }, 20);
    const memOn = vm.getMemorySnapshot();
    expect(memOn.S[0]).toBe(true);
    expect(memOn.Y['Y0']).toBe(true);
    const flowOn = evaluateGridPowerFlow(compacted, memOn);
    expect(flowOn.rungs[1]?.energizedCells[0]?.[0]).toBe(true);
    expect(flowOn.rungs[1]?.energizedCells[0]?.[1]).toBe(true);
    expect(flowOn.rungs[2]?.energizedHWires[0]?.[0]).toBe(true);
    expect(flowOn.rungs[2]?.energizedHWires[0]?.[outCol - 1]).toBe(true);
    expect(flowOn.rungs[2]?.energizedCells[0]?.[outCol]).toBe(true);
  });

  it('rejects MISSING_RET when STL is unclosed and INVALID_STL_PLACEMENT when RET appears outside STL', () => {
    const noRet = execCommands(['ld m8002', 'set s0', 'stl s0', 'out y0']);
    const noRetRes = gridToAst(noRet.grid);
    expect(noRetRes.ok).toBe(false);
    expect(noRetRes.errors.some((e) => e.code === 'MISSING_RET')).toBe(true);

    const bareRet = execCommands(['ret']);
    const bareRetRes = gridToAst(bareRet.grid);
    expect(bareRetRes.ok).toBe(false);
    expect(bareRetRes.errors.some((e) => e.code === 'INVALID_STL_PLACEMENT')).toBe(true);
  });

  it('simplifies active equipotential U-shaped empty wire detours on F4 compaction while still rejecting isolated closed wire rectangles', () => {
    // 1. 合法同電位 U 型空導線繞路 + 右移接點 + 多餘空白列 + Rung 註解
    const r0 = createEmptyRungGrid(0, 3, DEFAULT_GRID_COLS, '保留原始註解');
    r0.hWires[0]![0] = true;
    r0.hWires[0]![1] = true;
    r0.cells[0]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    for (let c = 3; c < DEFAULT_GRID_COLS - 1; c += 1) {
      r0.hWires[0]![c] = true;
    }
    // 在既有橫線 (col 4..5) 下方多畫一圈無接點 U 型空導線迴路
    r0.vWires[0]![4] = true;
    r0.hWires[1]![4] = true;
    r0.hWires[1]![5] = true;
    r0.vWires[0]![6] = true;
    r0.cells[0]![DEFAULT_GRID_COLS - 1] = {
      kind: 'OUTPUT',
      node: { type: 'COIL_OUT', operand: 'Y0' },
    };

    const compiled = gridToAst({ rungs: [r0] });
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);

    // F4 壓縮重排：自動壓成 1 列、X0 向左緊靠 col 0、消除所有 U 型冗餘線並保留註解
    const compacted = astToGrid(compiled.program!);
    expect(compacted.rungs).toHaveLength(1);
    expect(compacted.rungs[0]!.rows).toBe(1);
    expect(compacted.rungs[0]!.comment).toBe('保留原始註解');
    expect(compacted.rungs[0]!.cells[0]![0]).toEqual({
      kind: 'CONTACT',
      node: { type: 'CONTACT_NO', operand: 'X0' },
    });
    expect(compacted.rungs[0]!.vWires[0]!.every((v) => !v)).toBe(true);

    // 2. 邊界防呆 #2：完全孤立未接入主迴路的封閉矩形導線框（各交點雖 deg===2）仍須精準報 DANGLING_WIRE！
    const rIso = createEmptyRungGrid(0, 3, DEFAULT_GRID_COLS);
    rIso.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    for (let c = 1; c < DEFAULT_GRID_COLS - 1; c += 1) {
      rIso.hWires[0]![c] = true;
    }
    rIso.cells[0]![DEFAULT_GRID_COLS - 1] = {
      kind: 'OUTPUT',
      node: { type: 'COIL_OUT', operand: 'Y0' },
    };
    // 在第 1~2 列畫一個完全孤立的 2x2 封閉矩形線框（col 3..4，四個頂點 deg 皆為 2）
    rIso.hWires[1]![3] = true;
    rIso.hWires[1]![4] = true;
    rIso.hWires[2]![3] = true;
    rIso.hWires[2]![4] = true;
    rIso.vWires[1]![3] = true;
    rIso.vWires[1]![5] = true;

    const isoRes = gridToAst({ rungs: [rIso] });
    expect(isoRes.ok).toBe(false);
    expect(isoRes.errors.some((e) => e.code === 'DANGLING_WIRE')).toBe(true);
  });

  it('Phase 2.10: handles 2-col [STL][S0] span (col 0..1) cleanly across command apply, Backspace, and gridToAst without false DANGLING_WIRE/SHORTED_CONTACT', () => {
    const step1 = execCommands(['stl s0']);
    // 放完雙欄 [STL][S0] 後游標應直接落於欄 2
    expect(step1.cursor).toEqual({ rungIdx: 0, row: 0, col: 2 });

    // 禁止於 (0, 1)（[STL][S0] 延伸格）放接點
    const x0Parsed = parseLadderCommand('ld x0');
    expect(x0Parsed.ok).toBe(true);
    if (x0Parsed.ok) {
      const blocked = applyLadderCommandToGrid(
        step1.grid,
        { rungIdx: 0, row: 0, col: 1 },
        x0Parsed.command,
      );
      expect(blocked.ok).toBe(false);
    }

    // 緊接著從欄 2 接續打 x0 -> out y0 -> ret，應 0 錯誤通過 F4 並於 (0,1) 不誤報 DANGLING_WIRE / SHORTED_CONTACT
    const seq = execCommands(['ld x0', 'out y0', 'ret'], step1.grid, step1.cursor);
    // 即便人為在延伸格 (0, 1) 殘留 hWires[0][1]=true，亦不可誤報 DANGLING_WIRE 或 SHORTED_CONTACT
    seq.grid.rungs[0]!.hWires[0]![1] = true;
    const compiled = gridToAst(seq.grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program?.rungs[0]?.stlState).toBe('S0');
    expect(compiled.program?.rungs[0]?.condition).toEqual({ type: 'CONTACT_NO', operand: 'X0' });

    // 若非法於 (0, 1) 硬塞接點，必須報 INVALID_STL_PLACEMENT
    seq.grid.rungs[0]!.cells[0]![1] = {
      kind: 'CONTACT',
      node: { type: 'CONTACT_NO', operand: 'X1' },
    };
    const bad = gridToAst(seq.grid);
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.code === 'INVALID_STL_PLACEMENT' && e.col === 1)).toBe(true);
  });

  it('Phase 3.1: supports parallel dual-STL (S0 -> SET S20 + SET S80), S81 ZRST Y1 Y17 masking, retentive T250 across STL exit, and backward S21 -> S20 cleanup', () => {
    const program: LadderProgram = {
      rungs: [
        // 開機進入 S0 並 ZRST S20 S100
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'S0' } },
            { output: { type: 'COIL_ZRST', start: 'S20', end: 'S100' } },
          ],
        },
        // 主母線預設 PL4 (Y14) 恆亮
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y14' } }],
        },
        // 並行雙步進起點：STL S0 -> SET S20 + SET S80
        {
          rungIndex: 2,
          stlState: 'S0',
          condition: null,
          outputs: [
            { output: { type: 'COIL_SET', operand: 'S20' } },
            { output: { type: 'COIL_SET', operand: 'S80' } },
          ],
        },
        // STL S20 待機：X2 按下進入 S21
        {
          rungIndex: 3,
          stlState: 'S20',
          condition: { type: 'CONTACT_NO', operand: 'X2' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S21' } }],
        },
        // STL S21 運轉：驅動 Y1、覆寫 Y14=M8013、跑積算 T250 (K10=1000ms) 與通用 T0 (K10=1000ms)
        {
          rungIndex: 4,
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
              output: { type: 'COIL_TMR', operand: 'T250', preset: 10 },
            },
            {
              condition: {
                type: 'SERIES',
                children: [
                  { type: 'CONTACT_NO', operand: 'X6' },
                  { type: 'CONTACT_NO', operand: 'S80' },
                ],
              },
              output: { type: 'COIL_TMR', operand: 'T0', preset: 10 },
            },
          ],
        },
        // S21 反向轉移回 S20（X11 斷開時）
        {
          rungIndex: 5,
          condition: { type: 'CONTACT_NC', operand: 'X11' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }],
        },
        // 並行支路 STL S80：X6 斷開時切入 S81 急停遮罩
        {
          rungIndex: 6,
          stlState: 'S80',
          condition: { type: 'CONTACT_NC', operand: 'X6' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S81' } }],
        },
        // 並行支路 STL S81：ZRST Y1 Y17 遮罩前段馬達與燈號，再重寫 Y14=ON 與 Y0=1Hz 蜂鳴
        {
          rungIndex: 7,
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
        // S81 解除急停後按 X2 恢復 S80
        {
          rungIndex: 8,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X6' },
              { type: 'CONTACT_NO', operand: 'X2' },
            ],
          },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S80' } }],
        },
        { rungIndex: 9, isRet: true, condition: null, outputs: [] },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // 首週期 S0 -> 並行啟動 S20 + S80
    vm.step({ X2: false, X6: true, X11: true }, 20);
    expect(vm.getMemorySnapshot().S[20]).toBe(true);
    expect(vm.getMemorySnapshot().S[80]).toBe(true);
    expect(vm.getMemorySnapshot().S[0]).toBe(false);

    // 按 X2 進入 S21 並跑 500ms（25 ticks）
    let out = vm.step({ X2: true, X6: true, X11: true }, 20);
    for (let i = 0; i < 24; i += 1) {
      out = vm.step({ X2: false, X6: true, X11: true }, 20);
    }
    expect(vm.getMemorySnapshot().S[21]).toBe(true);
    expect(vm.getMemorySnapshot().S[80]).toBe(true);
    expect(out.Y1).toBe(true);
    expect(vm.getMemorySnapshot().T[250]?.accMs).toBe(500);

    // 觸發急停 X6=false：S80 -> S81，S81 以 ZRST Y1 Y17 立刻遮罩 Y1=false、Y14=true，且 T250 保留 500ms（T0 歸零）
    out = vm.step({ X2: false, X6: false, X11: true }, 20);
    expect(vm.getMemorySnapshot().S[21]).toBe(true);
    expect(vm.getMemorySnapshot().S[81]).toBe(true);
    expect(out.Y1).toBe(false);
    expect(out.Y14).toBe(true);
    expect(vm.getMemorySnapshot().T[250]?.accMs).toBe(500);
    expect(vm.getMemorySnapshot().T[0]?.accMs).toBe(0);

    // 解除急停（X6=true）按 X2 恢復 S80，次週期 S21 立即恢復 Y1=true 且 T250 自 500ms 接續累加
    vm.step({ X2: true, X6: true, X11: true }, 20);
    out = vm.step({ X2: false, X6: true, X11: true }, 20);
    expect(vm.getMemorySnapshot().S[80]).toBe(true);
    expect(out.Y1).toBe(true);
    expect(vm.getMemorySnapshot().T[250]?.accMs).toBe(520);

    // 邊界防呆 #2：反向轉移 S21 -> S20（X11=false）當週期 Y1 立即釋放為 false、主母線 Y14 不被誤清、且積算 T250 維持 520ms 不被 Off-Cleanup 歸零！
    out = vm.step({ X2: false, X6: true, X11: false }, 20);
    const snap = vm.getMemorySnapshot();
    expect(snap.S[20]).toBe(true);
    expect(snap.S[21]).toBe(false);
    expect(out.Y1).toBe(false);
    expect(snap.T[250]?.accMs).toBe(540); // 當週期 S21 執行後才退出，離場 Off-Cleanup 絕不清除 T250！
    expect(snap.T[0]?.accMs).toBe(0); // 通用型 T0 則由 Off-Cleanup 立即歸零
    // 次週期主母線 Y14 恆亮無誤
    out = vm.step({ X2: false, X6: true, X11: true }, 20);
    expect(out.Y1).toBe(false);
    expect(out.Y14).toBe(true);
    expect(vm.getMemorySnapshot().T[250]?.accMs).toBe(540);
  });
});
