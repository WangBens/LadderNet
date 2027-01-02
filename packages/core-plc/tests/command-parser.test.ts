import { describe, expect, it } from 'vitest';
import {
  applyLadderCommandToGrid,
  backspaceAtGridCursor,
  compileLadderToDsl,
  createBlankGridProgram,
  deleteAtGridCursorWithFallback,
  describeCommandPreview,
  filterCommandSuggestions,
  formatCellSymbolToCommand,
  gridToAst,
  isRungGridEmpty,
  LADDER_COMMAND_CATALOG,
  parseLadderCommand,
  PlcVM,
  toggleCtrlArrowWire,
  type GridCursorPosition,
  type LadderGridProgram,
} from '../src/index.js';

function runCommandSequence(
  commands: ReadonlyArray<string>,
  startGrid: LadderGridProgram = createBlankGridProgram(),
  startCursor: GridCursorPosition = { rungIdx: 0, row: 0, col: 0 },
): { grid: LadderGridProgram; cursor: GridCursorPosition } {
  let grid = startGrid;
  let cursor = startCursor;
  for (const raw of commands) {
    const parsed = parseLadderCommand(raw);
    expect(parsed.ok, `Expected "${raw}" to parse cleanly`).toBe(true);
    if (!parsed.ok) throw new Error(parsed.error.message);
    const applied = applyLadderCommandToGrid(grid, cursor, parsed.command);
    expect(applied.ok, `Expected "${raw}" to apply cleanly`).toBe(true);
    if (!applied.ok) throw new Error(applied.error);
    grid = applied.grid;
    cursor = applied.nextCursor;
  }
  return { grid, cursor };
}

