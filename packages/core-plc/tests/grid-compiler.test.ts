import { describe, expect, it } from 'vitest';
import { astToGrid, createEmptyRungGrid } from '../src/ast-to-grid.js';
import { compileLadderToDsl } from '../src/compiler.js';
import { evaluateGridPowerFlow } from '../src/grid-monitor.js';
import { searchLadderGrid } from '../src/grid-search.js';
import { gridToAst } from '../src/grid-to-ast.js';
import { DEFAULT_GRID_COLS, getGridSymbolTokens } from '../src/grid-types.js';
import type { LadderProgram } from '../src/types.js';
import { PlcVM } from '../src/vm.js';

describe('core-plc 2D grid <-> AST bidirectional compiler & topology validator', () => {
  it('round-trips self-holding, deep nested series/parallel, and direct-rail rungs faithfully', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          comment: '起保停',
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X0' },
                  { type: 'CONTACT_NO', operand: 'Y0' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          comment: '直接左母線驅動',
          condition: null,
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
        {
          rungIndex: 2,
          comment: '多層巢狀串並聯',
          condition: {
            type: 'PARALLEL',
            children: [
              {
                type: 'SERIES',
                children: [
                  { type: 'CONTACT_NO', operand: 'X2' },
                  {
                    type: 'PARALLEL',
                    children: [
                      { type: 'CONTACT_NO', operand: 'X3' },
                      { type: 'CONTACT_NC', operand: 'X4' },
                    ],
                  },
                ],
              },
              {
                type: 'SERIES',
                children: [
                  { type: 'CONTACT_NC', operand: 'X5' },
                  { type: 'CONTACT_NO', operand: 'X6' },
                ],
              },
            ],
          },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'M0' } },
            { output: { type: 'COIL_TMR', operand: 'T0', preset: 50 } },
          ],
        },
      ],
    };

    const grid = astToGrid(program);
    expect(grid.rungs).toHaveLength(3);
    expect(grid.rungs[0]?.cols).toBe(DEFAULT_GRID_COLS);
    expect(DEFAULT_GRID_COLS).toBe(12);

    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program).not.toBeNull();

    // 以 VM 真值表驗證轉換後 AST 與原始 AST 行為 100% 等價
    const origVm = new PlcVM(compileLadderToDsl(program));
    const gridVm = new PlcVM(compileLadderToDsl(compiled.program!));

    const testInputs = [
      { X0: true, X1: false, X2: false, X3: false, X4: false, X5: false, X6: false },
      { X0: false, X1: false, X2: true, X3: false, X4: false, X5: false, X6: false },
      { X0: false, X1: true, X2: false, X3: false, X4: true, X5: false, X6: true },
    ];

    for (const inp of testInputs) {
      expect(gridVm.step(inp, 20)).toEqual(origVm.step(inp, 20));
      expect(gridVm.getMemorySnapshot().M[0]).toBe(origVm.getMemorySnapshot().M[0]);
      expect(gridVm.getMemorySnapshot().T[0]?.accMs).toBe(
        origVm.getMemorySnapshot().T[0]?.accMs,
      );
    }
  });

  it('compiles nested 3-output branching (X0 -> [Y0, X1 -> [Y1, Y2]]) without false bridge errors', () => {
    // Row 0: [X0] ───────────────────────────── (Y0)
    //           │
    // Row 1:    └─ [X1] ─────────────────────── (Y1)
    //                                          │
    // Row 2:                                   └ (Y2)
    const r = createEmptyRungGrid(0, 3, 11);
    r.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    for (let c = 1; c <= 9; c += 1) r.hWires[0]![c] = true;
    r.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };

    // 分支縱線在 col 1（X0 右側）連到 row 1
    r.vWires[0]![1] = true;
    r.cells[1]![1] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } };
    for (let c = 2; c <= 9; c += 1) r.hWires[1]![c] = true;
    r.cells[1]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y1' } };

    // Y1 與 Y2 共用 X0 && X1 節點（縱線在 col 10 左側）
    r.vWires[1]![10] = true;
    r.cells[2]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y2' } };

    const compiled = gridToAst({ rungs: [r] });
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);

    const vm = new PlcVM(compileLadderToDsl(compiled.program!));
    expect(vm.step({ X0: false, X1: false }, 20)).toEqual({ Y0: false, Y1: false, Y2: false });
    expect(vm.step({ X0: true, X1: false }, 20)).toEqual({ Y0: true, Y1: false, Y2: false });
    expect(vm.step({ X0: true, X1: true }, 20)).toEqual({ Y0: true, Y1: true, Y2: true });
    expect(vm.step({ X0: false, X1: true }, 20)).toEqual({ Y0: false, Y1: false, Y2: false });
  });

  it('pinpoints invalid topologies (dangling contact, disconnected output, dangling wire, shorted contact, bridge, backfeed, octal)', () => {
    // 1. 孤立輸出線圈 (DISCONNECTED_OUTPUT)
    const rOrphan = createEmptyRungGrid(0, 1, 11);
    rOrphan.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    const resOrphan = gridToAst({ rungs: [rOrphan] });
    expect(resOrphan.ok).toBe(false);
    expect(resOrphan.errors.some((e) => e.code === 'DISCONNECTED_OUTPUT' && e.row === 0 && e.col === 10)).toBe(true);

    // 2. 懸空接點 (DANGLING_CONTACT)
    const rDangling = createEmptyRungGrid(0, 2, 11);
    rDangling.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    for (let c = 1; c <= 9; c += 1) rDangling.hWires[0]![c] = true;
    rDangling.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    rDangling.cells[1]![3] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } }; // 懸空！
    const resDangling = gridToAst({ rungs: [rDangling] });
    expect(resDangling.ok).toBe(false);
    expect(resDangling.errors.some((e) => e.code === 'DANGLING_CONTACT' && e.row === 1 && e.col === 3)).toBe(true);

    // 3. 死胡同懸空線尾 (DANGLING_WIRE)
    const rStub = createEmptyRungGrid(0, 2, 11);
    rStub.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    for (let c = 1; c <= 9; c += 1) rStub.hWires[0]![c] = true;
    rStub.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    rStub.vWires[0]![2] = true; // 往下懸空死胡同縱線！
    const resStub = gridToAst({ rungs: [rStub] });
    expect(resStub.ok).toBe(false);
    expect(resStub.errors.some((e) => e.code === 'DANGLING_WIRE' && e.row === 0 && e.col === 2)).toBe(true);

    // 4. 接點跨接短路 (SHORTED_CONTACT)
    const rShort = createEmptyRungGrid(0, 2, 11);
    rShort.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    rShort.cells[0]![1] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } };
    for (let c = 2; c <= 9; c += 1) rShort.hWires[0]![c] = true;
    rShort.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    // 用橫縱線把 X1 兩端直接旁路短接
    rShort.vWires[0]![1] = true;
    rShort.hWires[1]![1] = true;
    rShort.vWires[0]![2] = true;
    const resShort = gridToAst({ rungs: [rShort] });
    expect(resShort.ok).toBe(false);
    expect(resShort.errors.some((e) => e.code === 'SHORTED_CONTACT' && e.row === 0 && e.col === 1)).toBe(true);

    // 5. Wheatstone 橋接拓樸 (UNSUPPORTED_BRIDGE_TOPOLOGY)
    // Row 0: [X0](0) --(n1)-- [X2](2) --(out)
    // Row 1: [X1](0) --(n2)-- [X3](2) --(out)
    // Bridge: n1 --[X4](1)--> n2
    const rBridge = createEmptyRungGrid(0, 2, 11);
    rBridge.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    rBridge.hWires[0]![1] = true;
    rBridge.cells[0]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X2' } };
    for (let c = 3; c <= 9; c += 1) rBridge.hWires[0]![c] = true;
    rBridge.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };

    rBridge.cells[1]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } };
    rBridge.cells[1]![1] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X4' } };
    rBridge.cells[1]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X3' } };
    // 實際構造 n1 -> X4 -> n2：將 (0,1) 接至 (1,1)，使 row1 col1 成為 n1->n2 橋接；row1 col0 改接另一段
    // 更直觀的 3 欄 Wheatstone：
    const rWheat = createEmptyRungGrid(0, 3, 11);
    // 左母線 -> X0 (0,0) -> nA (0,1) -> hWire (0,1) -> X2 (0,2) -> out
    rWheat.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    rWheat.hWires[0]![1] = true;
    rWheat.cells[0]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X2' } };
    for (let c = 3; c <= 9; c += 1) rWheat.hWires[0]![c] = true;
    rWheat.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    // 中列：從 nA (0,1) 下拉 vWire(0,1) -> X4 (1,1) -> 下拉 vWire(1,2) 到 nB (2,2)
    rWheat.vWires[0]![1] = true;
    rWheat.cells[1]![1] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X4' } };
    rWheat.vWires[1]![2] = true;
    // 底列：左母線 -> X1 (2,0) -> hWire (2,1) -> nB (2,2) -> X3 (2,2) -> 上拉 vWire(0..1,3) 到 out
    rWheat.cells[2]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } };
    rWheat.hWires[2]![1] = true;
    rWheat.cells[2]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X3' } };
    rWheat.vWires[0]![3] = true;
    rWheat.vWires[1]![3] = true;

    const resBridge = gridToAst({ rungs: [rWheat] });
    expect(resBridge.ok).toBe(false);
    expect(resBridge.errors.some((e) => e.code === 'UNSUPPORTED_BRIDGE_TOPOLOGY')).toBe(true);

    // 6. 非法八進位位址 X8 與錯誤欄位放置
    const rBadAddr = createEmptyRungGrid(0, 1, 11);
    rBadAddr.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X8' } };
    for (let c = 1; c <= 9; c += 1) rBadAddr.hWires[0]![c] = true;
    rBadAddr.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    const resBadAddr = gridToAst({ rungs: [rBadAddr] });
    expect(resBadAddr.ok).toBe(false);
    expect(resBadAddr.errors.some((e) => e.code === 'INVALID_ADDRESS' && e.col === 0)).toBe(true);

    // 7. 逆向回頭線環路 (BACKFEED_LOOP)
    // row0: X0 (0,0) -> (0,1) -> X1 (0,1) -> (0,2) -> hWire(0,2..9) -> Y0
    // row1: vWire(0,2) 把 (0,2) 拉到 (1,2)，經 (1,1) 反向無法直通；改測閉合環路：
    // 用 vWire(0,1) 連 (0,1)-(1,1) 且 vWire(0,2) 連 (0,2)-(1,2) 只會並聯；
    // 要構成環路：netA=(0,1) 與 (1,2), netB=(0,2) 與 (1,1) 需跨接 -> 在 2D 網格中用兩條線繞過形成 X1(netA->netB) 與 X2(netB->netA)
    const rCycle = createEmptyRungGrid(0, 3, 11);
    rCycle.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    rCycle.cells[0]![1] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } }; // net1 -> net2
    rCycle.hWires[0]![2] = true;
    for (let c = 3; c <= 9; c += 1) rCycle.hWires[0]![c] = true;
    rCycle.cells[0]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    // 把 net2 (0,2)-(0,3) 往下繞回左邊 (2,1) 成為 net2，再經 X2 (2,1) 到 (2,2) 連回 net1？
    // 實作上：把 (0,2) 往下拉至 (1,2)，設 (1,1) 為 X2 但左接 net2 右接 net1 需要左導線：
    // 更簡潔地驗證逆向路徑：左母線 -> hWire(0,0..2) -> vWire(0,3) -> 接點在 (1,2) 但由右端 (1,3) 供電至左端 (1,2) 再往下至輸出！
    const rReverse = createEmptyRungGrid(0, 2, 11);
    rReverse.hWires[0]![0] = true;
    rReverse.hWires[0]![1] = true;
    rReverse.hWires[0]![2] = true;
    rReverse.vWires[0]![3] = true; // 把左母線拉到 (1,3)
    rReverse.cells[1]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } }; // 左端(1,2) 右端(1,3)
    rReverse.vWires[1]?.[2]; // 只有兩列，改 3 列把 (1,2) 導到 (2,2) 再接輸出
    const rRev3 = createEmptyRungGrid(0, 3, 11);
    rRev3.hWires[0]![0] = true;
    rRev3.hWires[0]![1] = true;
    rRev3.hWires[0]![2] = true;
    rRev3.vWires[0]![3] = true; // 左母線 -> (1,3)
    rRev3.cells[1]![2] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } }; // (1,2) -> (1,3)
    rRev3.vWires[1]![2] = true; // (1,2) -> (2,2)
    for (let c = 2; c <= 9; c += 1) rRev3.hWires[2]![c] = true;
    rRev3.cells[2]![10] = { kind: 'OUTPUT', node: { type: 'COIL_OUT', operand: 'Y0' } };
    const resReverse = gridToAst({ rungs: [rRev3] });
    expect(resReverse.ok).toBe(false);
    expect(resReverse.errors.some((e) => e.code === 'BACKFEED_LOOP')).toBe(true);
  });

  it('evaluates live topological power flow including INV inversion and dirty rung suppression', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X0' },
              { type: 'INV' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const grid = astToGrid(program);
    const vm = new PlcVM(compileLadderToDsl(program));

    // X0 = false -> 經 INV 反相後輸出導通，橫線與 Y0 皆亮起
    vm.step({ X0: false }, 20);
    const outCol = grid.rungs[0]!.cols - 1;
    const flowFalse = evaluateGridPowerFlow(grid, vm.getMemorySnapshot());
    expect(flowFalse.rungs[0]?.energizedCells[0]?.[0]).toBe(false); // X0 未導通
    expect(flowFalse.rungs[0]?.energizedCells[0]?.[1]).toBe(true);  // INV 反相後導通！
    expect(flowFalse.rungs[0]?.energizedHWires[0]?.[2]).toBe(true); // 後續橫線導通！
    expect(flowFalse.rungs[0]?.energizedCells[0]?.[outCol]).toBe(true); // Y0 導通！

    // X0 = true -> 經 INV 反相後斷開，後續橫線與 Y0 熄滅
    vm.step({ X0: true }, 20);
    const flowTrue = evaluateGridPowerFlow(grid, vm.getMemorySnapshot());
    expect(flowTrue.rungs[0]?.energizedCells[0]?.[0]).toBe(true);   // X0 導通
    expect(flowTrue.rungs[0]?.energizedCells[0]?.[1]).toBe(false);  // INV 輸出斷開
    expect(flowTrue.rungs[0]?.energizedHWires[0]?.[2]).toBe(false); // 後續橫線熄滅
    expect(flowTrue.rungs[0]?.energizedCells[0]?.[outCol]).toBe(false); // Y0 熄滅

    // dirtyRungIndices 包含 rung 0 時暫停電力流高亮
    const dirtyFlow = evaluateGridPowerFlow(grid, vm.getMemorySnapshot(), new Set([0]));
    expect(dirtyFlow.rungs[0]?.energizedCells[0]?.[0]).toBe(false);
    expect(dirtyFlow.rungs[0]?.energizedCells[0]?.[outCol]).toBe(false);

    // 驗證並聯縱線 energizedVWires 即時導通
    const parProg: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'PARALLEL',
            children: [
              { type: 'CONTACT_NO', operand: 'X0' },
              { type: 'CONTACT_NO', operand: 'X1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };
    const parGrid = astToGrid(parProg);
    const parVm = new PlcVM(compileLadderToDsl(parProg));
    parVm.step({ X0: true, X1: false }, 20);
    const parFlow = evaluateGridPowerFlow(parGrid, parVm.getMemorySnapshot());
    expect(parFlow.rungs[0]?.energizedVWires[0]?.[1]).toBe(true);
    expect(parFlow.rungs[0]?.energizedHWires[0]?.[1]).toBe(true);
  });

  it('Phase 2.10: tokenizes multi-cell instructions (2-col SET/STL, 3-col OUT T/C/ZRST), auto-expands beyond 12 cols, guards overlap, and searches grid', () => {
    // 1. Token 拆解驗證
    expect(getGridSymbolTokens({ kind: 'STL', operand: 'S0' })).toEqual({
      tokens: ['STL', 'S0'],
      span: 2,
      align: 'LEFT',
      isInstructionBox: true,
    });
    expect(
      getGridSymbolTokens({ kind: 'OUTPUT', node: { type: 'COIL_SET', operand: 'S20' } }),
    ).toEqual({
      tokens: ['SET', 'S20'],
      span: 2,
      align: 'RIGHT',
      isInstructionBox: true,
    });
    expect(
      getGridSymbolTokens({
        kind: 'OUTPUT',
        node: { type: 'COIL_TMR', operand: 'T0', preset: 50 },
      }),
    ).toEqual({
      tokens: ['OUT', 'T0', 'K50'],
      span: 3,
      align: 'RIGHT',
      isInstructionBox: true,
    });
    expect(
      getGridSymbolTokens({
        kind: 'OUTPUT',
        node: { type: 'COIL_ZRST', start: 'M0', end: 'M20' },
      }),
    ).toEqual({
      tokens: ['ZRST', 'M0', 'M20'],
      span: 3,
      align: 'RIGHT',
      isInstructionBox: true,
    });

    // 2. 10 個串聯接點 + 3 欄計時器輸出（10 + 3 = 13 欄 > 預設 12 欄）：astToGrid 自動擴欄並 0 錯誤 round-trip
    const wideProgram: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          comment: '超寬串聯測試',
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X0' },
              { type: 'CONTACT_NO', operand: 'X1' },
              { type: 'CONTACT_NO', operand: 'X2' },
              { type: 'CONTACT_NO', operand: 'X3' },
              { type: 'CONTACT_NO', operand: 'X4' },
              { type: 'CONTACT_NO', operand: 'X5' },
              { type: 'CONTACT_NO', operand: 'X6' },
              { type: 'CONTACT_NO', operand: 'X7' },
              { type: 'CONTACT_NO', operand: 'M0' },
              { type: 'CONTACT_NO', operand: 'M1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_TMR', operand: 'T0', preset: 50 } }],
        },
      ],
    };
    const wideGrid = astToGrid(wideProgram);
    expect(wideGrid.rungs[0]?.cols).toBe(13);
    const wideRt = gridToAst(wideGrid);
    expect(wideRt.ok).toBe(true);
    expect(wideRt.errors).toEqual([]);

    // 3. 接點誤放於 3 欄輸出 [OUT][T0][K50] 佔用區（cols 9..10）須於編譯期拒絕
    const rOverlap = createEmptyRungGrid(0, 1, 12);
    rOverlap.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
    for (let c = 1; c <= 9; c += 1) rOverlap.hWires[0]![c] = true;
    rOverlap.cells[0]![10] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X1' } }; // 與 [OUT][T0][K50] (cols 9..11) 重疊！
    rOverlap.cells[0]![11] = {
      kind: 'OUTPUT',
      node: { type: 'COIL_TMR', operand: 'T0', preset: 50 },
    };
    const overlapRes = gridToAst({ rungs: [rOverlap] });
    expect(overlapRes.ok).toBe(false);
    expect(overlapRes.errors.some((e) => e.code === 'INVALID_CELL_PLACEMENT' && e.col === 10)).toBe(
      true,
    );

    // 4. 純函式 searchLadderGrid 搜尋軟元件、指令與註解
    const mT0 = searchLadderGrid(wideGrid, 't0');
    expect(mT0).toHaveLength(1);
    expect(mT0[0]?.col).toBe(12);
    expect(mT0[0]?.label).toBe('OUT T0 K50');

    const mTmr = searchLadderGrid(wideGrid, 'tmr');
    expect(mTmr).toHaveLength(1);

    const mComment = searchLadderGrid(wideGrid, '超寬串聯');
    expect(mComment).toHaveLength(1);
    expect(mComment[0]?.kind).toBe('COMMENT');

    expect(searchLadderGrid(wideGrid, '   ')).toEqual([]);
  });
});
