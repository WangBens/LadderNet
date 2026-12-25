import type { LadderProgram, OutputNode } from '@laddernet/core-plc';
import type { Netlist, WiringEdge } from '@laddernet/core-wiring';
import { q1GoldenLadder, q1GoldenNetlist } from '@laddernet/questions';
import { temporal } from 'zundo';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import {
  applyAddOutputBranch,
  applyDeleteAtCursor,
  applyInsertContact,
  applyInsertOutput,
  reindexRungs,
  type ContactInsertion,
  type CursorTarget,
} from './ladderAstOps.js';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 建立第 1 題完整元件節點清單（含備用 X7/X10~X17、Y11~Y17、SR_NO_2、SR_NC_0、PB6 供自由拉線或測試違規）。
 */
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

export function createStarterLadder(): LadderProgram {
  return {
    rungs: [
      {
        rungIndex: 0,
        comment: '請使用 F5/F6/F7/F8 或上方按鈕編輯階梯圖',
        condition: { type: 'CONTACT_NO', operand: 'X0' },
        outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
      },
    ],
  };
}

interface LadderStoreState {
  program: LadderProgram;
  cursor: CursorTarget;
  setCursor: (cursor: CursorTarget) => void;
  insertContact: (contact: ContactInsertion, mode: 'SERIES' | 'PARALLEL') => void;
  setOutputAtCursor: (output: OutputNode) => void;
  addOutputBranchAtRung: (rungIdx: number, output: OutputNode) => void;
  deleteAtCursor: () => void;
  addRung: (afterRungIdx?: number) => void;
  deleteRung: (rungIdx: number) => void;
  setRungComment: (rungIdx: number, comment: string) => void;
  loadGoldenProgram: () => void;
  clearProgram: () => void;
  importProgram: (program: LadderProgram) => void;
}

/**
 * 階梯圖 AST 狀態樹（Zustand + Immer + zundo 50 步 Undo/Redo）。
 */
export const useLadderStore = create<LadderStoreState>()(
  temporal(
    immer((set) => ({
      program: cloneJson(q1GoldenLadder),
      cursor: { kind: 'COND', rungIdx: 0, path: [] },

      setCursor: (cursor) =>
        set((state) => {
          state.cursor = cursor;
        }),

      insertContact: (contact, mode) =>
        set((state) => {
          state.program = applyInsertContact(state.program, state.cursor, contact, mode);
        }),

      setOutputAtCursor: (output) =>
        set((state) => {
          state.program = applyInsertOutput(state.program, state.cursor, output);
        }),

      addOutputBranchAtRung: (rungIdx, output) =>
        set((state) => {
          state.program = applyAddOutputBranch(state.program, rungIdx, output);
        }),

      deleteAtCursor: () =>
        set((state) => {
          state.program = applyDeleteAtCursor(state.program, state.cursor);
          const safeRungIdx = Math.min(state.cursor.rungIdx, state.program.rungs.length - 1);
          const targetRung = state.program.rungs[safeRungIdx];
          if (targetRung === undefined) {
            state.cursor = { kind: 'EMPTY_COND', rungIdx: 0 };
          } else if (targetRung.condition === null) {
            state.cursor = { kind: 'EMPTY_COND', rungIdx: safeRungIdx };
          } else {
            state.cursor = { kind: 'COND', rungIdx: safeRungIdx, path: [] };
          }
        }),

      addRung: (afterRungIdx) =>
        set((state) => {
          const insertAt =
            afterRungIdx !== undefined
              ? Math.min(afterRungIdx + 1, state.program.rungs.length)
              : state.program.rungs.length;
          const nextRungs = [...state.program.rungs];
          nextRungs.splice(insertAt, 0, {
            rungIndex: insertAt,
            comment: '',
            condition: null,
            outputs: [{ output: { type: 'COIL_OUT', operand: 'M0' } }],
          });
          state.program = { rungs: reindexRungs(nextRungs) };
          state.cursor = { kind: 'EMPTY_COND', rungIdx: insertAt };
        }),

      deleteRung: (rungIdx) =>
        set((state) => {
          if (state.program.rungs.length <= 1) return;
          const nextRungs = reindexRungs(
            state.program.rungs.filter((_, idx) => idx !== rungIdx),
          );
          state.program = { rungs: nextRungs };
          const safeIdx = Math.min(rungIdx, nextRungs.length - 1);
          state.cursor = { kind: 'EMPTY_COND', rungIdx: safeIdx };
        }),

      setRungComment: (rungIdx, comment) =>
        set((state) => {
          const rung = state.program.rungs[rungIdx];
          if (rung !== undefined) {
            rung.comment = comment;
          }
        }),

      loadGoldenProgram: () =>
        set((state) => {
          state.program = cloneJson(q1GoldenLadder);
          state.cursor = { kind: 'COND', rungIdx: 0, path: [] };
        }),

      clearProgram: () =>
        set((state) => {
          state.program = createStarterLadder();
          state.cursor = { kind: 'COND', rungIdx: 0, path: [] };
        }),

      importProgram: (program) =>
        set((state) => {
          state.program = cloneJson(program);
          state.cursor = { kind: 'EMPTY_COND', rungIdx: 0 };
        }),
    })),
    {
      limit: 50,
      partialize: (state) => ({ program: state.program }),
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