describe('Phase 2.6: GX Works2 Keyboard Command Parser & Autocomplete Catalog', () => {
  it('parses all contact, parallel, INV, coil, timer/counter, and app commands (case & whitespace tolerant)', () => {
    const cases: Array<[string, string, unknown]> = [
      ['ld x0', 'LD X0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'X0' } }],
      ['  LDI   y010  ', 'LDI Y10', { kind: 'CONTACT_SERIAL', mnemonic: 'LDI', node: { type: 'CONTACT_NC', operand: 'Y10' } }],
      ['and\u3000m12', 'AND M12', { kind: 'CONTACT_SERIAL', mnemonic: 'AND', node: { type: 'CONTACT_NO', operand: 'M12' } }],
      ['ANI t0', 'ANI T0', { kind: 'CONTACT_SERIAL', mnemonic: 'ANI', node: { type: 'CONTACT_NC', operand: 'T0' } }],
      ['ldp x000', 'LDP X0', { kind: 'CONTACT_SERIAL', mnemonic: 'LDP', node: { type: 'CONTACT_PULSE_UP', operand: 'X0' } }],
      ['ldf m8013', 'LDF M8013', { kind: 'CONTACT_SERIAL', mnemonic: 'LDF', node: { type: 'CONTACT_PULSE_DOWN', operand: 'M8013' } }],
      ['andp m8012', 'ANDP M8012', { kind: 'CONTACT_SERIAL', mnemonic: 'ANDP', node: { type: 'CONTACT_PULSE_UP', operand: 'M8012' } }],
      ['andf c3', 'ANDF C3', { kind: 'CONTACT_SERIAL', mnemonic: 'ANDF', node: { type: 'CONTACT_PULSE_DOWN', operand: 'C3' } }],
      ['  inv ', 'INV', { kind: 'CONTACT_SERIAL', mnemonic: 'INV', node: { type: 'INV' } }],
      ['or y0', 'OR Y0', { kind: 'CONTACT_PARALLEL', mnemonic: 'OR', node: { type: 'CONTACT_NO', operand: 'Y0' } }],
      ['ori m5', 'ORI M5', { kind: 'CONTACT_PARALLEL', mnemonic: 'ORI', node: { type: 'CONTACT_NC', operand: 'M5' } }],
      ['orp x1', 'ORP X1', { kind: 'CONTACT_PARALLEL', mnemonic: 'ORP', node: { type: 'CONTACT_PULSE_UP', operand: 'X1' } }],
      ['orf x2', 'ORF X2', { kind: 'CONTACT_PARALLEL', mnemonic: 'ORF', node: { type: 'CONTACT_PULSE_DOWN', operand: 'X2' } }],
      ['out y0', 'OUT Y0', { kind: 'OUTPUT', mnemonic: 'OUT', node: { type: 'COIL_OUT', operand: 'Y0' } }],
      ['out m1', 'OUT M1', { kind: 'OUTPUT', mnemonic: 'OUT', node: { type: 'COIL_OUT', operand: 'M1' } }],
      ['out s10', 'OUT S10', { kind: 'OUTPUT', mnemonic: 'OUT', node: { type: 'COIL_OUT', operand: 'S10' } }],
      ['out t0 k50', 'OUT T0 K50', { kind: 'OUTPUT', mnemonic: 'TMR', node: { type: 'COIL_TMR', operand: 'T0', preset: 50 } }],
      ['out t1 10', 'OUT T1 K10', { kind: 'OUTPUT', mnemonic: 'TMR', node: { type: 'COIL_TMR', operand: 'T1', preset: 10 } }],
      ['tmr t2 k0', 'TMR T2 K0', { kind: 'OUTPUT', mnemonic: 'TMR', node: { type: 'COIL_TMR', operand: 'T2', preset: 0 } }],
      ['out c0 k3', 'OUT C0 K3', { kind: 'OUTPUT', mnemonic: 'CNT', node: { type: 'COIL_CNT', operand: 'C0', preset: 3 } }],
      ['out c1 0', 'OUT C1 K0', { kind: 'OUTPUT', mnemonic: 'CNT', node: { type: 'COIL_CNT', operand: 'C1', preset: 0 } }],
      ['cnt c5 12', 'CNT C5 K12', { kind: 'OUTPUT', mnemonic: 'CNT', node: { type: 'COIL_CNT', operand: 'C5', preset: 12 } }],
      ['set m10', 'SET M10', { kind: 'OUTPUT', mnemonic: 'SET', node: { type: 'COIL_SET', operand: 'M10' } }],
      ['rst c0', 'RST C0', { kind: 'OUTPUT', mnemonic: 'RST', node: { type: 'COIL_RST', operand: 'C0' } }],
      ['pls m20', 'PLS M20', { kind: 'OUTPUT', mnemonic: 'PLS', node: { type: 'COIL_PLS', operand: 'M20' } }],
      ['plf y7', 'PLF Y7', { kind: 'OUTPUT', mnemonic: 'PLF', node: { type: 'COIL_PLF', operand: 'Y7' } }],
      ['altp y10', 'ALTP Y10', { kind: 'OUTPUT', mnemonic: 'ALTP', node: { type: 'COIL_ALTP', operand: 'Y10' } }],
      ['zrst m0 m20', 'ZRST M0 M20', { kind: 'OUTPUT', mnemonic: 'ZRST', node: { type: 'COIL_ZRST', start: 'M0', end: 'M20' } }],
    ];

    for (const [raw, expectedNorm, expectedCmd] of cases) {
      const res = parseLadderCommand(raw);
      expect(res.ok, `Command "${raw}" should succeed`).toBe(true);
      if (res.ok) {
        expect(res.normalizedText).toBe(expectedNorm);
        expect(res.command).toEqual(expectedCmd);
      }
    }
  });

  it('rejects invalid octal addresses, readonly targets, bad presets, and invalid ranges with exact diagnostics', () => {
    const rY9 = parseLadderCommand('ldi y9');
    expect(rY9.ok).toBe(false);
    if (!rY9.ok) {
      expect(rY9.error.code).toBe('INVALID_OCTAL_ADDRESS');
      expect(rY9.error.badToken).toBe('y9');
      expect(rY9.error.suggestion).toBe('Y11');
      expect(rY9.error.message).toContain('8 或 9');
    }

    const rX8 = parseLadderCommand('ld x8');
    expect(rX8.ok).toBe(false);
    if (!rX8.ok) {
      expect(rX8.error.code).toBe('INVALID_OCTAL_ADDRESS');
      expect(rX8.error.suggestion).toBe('X10');
    }

    const rX40 = parseLadderCommand('ld x40');
    expect(rX40.ok).toBe(false);
    if (!rX40.ok) {
      expect(rX40.error.code).toBe('INVALID_OCTAL_ADDRESS');
    }

    const rOutX0 = parseLadderCommand('out x0');
    expect(rOutX0.ok).toBe(false);
    if (!rOutX0.ok) {
      expect(rOutX0.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
      expect(rOutX0.error.badToken).toBe('x0');
    }

    const rSetSpecial = parseLadderCommand('set m8000');
    expect(rSetSpecial.ok).toBe(false);
    if (!rSetSpecial.ok) {
      expect(rSetSpecial.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
    }

    const rLdD0 = parseLadderCommand('ld d0');
    expect(rLdD0.ok).toBe(false);
    if (!rLdD0.ok) {
      expect(rLdD0.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
    }

    const rMissingK = parseLadderCommand('out t0');
    expect(rMissingK.ok).toBe(false);
    if (!rMissingK.ok) {
      expect(rMissingK.error.code).toBe('MISSING_OPERAND');
    }

    const rNegK = parseLadderCommand('out c0 k-1');
    expect(rNegK.ok).toBe(false);
    if (!rNegK.ok) {
      expect(rNegK.error.code).toBe('INVALID_PRESET');
      expect(rNegK.error.badToken).toBe('k-1');
    }

    const rTooBigK = parseLadderCommand('out t0 k40000');
    expect(rTooBigK.ok).toBe(false);
    if (!rTooBigK.ok) {
      expect(rTooBigK.error.code).toBe('INVALID_PRESET');
    }

    const rExtraOut = parseLadderCommand('out y0 k5');
    expect(rExtraOut.ok).toBe(false);
    if (!rExtraOut.ok) {
      expect(rExtraOut.error.code).toBe('TOO_MANY_OPERANDS');
    }

    const rInvExtra = parseLadderCommand('inv x0');
    expect(rInvExtra.ok).toBe(false);
    if (!rInvExtra.ok) {
      expect(rInvExtra.error.code).toBe('TOO_MANY_OPERANDS');
    }

    const rZrstOctal = parseLadderCommand('zrst y0 y9');
    expect(rZrstOctal.ok).toBe(false);
    if (!rZrstOctal.ok) {
      expect(rZrstOctal.error.code).toBe('INVALID_OCTAL_ADDRESS');
      expect(rZrstOctal.error.badToken).toBe('y9');
    }

    const rZrstOrder = parseLadderCommand('zrst m20 m5');
    expect(rZrstOrder.ok).toBe(false);
    if (!rZrstOrder.ok) {
      expect(rZrstOrder.error.code).toBe('INVALID_RANGE');
    }

    const rZrstMismatch = parseLadderCommand('zrst m0 y5');
    expect(rZrstMismatch.ok).toBe(false);
    if (!rZrstMismatch.ok) {
      expect(rZrstMismatch.error.code).toBe('INVALID_RANGE');
    }

    const rUnknown = parseLadderCommand('foobar d0 d1');
    expect(rUnknown.ok).toBe(false);
    if (!rUnknown.ok) {
      expect(rUnknown.error.code).toBe('UNKNOWN_COMMAND');
    }

    const rEmpty = parseLadderCommand('   ');
    expect(rEmpty.ok).toBe(false);
    if (!rEmpty.ok) {
      expect(rEmpty.error.code).toBe('EMPTY_INPUT');
    }
  });

  it('filters autocomplete suggestions accurately (l / o / out t / out c / F8 app-only)', () => {
    expect(LADDER_COMMAND_CATALOG.length).toBeGreaterThanOrEqual(24);

    const listL = filterCommandSuggestions('l').map((e) => e.keyword);
    expect(listL).toEqual(['LD', 'LDI', 'LDP', 'LDF', 'LD=', 'LDD<>']);

    const listO = filterCommandSuggestions('o').map((e) => e.keyword);
    expect(listO).toEqual(['OUT', 'OUT T', 'OUT C', 'OR', 'ORI', 'ORP', 'ORF']);

    const listOutSpace = filterCommandSuggestions('out ').map((e) => e.keyword);
    expect(listOutSpace).toEqual(['OUT', 'OUT T', 'OUT C']);

    const listOutT = filterCommandSuggestions('out t').map((e) => e.keyword);
    expect(listOutT).toEqual(['OUT T']);

    const listOutC = filterCommandSuggestions('out c0').map((e) => e.keyword);
    expect(listOutC).toEqual(['OUT C']);

    const listF8 = filterCommandSuggestions('', { appOnlyWhenEmpty: true }).map((e) => e.keyword);
    expect(listF8).toEqual([
      'SET',
      'RST',
      'OUT T',
      'OUT C',
      'PLS',
      'PLF',
      'ALTP',
      'ZRST',
      'CMP',
      'MOV',
      'DMOV',
      'MUL',
      'DDIV',
      'INCP',
      'DDRVA',
      'DDRVI',
      'DZRN',
      'DSW',
      'ADPRW',
    ]);
  });

  it('formats existing grid symbols back to editable GX Works2 commands', () => {
    expect(
      formatCellSymbolToCommand({ kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } }, 0),
    ).toBe('LD X0');
    expect(
      formatCellSymbolToCommand({ kind: 'CONTACT', node: { type: 'CONTACT_NC', operand: 'X1' } }, 1),
    ).toBe('ANI X1');
    expect(
      formatCellSymbolToCommand(
        { kind: 'OUTPUT', node: { type: 'COIL_TMR', operand: 'T0', preset: 50 } },
        10,
      ),
    ).toBe('OUT T0 K50');
    expect(
      formatCellSymbolToCommand(
        { kind: 'OUTPUT', node: { type: 'COIL_ZRST', start: 'M0', end: 'M20' } },
        10,
      ),
    ).toBe('ZRST M0 M20');
  });
});

describe('Phase 2.6: Smart Grid Command Application, Left-Rail Guard, 3+ Parallel Blind-Typing & Blank F4', () => {
  it('supports 3-branch continuous parallel blind typing at col 0 without writing vWires[*][0] and passes gridToAst + PlcVM', () => {
    // 全程免方向鍵盲打 3 支並聯自保持 + 計時器 + 計數器
    const { grid, cursor } = runCommandSequence([
      'ld x0',
      'or y0',
      'or m0',
      'ani x1',
      'out y0',
      'ld y0',
      'out t0 k10',
      'ld t0',
      'out c0 k2',
    ]);

    // R00 為 3 支並聯自保持，R01 為 T0，R02 為 C0，R03 為自動補出之底部空白編輯階梯
    expect(grid.rungs).toHaveLength(4);
    expect(isRungGridEmpty(grid.rungs[3]!)).toBe(true);
    expect(cursor).toEqual({ rungIdx: 3, row: 0, col: 0 });

    const r0 = grid.rungs[0]!;
    expect(r0.rows).toBe(3);

    // 邊界防呆 #1：左母線 col === 0 絕不寫入 vWires[*][0]
    for (let row = 0; row < r0.rows; row += 1) {
      expect(r0.vWires[row]![0]).toBe(false);
    }
    // 右側縱線連續銜接 (0->1->2)
    expect(r0.vWires[0]![1]).toBe(true);
    expect(r0.vWires[1]![1]).toBe(true);

    // 接點與橫線嚴格互斥，且輸出欄永不寫 hWires
    const outCol = r0.cols - 1;
    expect(r0.hWires[0]![0]).toBe(false);
    expect(r0.hWires[0]![1]).toBe(false);
    expect(r0.hWires[0]![2]).toBe(true);
    expect(r0.hWires[0]![outCol - 1]).toBe(true);
    expect(r0.hWires[0]![outCol]).toBe(false);

    // F4 轉換 0 錯誤並驗證 VM 實機邏輯行為
    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program?.rungs).toHaveLength(3);

    const vm = new PlcVM(compileLadderToDsl(compiled.program!));
    // 按下 X0 啟動並自保持 Y0
    vm.step({ X0: true, X1: false }, 20);
    expect(vm.getMemorySnapshot().Y['Y0']).toBe(true);
    // 放開 X0，由 OR Y0 自保持且持續累計 T0 至 1.0 秒 (K10)
    for (let i = 0; i < 50; i += 1) {
      vm.step({ X0: false, X1: false }, 20);
    }
    expect(vm.getMemorySnapshot().Y['Y0']).toBe(true);
    expect(vm.getMemorySnapshot().T[0]?.done).toBe(true);
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(1);

    // 按 X1 停止 Y0，T0 斷電歸零
    vm.step({ X0: false, X1: true }, 20);
    expect(vm.getMemorySnapshot().Y['Y0']).toBe(false);
    expect(vm.getMemorySnapshot().T[0]?.done).toBe(false);
  });

  it('supports mid-column 3-branch continuous parallel blind typing with both left and right vertical wires', () => {
    const { grid } = runCommandSequence([
      'ld x0',
      'and x1',
      'or m1',
      'or m2',
      'out y1',
    ]);

    const r0 = grid.rungs[0]!;
    expect(r0.rows).toBe(3);
    // anchorCol = 1 (> 0)，左右兩側縱線皆應連續補齊
    expect(r0.vWires[0]![1]).toBe(true);
    expect(r0.vWires[1]![1]).toBe(true);
    expect(r0.vWires[0]![2]).toBe(true);
    expect(r0.vWires[1]![2]).toBe(true);

    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program?.rungs[0]?.condition).toEqual({
      type: 'SERIES',
      children: [
        { type: 'CONTACT_NO', operand: 'X0' },
        {
          type: 'PARALLEL',
          children: [
            { type: 'CONTACT_NO', operand: 'X1' },
            { type: 'CONTACT_NO', operand: 'M1' },
            { type: 'CONTACT_NO', operand: 'M2' },
          ],
        },
      ],
    });
  });

  it('supports OR when cursor is explicitly placed on an empty cell below a contact or directly on a contact', () => {
    // 情況 B：游標直接停在既有接點 (0, 0) 上執行 OR
    const step1 = runCommandSequence(['ld x0']);
    const orParsed = parseLadderCommand('or y0');
    expect(orParsed.ok).toBe(true);
    if (!orParsed.ok) return;

    const appliedOnContact = applyLadderCommandToGrid(
      step1.grid,
      { rungIdx: 0, row: 0, col: 0 },
      orParsed.command,
    );
    expect(appliedOnContact.ok).toBe(true);
    if (!appliedOnContact.ok) return;

    expect(appliedOnContact.grid.rungs[0]?.cells[1]?.[0]).toEqual({
      kind: 'CONTACT',
      node: { type: 'CONTACT_NO', operand: 'Y0' },
    });
    expect(appliedOnContact.grid.rungs[0]?.vWires[0]?.[0]).toBe(false);
    expect(appliedOnContact.grid.rungs[0]?.vWires[0]?.[1]).toBe(true);

    // 接續由任意欄直接下 OUT Y0 應自動補齊橫線並通過 F4
    const outParsed = parseLadderCommand('out y0');
    expect(outParsed.ok).toBe(true);
    if (!outParsed.ok) return;
    const appliedOut = applyLadderCommandToGrid(
      appliedOnContact.grid,
      { rungIdx: 0, row: 0, col: 1 },
      outParsed.command,
    );
    expect(appliedOut.ok).toBe(true);
    if (!appliedOut.ok) return;

    const compiled = gridToAst(appliedOut.grid);
    expect(compiled.ok).toBe(true);
  });

  it('allows F4 conversion of a completely blank cleared grid without errors', () => {
    // 邊界防呆 #4：「清空」後直接按 F4 轉換應回傳合法空程式且無錯誤
    const blank = createBlankGridProgram();
    expect(blank.rungs).toHaveLength(1);
    expect(isRungGridEmpty(blank.rungs[0]!)).toBe(true);

    const compiled = gridToAst(blank);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program).toEqual({ rungs: [] });

    const dsl = compileLadderToDsl(compiled.program!);
    expect(dsl).toHaveLength(1);
    expect(dsl[0]?.op).toBe('END');
  });
});

