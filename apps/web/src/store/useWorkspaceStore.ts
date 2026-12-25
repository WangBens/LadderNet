import {
  astToGrid,
  createEmptyRungGrid,
  DEFAULT_GRID_COLS,
  gridToAst,
  type ContactCellNode,
  type GridCompileError,
  type LadderGridProgram,
  type LadderProgram,
  type OutputNode,
} from '@laddernet/core-plc';
import type { Netlist, WiringEdge } from '@laddernet/core-wiring';
import { q1GoldenLadder, q1GoldenNetlist } from '@laddernet/questions';
import { temporal } from 'zundo';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import {
  cloneGridProgram,
  createParallelBranchByDrag,
  createStarterGridProgram,
  ctrlArrowDrawWire,
  deleteAtGridCursor,
  ensureMinRows,
  insertParallelContactBelow,
  placeContactWithAutoWire,
  placeOutputWithAutoWire,
  setHWireAt,
  setVWireAt,
  type ArrowDirection,
  type EditorToolMode,
  type GridCursor,
} from './gridEditOps.js';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createQ1WorkbenchBaseNodes(): Netlist['nodes'] {
  const baseNodes = cloneJson(q1GoldenNetlist.nodes);
  const existingIds = new Set(baseNodes.map((n) => n.id));
  const extras: Netlist['nodes'] = [
    { id: 'plc_x7', type: 'PLC_IN', address: 'X7' },
    { id: 'plc_x10', type: 'PLC_IN', address: 'X10' },
    { id: 'plc_x11', type: 'PLC_IN', address: 'X11' },
    { id: 'plc_x12', type: 'PLC_IN', address: 'X12' },
    { id: 'plc_x13', type: 'PLC_IN', address: 'X13' },
    { id: 'plc_y11', type: 'PLC_OUT', address: 'Y11', comGroup: 'COM1' },
    { id: 'plc_y12', type: 'PLC_OUT', address: 'Y12', comGroup: 'COM1' },
    { id: 'plc_y13', type: 'PLC_OUT', address: 'Y13', comGroup: 'COM1' },
    { id: 'sr_no2_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 2, pin: 'A' },
    { id: 'sr_no2_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 2, pin: 'B' },
    { id: 'sr_nc0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NC', contactIndex: 0, pin: 'A' },
    { id: 'sr_nc0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NC', contactIndex: 0, pin: 'B' },
    { id: 'pb1_nc_a', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NC', contactIndex: 0, pin: 'A' },
    { id: 'pb1_nc_b', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NC', contactIndex: 0, pin: 'B' },
    { id: 'pb2_nc_a', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NC', contactIndex: 0, pin: 'A' },
    { id: 'pb2_nc_b', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NC', contactIndex: 0, pin: 'B' },
  ];
  for (const extra of extras) {
    if (!existingIds.has(extra.id)) {
      baseNodes.push(extra);
    }
  }
  return baseNodes;
}

export function createGoldenDemoNetlist(): Netlist {
  return {
    nodes: createQ1WorkbenchBaseNodes(),
    edges: cloneJson(q1GoldenNetlist.edges),
  };
}

export function createEmptyNetlist(): Netlist {
  return {
    nodes: createQ1WorkbenchBaseNodes(),
    edges: [],
  };
}

function addDirty(list: number[], rungIdx: number): number[] {
  return list.includes(rungIdx) ? list : [...list, rungIdx];
}

interface LadderStoreState {
  /** 可編輯 2D 柵格程式（納入 zundo 50 步 Undo/Redo） */
  grid: LadderGridProgram;
  /** 最近一次 F4 轉換成功並生效之標準 AST（送往 VM 與自動批改） */
  compiledProgram: LadderProgram;
  /** 尚未執行 F4 轉換之灰底 Rung 索引清單 */
  dirtyRungIndices: number[];
  /** F4 轉換失敗時之結構化錯誤定位清單 */
  gridErrors: GridCompileError[];
  cursor: GridCursor;
  toolMode: EditorToolMode;

  setCursor: (cursor: GridCursor) => void;
  setToolMode: (mode: EditorToolMode) => void;
  placeContact: (contact: ContactCellNode, at?: GridCursor) => void;
  insertParallelBelow: (contact: ContactCellNode, at?: GridCursor) => void;
  placeOutput: (output: OutputNode, at?: GridCursor) => void;
  dragParallelBranch: (
    rungIdx: number,
    startRow: number,
    startCol: number,
    endRow: number,
    endCol: number,
  ) => void;
  setHWire: (rungIdx: number, row: number, col: number, enabled: boolean) => void;
  setVWire: (rungIdx: number, row: number, col: number, enabled: boolean) => void;
  ctrlArrowDraw: (dir: ArrowDirection) => void;
  deleteAtCursor: (at?: GridCursor) => void;
  addRowToRung: (rungIdx: number) => void;
  addRung: (afterRungIdx?: number) => void;
  deleteRung: (rungIdx: number) => void;
  /** GX Works2 F4 轉換：呼叫 gridToAst()，成功消除灰底並同步 compiledProgram */
  convertF4: () => boolean;
  /** 復原／重做後標記變更之 Rung 為未轉換 */
  markAllDirtyAfterHistory: () => void;
  loadGoldenProgram: () => void;
  clearProgram: () => void;
  importAstProgram: (program: LadderProgram) => void;
}

const initialGoldenGrid = astToGrid(q1GoldenLadder, DEFAULT_GRID_COLS);

export const useLadderStore = create<LadderStoreState>()(
  temporal(
    immer((set, get) => ({
      grid: cloneGridProgram(initialGoldenGrid),
      compiledProgram: cloneJson(q1GoldenLadder),
      dirtyRungIndices: [],
      gridErrors: [],
      cursor: { rungIdx: 0, row: 0, col: 0 },
      toolMode: 'SELECT',

      setCursor: (cursor) =>
        set((state) => {
          const safeRung = Math.max(0, Math.min(cursor.rungIdx, state.grid.rungs.length - 1));
          const r = state.grid.rungs[safeRung];
          if (!r) return;
          state.cursor = {
            rungIdx: safeRung,
            row: Math.max(0, Math.min(cursor.row, r.rows - 1)),
            col: Math.max(0, Math.min(cursor.col, r.cols - 1)),
          };
        }),

      setToolMode: (mode) =>
        set((state) => {
          state.toolMode = mode;
        }),

      placeContact: (contact, at) =>
        set((state) => {
          const target = at ?? state.cursor;
          state.grid = placeContactWithAutoWire(
            state.grid,
            target.rungIdx,
            target.row,
            target.col,
            contact,
          );
          const rung = state.grid.rungs[target.rungIdx];
          if (rung) {
            state.cursor = {
              rungIdx: target.rungIdx,
              row: target.row,
              col: Math.min(target.col + 1, rung.cols - 1),
            };
          }
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, target.rungIdx);
        }),

      insertParallelBelow: (contact, at) =>
        set((state) => {
          const target = at ?? state.cursor;
          const res = insertParallelContactBelow(
            state.grid,
            target.rungIdx,
            target.row,
            target.col,
            contact,
          );
          state.grid = res.grid;
          state.cursor = {
            rungIdx: target.rungIdx,
            row: res.nextRow,
            col: target.col,
          };
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, target.rungIdx);
        }),

      placeOutput: (output, at) =>
        set((state) => {
          const target = at ?? state.cursor;
          state.grid = placeOutputWithAutoWire(
            state.grid,
            target.rungIdx,
            target.row,
            output,
          );
          const rung = state.grid.rungs[target.rungIdx];
          if (rung) {
            state.cursor = {
              rungIdx: target.rungIdx,
              row: target.row,
              col: rung.cols - 1,
            };
          }
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, target.rungIdx);
        }),

      dragParallelBranch: (rungIdx, startRow, startCol, endRow, endCol) =>
        set((state) => {
          state.grid = createParallelBranchByDrag(
            state.grid,
            rungIdx,
            startRow,
            startCol,
            endRow,
            endCol,
          );
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      setHWire: (rungIdx, row, col, enabled) =>
        set((state) => {
          state.grid = setHWireAt(state.grid, rungIdx, row, col, enabled);
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      setVWire: (rungIdx, row, col, enabled) =>
        set((state) => {
          state.grid = setVWireAt(state.grid, rungIdx, row, col, enabled);
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      ctrlArrowDraw: (dir) =>
        set((state) => {
          const res = ctrlArrowDrawWire(state.grid, state.cursor, dir);
          state.grid = res.grid;
          state.cursor = res.cursor;
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, res.cursor.rungIdx);
        }),

      deleteAtCursor: (at) =>
        set((state) => {
          const target = at ?? state.cursor;
          state.grid = deleteAtGridCursor(
            state.grid,
            target.rungIdx,
            target.row,
            target.col,
          );
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, target.rungIdx);
        }),

      addRowToRung: (rungIdx) =>
        set((state) => {
          const r = state.grid.rungs[rungIdx];
          if (!r) return;
          state.grid.rungs[rungIdx] = ensureMinRows(r, r.rows + 1);
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      addRung: (afterRungIdx) =>
        set((state) => {
          const insertAt =
            afterRungIdx !== undefined
              ? Math.min(afterRungIdx + 1, state.grid.rungs.length)
              : state.grid.rungs.length;
          const nextRungs = [...state.grid.rungs];
          nextRungs.splice(insertAt, 0, createEmptyRungGrid(insertAt, 1, DEFAULT_GRID_COLS, ''));
          state.grid = {
            rungs: nextRungs.map((r, i) => ({ ...r, rungIndex: i })),
          };
          state.cursor = { rungIdx: insertAt, row: 0, col: 0 };
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, insertAt);
        }),

      deleteRung: (rungIdx) =>
        set((state) => {
          if (state.grid.rungs.length <= 1) return;
          const nextRungs = state.grid.rungs
            .filter((_, i) => i !== rungIdx)
            .map((r, i) => ({ ...r, rungIndex: i }));
          state.grid = { rungs: nextRungs };
          const safeIdx = Math.min(rungIdx, nextRungs.length - 1);
          state.cursor = { rungIdx: safeIdx, row: 0, col: 0 };
          state.dirtyRungIndices = nextRungs.map((_, i) => i);
        }),

      convertF4: () => {
        const result = gridToAst(get().grid);
        if (result.ok && result.program !== null) {
          set((state) => {
            state.compiledProgram = result.program!;
            state.dirtyRungIndices = [];
            state.gridErrors = [];
          });
          return true;
        }
        set((state) => {
          state.gridErrors = result.errors;
          const firstErr = result.errors[0];
          if (firstErr !== undefined) {
            state.cursor = {
              rungIdx: Math.max(0, Math.min(firstErr.rungIndex, state.grid.rungs.length - 1)),
              row: firstErr.row,
              col: firstErr.col,
            };
          }
        });
        return false;
      },

      markAllDirtyAfterHistory: () =>
        set((state) => {
          state.dirtyRungIndices = state.grid.rungs.map((_, i) => i);
          state.gridErrors = [];
        }),

      loadGoldenProgram: () =>
        set((state) => {
          state.grid = astToGrid(q1GoldenLadder, DEFAULT_GRID_COLS);
          state.compiledProgram = cloneJson(q1GoldenLadder);
          state.dirtyRungIndices = [];
          state.gridErrors = [];
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),

      clearProgram: () =>
        set((state) => {
          const starter = createStarterGridProgram();
          const compiled = gridToAst(starter);
          state.grid = starter;
          if (compiled.ok && compiled.program !== null) {
            state.compiledProgram = compiled.program;
          }
          state.dirtyRungIndices = [];
          state.gridErrors = [];
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),

      importAstProgram: (program) =>
        set((state) => {
          const nextGrid = astToGrid(program, DEFAULT_GRID_COLS);
          state.grid = nextGrid;
          state.compiledProgram = cloneJson(program);
          state.dirtyRungIndices = [];
          state.gridErrors = [];
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),
    })),
    {
      limit: 50,
      partialize: (state) => ({ grid: state.grid }),
    },
  ),
);

interface WiringStoreState {
  netlist: Netlist;
  addWire: (from: string, to: string) => void;
  removeWire: (edgeId: string) => void;
  loadGoldenWiring: () => void;
  clearWires: () => void;
  importNetlist: (netlist: Netlist) => void;
}

export const useWiringStore = create<WiringStoreState>()(
  immer((set) => ({
    netlist: createGoldenDemoNetlist(),

    addWire: (from, to) =>
      set((state) => {
        if (from === to) return;
        const dup = state.netlist.edges.some(
          (e) =>
            (e.from === from && e.to === to) || (e.from === to && e.to === from),
        );
        if (dup) return;
        const edge: WiringEdge = {
          id: `w_${from}_${to}_${state.netlist.edges.length}`,
          from,
          to,
        };
        state.netlist.edges.push(edge);
      }),

    removeWire: (edgeId) =>
      set((state) => {
        state.netlist.edges = state.netlist.edges.filter((e) => e.id !== edgeId);
      }),

    loadGoldenWiring: () =>
      set((state) => {
        state.netlist = createGoldenDemoNetlist();
      }),

    clearWires: () =>
      set((state) => {
        state.netlist = createEmptyNetlist();
      }),

    importNetlist: (netlist) =>
      set((state) => {
        state.netlist = cloneJson(netlist);
      }),
  })),
);