describe('Phase 2.7: Ctrl+Arrow Wire Toggle (Draw/Retract) & Backspace/Delete Editing', () => {
  it('toggles horizontal wires with Ctrl+Right and retracts them cleanly with Ctrl+Left without touching contacts', () => {
    // 先於 (0,0) 放 X0，游標停在 (0,1)
    let { grid, cursor } = runCommandSequence(['ld x0']);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 1 });

    // Ctrl+→ 連畫 (0,1) 與 (0,2)
    let step = toggleCtrlArrowWire(grid, cursor, 'RIGHT');
    grid = step.grid;
    cursor = step.cursor;
    expect(grid.rungs[0]!.hWires[0]![1]).toBe(true);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 2 });

    step = toggleCtrlArrowWire(grid, cursor, 'RIGHT');
    grid = step.grid;
    cursor = step.cursor;
    expect(grid.rungs[0]!.hWires[0]![2]).toBe(true);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 3 });

    // Ctrl+← 收回 (0,2) 橫線
    step = toggleCtrlArrowWire(grid, cursor, 'LEFT');
    grid = step.grid;
    cursor = step.cursor;
    expect(grid.rungs[0]!.hWires[0]![2]).toBe(false);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 2 });

    // 再按 Ctrl+← 收回 (0,1) 橫線
    step = toggleCtrlArrowWire(grid, cursor, 'LEFT');
    grid = step.grid;
    cursor = step.cursor;
    expect(grid.rungs[0]!.hWires[0]![1]).toBe(false);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 1 });

    // 游標位於 (0,1) 按 Ctrl+← 經過已有接點 (0,0)：絕不覆蓋接點亦不寫入 hWires[0][0]
    step = toggleCtrlArrowWire(grid, cursor, 'LEFT');
    grid = step.grid;
    cursor = step.cursor;
    expect(step.modified).toBe(false);
    expect(grid.rungs[0]!.cells[0]![0]).not.toBeNull();
    expect(grid.rungs[0]!.hWires[0]![0]).toBe(false);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 0 });
  });

  it('toggles vertical wires with Ctrl+Down/Up, ignores left rail col=0, does not add rows on retract, and leaves blank rows valid for gridToAst', () => {
    let { grid } = runCommandSequence(['ld x0', 'out y0']);
    // 移回 R00 (0, 1)
    let cursor: GridCursorPosition = { rungIdx: 0, row: 0, col: 1 };

    // 1. Ctrl+↓ 畫下縱線並自動補第 1 列
    let step = toggleCtrlArrowWire(grid, cursor, 'DOWN');
    grid = step.grid;
    cursor = step.cursor;
    expect(grid.rungs[0]!.rows).toBe(2);
    expect(grid.rungs[0]!.vWires[0]![1]).toBe(true);
    expect(cursor).toEqual({ rungIdx: 0, row: 1, col: 1 });

    // 2. Ctrl+↑ 立即收回該縱線（不新增列），且殘留空白列經 gridToAst() 必須 0 錯誤通過
    step = toggleCtrlArrowWire(grid, cursor, 'UP');
    grid = step.grid;
    cursor = step.cursor;
    expect(grid.rungs[0]!.rows).toBe(2);
    expect(grid.rungs[0]!.vWires[0]![1]).toBe(false);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 1 });

    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program?.rungs).toHaveLength(1);

    // 3. 在已有縱線狀態下再按 Ctrl+↓ 應收回縱線且絕不補空白列
    step = toggleCtrlArrowWire(grid, cursor, 'DOWN'); // 畫回 vWires[0][1]=true
    grid = step.grid;
    const rowsBeforeRetract = grid.rungs[0]!.rows;
    step = toggleCtrlArrowWire(grid, { rungIdx: 0, row: 0, col: 1 }, 'DOWN'); // 收回
    expect(step.grid.rungs[0]!.vWires[0]![1]).toBe(false);
    expect(step.grid.rungs[0]!.rows).toBe(rowsBeforeRetract);

    // 4. 左母線 col === 0 按 Ctrl+↓ 必須忽略 vWires 且絕不新增空白列
    const blank = createBlankGridProgram();
    const leftRailRes = toggleCtrlArrowWire(blank, { rungIdx: 0, row: 0, col: 0 }, 'DOWN');
    expect(leftRailRes.modified).toBe(false);
    expect(leftRailRes.grid.rungs[0]!.rows).toBe(1);
    expect(leftRailRes.grid.rungs[0]!.vWires[0]![0]).toBe(false);
  });

  it('supports Backspace deleting previous cell and Delete falling back to previous cell when current is empty', () => {
    // 剛打完 ld x0 游標自動停於 (0, 1)
    let { grid, cursor } = runCommandSequence(['ld x0']);
    expect(cursor).toEqual({ rungIdx: 0, row: 0, col: 1 });

    // Backspace：退回 (0, 0) 並立即刪掉剛輸入的 X0
    let res = backspaceAtGridCursor(grid, cursor);
    expect(res.modified).toBe(true);
    expect(res.cursor).toEqual({ rungIdx: 0, row: 0, col: 0 });
    expect(res.grid.rungs[0]!.cells[0]![0]).toBeNull();

    // 空白第 1 列 col === 0 按 Backspace 應退回上一列 (0, 0)
    const twoRows = toggleCtrlArrowWire(createBlankGridProgram(), { rungIdx: 0, row: 0, col: 1 }, 'DOWN');
    const backRow = backspaceAtGridCursor(twoRows.grid, { rungIdx: 0, row: 1, col: 0 });
    expect(backRow.cursor).toEqual({ rungIdx: 0, row: 0, col: 0 });

    // Delete：先打 ld x0 與 and x1（游標於 (0, 2) 為空）
    const seq = runCommandSequence(['ld x0', 'and x1']);
    expect(seq.cursor).toEqual({ rungIdx: 0, row: 0, col: 2 });

    // 目前格 (0, 2) 為空，按 Delete 應連貫退刪 (0, 1) 的 X1 並將游標退至 (0, 1)
    res = deleteAtGridCursorWithFallback(seq.grid, seq.cursor);
    expect(res.modified).toBe(true);
    expect(res.cursor).toEqual({ rungIdx: 0, row: 0, col: 1 });
    expect(res.grid.rungs[0]!.cells[0]![1]).toBeNull();
    expect(res.grid.rungs[0]!.cells[0]![0]).not.toBeNull();
  });
});

describe('Phase 2.8.5: Shorthand Direct-Entry Rules, Anti-Hijack Autocomplete & Live Preview', () => {
  it('parses single-token contact shorthands (X/T/C/M/M8013/S), single-token Y coil, and two-token T/C coils', () => {
    const cases: Array<[string, string, unknown]> = [
      ['x0', 'LD X0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'X0' } }],
      ['X10', 'LD X10', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'X10' } }],
      ['c0', 'LD C0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'C0' } }],
      ['C1', 'LD C1', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'C1' } }],
      ['t0', 'LD T0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'T0' } }],
      ['T1', 'LD T1', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'T1' } }],
      ['m0', 'LD M0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'M0' } }],
      ['M8013', 'LD M8013', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'M8013' } }],
      ['s0', 'LD S0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'S0' } }],
      ['y0', 'OUT Y0', { kind: 'OUTPUT', mnemonic: 'OUT', node: { type: 'COIL_OUT', operand: 'Y0' } }],
      ['Y11', 'OUT Y11', { kind: 'OUTPUT', mnemonic: 'OUT', node: { type: 'COIL_OUT', operand: 'Y11' } }],
      ['t0 k50', 'OUT T0 K50', { kind: 'OUTPUT', mnemonic: 'TMR', node: { type: 'COIL_TMR', operand: 'T0', preset: 50 } }],
      ['t0 50', 'OUT T0 K50', { kind: 'OUTPUT', mnemonic: 'TMR', node: { type: 'COIL_TMR', operand: 'T0', preset: 50 } }],
      ['c0 k3', 'OUT C0 K3', { kind: 'OUTPUT', mnemonic: 'CNT', node: { type: 'COIL_CNT', operand: 'C0', preset: 3 } }],
      ['c0 3', 'OUT C0 K3', { kind: 'OUTPUT', mnemonic: 'CNT', node: { type: 'COIL_CNT', operand: 'C0', preset: 3 } }],
      // 顯式指令依然完整共存
      ['ld y0', 'LD Y0', { kind: 'CONTACT_SERIAL', mnemonic: 'LD', node: { type: 'CONTACT_NO', operand: 'Y0' } }],
      ['or y0', 'OR Y0', { kind: 'CONTACT_PARALLEL', mnemonic: 'OR', node: { type: 'CONTACT_NO', operand: 'Y0' } }],
      ['out m0', 'OUT M0', { kind: 'OUTPUT', mnemonic: 'OUT', node: { type: 'COIL_OUT', operand: 'M0' } }],
      ['set s0', 'SET S0', { kind: 'OUTPUT', mnemonic: 'SET', node: { type: 'COIL_SET', operand: 'S0' } }],
    ];

    for (const [raw, expectedNorm, expectedCmd] of cases) {
      const res = parseLadderCommand(raw);
      expect(res.ok, `Shorthand "${raw}" should parse cleanly`).toBe(true);
      if (res.ok) {
        expect(res.normalizedText).toBe(expectedNorm);
        expect(res.command).toEqual(expectedCmd);
      }
    }
  });

  it('rejects invalid octal shorthands (x8/y9/y18), D0, and extra shorthand args with exact suggestions', () => {
    const rX8 = parseLadderCommand('x8');
    expect(rX8.ok).toBe(false);
    if (!rX8.ok) {
      expect(rX8.error.code).toBe('INVALID_OCTAL_ADDRESS');
      expect(rX8.error.badToken).toBe('x8');
      expect(rX8.error.suggestion).toBe('X10');
    }

    const rY9 = parseLadderCommand('y9');
    expect(rY9.ok).toBe(false);
    if (!rY9.ok) {
      expect(rY9.error.code).toBe('INVALID_OCTAL_ADDRESS');
      expect(rY9.error.badToken).toBe('y9');
      expect(rY9.error.suggestion).toBe('Y11');
    }

    const rY18 = parseLadderCommand('y18');
    expect(rY18.ok).toBe(false);
    if (!rY18.ok) {
      expect(rY18.error.code).toBe('INVALID_OCTAL_ADDRESS');
      expect(rY18.error.badToken).toBe('y18');
      expect(rY18.error.suggestion).toBeTruthy();
    }

    const rD0 = parseLadderCommand('d0');
    expect(rD0.ok).toBe(false);
    if (!rD0.ok) {
      expect(rD0.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
    }

    const rExtra = parseLadderCommand('y0 k5');
    expect(rExtra.ok).toBe(false);
    if (!rExtra.ok) {
      expect(rExtra.error.code).toBe('TOO_MANY_OPERANDS');
    }

    const rNegT = parseLadderCommand('t0 k-5');
    expect(rNegT.ok).toBe(false);
    if (!rNegT.ok) {
      expect(rNegT.error.code).toBe('INVALID_PRESET');
    }
  });

  it('hides keyword autocomplete on device+digit shorthand and renders accurate live preview hints', () => {
    // 細節防呆 #1：輸入 s0 / c0 / t0 / x0 / y0 / t0 k10 時不回傳關鍵字補全（防 Enter 誤搶）
    expect(filterCommandSuggestions('s0')).toEqual([]);
    expect(filterCommandSuggestions('c0')).toEqual([]);
    expect(filterCommandSuggestions('t0')).toEqual([]);
    expect(filterCommandSuggestions('t0 k10')).toEqual([]);
    expect(filterCommandSuggestions('x0')).toEqual([]);
    expect(filterCommandSuggestions('y0')).toEqual([]);

    // 動態預覽文字驗證
    expect(describeCommandPreview('x0')?.text).toContain('常開接點 X0');
    expect(describeCommandPreview('y0')?.text).toContain('輸出線圈 (Y0)');
    expect(describeCommandPreview('t0 k10')?.text).toContain('[TMR T0 K10]');
    expect(describeCommandPreview('c0 k3')?.text).toContain('[CNT C0 K3]');
    expect(describeCommandPreview('t0')?.text).toContain('常開接點 T0');
    expect(describeCommandPreview('x')?.kind).toBe('HINT');
    expect(describeCommandPreview('x8')).toBeNull();
  });

  it('executes an end-to-end shorthand blind-typing ladder (x0 -> t0 k10 -> t0 -> y0) through gridToAst and PlcVM', () => {
    const { grid } = runCommandSequence(['x0', 't0 k10', 't0', 'y0']);
    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program?.rungs).toHaveLength(2);

    const vm = new PlcVM(compileLadderToDsl(compiled.program!));
    for (let i = 0; i < 49; i += 1) {
      vm.step({ X0: true }, 20);
    }
    expect(vm.getMemorySnapshot().Y['Y0']).toBe(false);
    vm.step({ X0: true }, 20); // 達 1000ms (K10)
    expect(vm.getMemorySnapshot().T[0]?.done).toBe(true);
    expect(vm.getMemorySnapshot().Y['Y0']).toBe(true);
  });

  it('Hardening v3: blocks Z index registers as bit contacts and allows RST on writable special D registers', () => {
    // 1. Z 變址暫存器不可作為串聯／並聯／簡寫位元接點（對齊 devices.ts assertReadableBitOperand）
    for (const raw of ['LD Z0', 'AND Z1', 'OR Z0', 'ORI Z2', 'z0']) {
      const res = parseLadderCommand(raw);
      expect(res.ok, `"${raw}" should fail`).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
        expect(res.error.message).toContain('D / Z');
      }
    }

    // 2. RST 允許寫入定位現在值暫存器（D8340 / D8350）與可寫通訊暫存器（D8400/8401/8420/8421）
    for (const raw of ['RST D8350', 'RST D8340', 'RST D8420']) {
      const res = parseLadderCommand(raw);
      expect(res.ok, `"${raw}" should succeed`).toBe(true);
      if (res.ok) {
        expect(res.command).toEqual({
          kind: 'OUTPUT',
          mnemonic: 'RST',
          node: { type: 'COIL_RST', operand: raw.split(' ')[1] },
        });
      }
    }

    // 3. OUT / SET 對 D8350 與 RST 對唯讀 RTC 暫存器（D8013）仍須嚴格攔截
    const rOutD8350 = parseLadderCommand('OUT D8350');
    expect(rOutD8350.ok).toBe(false);
    if (!rOutD8350.ok) {
      expect(rOutD8350.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
    }

    const rRstRtc = parseLadderCommand('RST D8013');
    expect(rRstRtc.ok).toBe(false);
    if (!rRstRtc.ok) {
      expect(rRstRtc.error.code).toBe('READONLY_OR_UNSUPPORTED_TARGET');
    }

    // 4. STL 缺操作數提示對齊 S0–S599
    const rStlMissing = parseLadderCommand('STL');
    expect(rStlMissing.ok).toBe(false);
    if (!rStlMissing.ok) {
      expect(rStlMissing.error.code).toBe('MISSING_OPERAND');
      expect(rStlMissing.error.message).toContain('S0–S599');
    }
  });

  it('Hardening v5: places 3-cell parallel comparison contacts (OR= / OR>) with right vertical wire at anchorCol + 3 and guards outCol overflow', () => {
    // 1. 情況 C（游標在既有 col 0 接點右側 col 1）：ld x0 -> or= d0 k10 -> out y0
    const seqCol0CaseC = runCommandSequence(['ld x0', 'or= d0 k10', 'out y0']);
    const rung0C = seqCol0CaseC.grid.rungs[0]!;
    expect(rung0C.vWires[0]![0]).toBe(false); // 永不寫入左母線 vWires[*][0]
    expect(rung0C.vWires[0]![1]).toBe(false); // 絕不切穿 3 格比較方塊中間
    expect(rung0C.vWires[0]![2]).toBe(false);
    expect(rung0C.vWires[0]![3]).toBe(true);  // 右側縱線精準落在 anchorCol(0) + 3 = 3
    expect(rung0C.hWires[0]![1]).toBe(true);
    expect(rung0C.hWires[0]![2]).toBe(true);

    const astCol0C = gridToAst(seqCol0CaseC.grid);
    expect(astCol0C.ok, JSON.stringify(astCol0C.errors)).toBe(true);
    expect(astCol0C.errors).toEqual([]);
    const dslCol0C = compileLadderToDsl(astCol0C.program!);
    const vmCol0C = new PlcVM(dslCol0C);
    vmCol0C.writeDataRegister(0, 10);
    expect(vmCol0C.step({ X0: false }, 20).Y0).toBe(true);
    vmCol0C.writeDataRegister(0, 5);
    expect(vmCol0C.step({ X0: false }, 20).Y0).toBe(false);
    expect(vmCol0C.step({ X0: true }, 20).Y0).toBe(true);

    // 2. 情況 B（游標直接停在 col 0 既有接點上）：在 X0 上輸入 or= d0 k10，右側縱線同樣在 col 3
    const start0 = runCommandSequence(['ld x0']);
    const parsedOrEq = parseLadderCommand('or= d0 k10');
    expect(parsedOrEq.ok).toBe(true);
    const appliedCaseB0 = applyLadderCommandToGrid(
      start0.grid,
      { rungIdx: 0, row: 0, col: 0 },
      parsedOrEq.ok ? parsedOrEq.command : ({} as never),
    );
    expect(appliedCaseB0.ok).toBe(true);
    if (appliedCaseB0.ok) {
      expect(appliedCaseB0.grid.rungs[0]!.vWires[0]![1]).toBe(false);
      expect(appliedCaseB0.grid.rungs[0]!.vWires[0]![3]).toBe(true);
      const parsedOut = parseLadderCommand('out y0');
      expect(parsedOut.ok).toBe(true);
      const withOut = applyLadderCommandToGrid(
        appliedCaseB0.grid,
        appliedCaseB0.nextCursor,
        parsedOut.ok ? parsedOut.command : ({} as never),
      );
      expect(withOut.ok).toBe(true);
      if (withOut.ok) {
        const compiled = gridToAst(withOut.grid);
        expect(compiled.ok, JSON.stringify(compiled.errors)).toBe(true);
        expect(() => compileLadderToDsl(compiled.program!)).not.toThrow();
      }
    }

    // 3. 在 col 1 接點右側（情況 C）與接點本體（情況 B）執行 OR> D1 K0：右側縱線落在 anchorCol(1) + 3 = 4
    const seqCol1CaseC = runCommandSequence(['ld x0', 'and x1', 'or> d1 k0', 'out y0']);
    const rung1C = seqCol1CaseC.grid.rungs[0]!;
    expect(rung1C.vWires[0]![1]).toBe(true);  // 左側縱線於 anchorCol = 1
    expect(rung1C.vWires[0]![2]).toBe(false); // 絕不切穿比較方塊
    expect(rung1C.vWires[0]![3]).toBe(false);
    expect(rung1C.vWires[0]![4]).toBe(true);  // 右側縱線精準落在 anchorCol(1) + 3 = 4
    const astCol1C = gridToAst(seqCol1CaseC.grid);
    expect(astCol1C.ok, JSON.stringify(astCol1C.errors)).toBe(true);
    expect(() => compileLadderToDsl(astCol1C.program!)).not.toThrow();

    const start1 = runCommandSequence(['ld x0', 'and x1']);
    const parsedOrGt = parseLadderCommand('or> d1 k0');
    expect(parsedOrGt.ok).toBe(true);
    const appliedCaseB1 = applyLadderCommandToGrid(
      start1.grid,
      { rungIdx: 0, row: 0, col: 1 },
      parsedOrGt.ok ? parsedOrGt.command : ({} as never),
    );
    expect(appliedCaseB1.ok).toBe(true);
    if (appliedCaseB1.ok) {
      expect(appliedCaseB1.grid.rungs[0]!.vWires[0]![1]).toBe(true);
      expect(appliedCaseB1.grid.rungs[0]!.vWires[0]![2]).toBe(false);
      expect(appliedCaseB1.grid.rungs[0]!.vWires[0]![4]).toBe(true);
    }

    // 4. 接近 outCol（12 欄網格 outCol=11，col 9 無法容納 3 格比較接點）：安全拒絕且不污染原網格
    const nearEdge = runCommandSequence(
      ['ld x0'],
      createBlankGridProgram(),
      { rungIdx: 0, row: 0, col: 9 },
    );
    const snapBefore = JSON.stringify(nearEdge.grid);
    const rejectedCaseC = applyLadderCommandToGrid(
      nearEdge.grid,
      nearEdge.cursor, // col = 10，anchorCol = 9，9 + 3 = 12 > 11
      parsedOrEq.ok ? parsedOrEq.command : ({} as never),
    );
    expect(rejectedCaseC.ok).toBe(false);
    expect(JSON.stringify(nearEdge.grid)).toBe(snapBefore);

    const rejectedCaseB = applyLadderCommandToGrid(
      nearEdge.grid,
      { rungIdx: 0, row: 0, col: 9 },
      parsedOrEq.ok ? parsedOrEq.command : ({} as never),
    );
    expect(rejectedCaseB.ok).toBe(false);
    expect(JSON.stringify(nearEdge.grid)).toBe(snapBefore);
  });

  it('Hardening v5: rejects ZRST crossing general counters (C0-C199) and high-speed counter (C253) at parse time', () => {
    const crossRange = parseLadderCommand('ZRST C0 C253');
    expect(crossRange.ok).toBe(false);
    if (!crossRange.ok) {
      expect(crossRange.error.code).toBe('INVALID_RANGE');
      expect(crossRange.error.message).toContain('高速計數器');
    }

    const validGeneral = parseLadderCommand('ZRST C0 C199');
    expect(validGeneral.ok).toBe(true);
    if (validGeneral.ok) {
      expect(validGeneral.normalizedText).toBe('ZRST C0 C199');
    }

    const validHsc = parseLadderCommand('ZRST C253 C253');
    expect(validHsc.ok).toBe(true);
    if (validHsc.ok) {
      expect(validHsc.normalizedText).toBe('ZRST C253 C253');
    }
  });
});
