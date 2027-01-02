import {
  validateWiringStage,
  type WiringStageValidationResult,
} from '@laddernet/core-grader';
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
  type ParsedCommandPlacement,
} from '@laddernet/core-plc';
import type { Netlist, WireColor, WiringEdge } from '@laddernet/core-wiring';
import { temporal } from 'zundo';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { getQuestionUi } from '../questions/registry.js';
import {
  applyLadderCommandToGrid,
  backspaceAtGridCursor,
  createBlankGridProgram,
  createParallelBranchByDrag,
  ctrlArrowDrawWire,
  deleteAtGridCursor,
  deleteAtGridCursorWithFallback,
  ensureMinRows,
  ensureTrailingBlankRung,
  insertParallelContactBelow,
  isRungGridEmpty,
  placeContactWithAutoWire,
  placeOutputWithAutoWire,
  setHWireAt,
  setVWireAt,
  type ArrowDirection,
  type EditorToolMode,
  type GridCursor,
} from './gridEditOps.js';
import {
  arePinsInSameNet,
  rebalanceSameColorNetMst,
  type Point2D,
} from '../utils/wireGeometry.js';
import {
  type PlacedComponentState,
  type WiringComponentId,
} from './wiringCatalog.js';
import type {
  PersistedGradeSummary,
  PersistedWorkspaceV1,
  StageKey,
} from './workspacePersistence.js';

export type { StageKey };

export function stageKeyToNum(key: StageKey, hasHmi: boolean): ExamStage {
  switch (key) {
    case 'guide':
      return 0;
    case 'wiring':
      return 1;
    case 'hmi':
      return hasHmi ? 2 : 1;
    case 'ladder':
      return hasHmi ? 3 : 2;
    case 'simulate':
      return hasHmi ? 4 : 3;
  }
}

export function numToStageKey(num: ExamStage, hasHmi: boolean): StageKey {
  if (num === 0) return 'guide';
  if (num === 1) return 'wiring';
  if (hasHmi) {
    if (num === 2) return 'hmi';
    if (num === 3) return 'ladder';
    return 'simulate';
  }
  if (num === 2) return 'ladder';
  return 'simulate';
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createEmptyExamNetlist(questionId = 'q1'): Netlist {
  return {
    nodes: getQuestionUi(questionId).wiringCatalog.createBaseNodes(),
    edges: [],
  };
}

export function createGoldenDemoNetlist(
  questionId = 'q1',
  plcInputType: 'PNP' | 'NPN' = 'PNP',
): Netlist {
  const qDef = getQuestionUi(questionId);
  if (qDef.goldenNetlistByPolarity !== undefined) {
    return cloneJson(qDef.goldenNetlistByPolarity[plcInputType]);
  }
  return cloneJson(qDef.goldenNetlist);
}

function addDirty(list: number[], rungIdx: number): number[] {
  return list.includes(rungIdx) ? list : [...list, rungIdx];
}

interface LadderStoreState {
  grid: LadderGridProgram;
  compiledProgram: LadderProgram;
  dirtyRungIndices: number[];
  gridErrors: GridCompileError[];
  /** 是否曾經通過 F4 非空轉換（解鎖關卡 3） */
  stage3Unlocked: boolean;
  /** 目前已編譯程式是否非空且無未轉換錯誤 */
  ladderStagePassed: boolean;
  /** Phase 5.3：是否透過載入示範程式產生目前階梯圖（清空重寫或匯入自訂 JSON 歸 false） */
  usedDemoLadder: boolean;
  cursor: GridCursor;
  toolMode: EditorToolMode;

  setCursor: (cursor: GridCursor) => void;
  setToolMode: (mode: EditorToolMode) => void;
  applyCommand: (
    command: ParsedCommandPlacement,
    at?: GridCursor,
  ) => { ok: true } | { ok: false; error: string };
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
  backspaceAtCursor: () => void;
  deleteAtCursor: (at?: GridCursor) => void;
  addRowToRung: (rungIdx: number) => void;
  addRung: (afterRungIdx?: number) => void;
  deleteRung: (rungIdx: number) => void;
  /** Phase 2.8：F4 轉換驗證通過後自動以最省空間排版重構回寫（納入 zundo 復原） */
  convertF4: () => { ok: boolean; isEmpty: boolean };
  markAllDirtyAfterHistory: () => void;
  loadGoldenProgram: () => void;
  loadGoldenStlProgram: () => void;
  clearProgram: () => void;
  importAstProgram: (program: LadderProgram) => void;
  importGridProgram: (grid: LadderGridProgram) => { ok: boolean; isEmpty: boolean };
  hydrateFromSnapshot: (snapshot: PersistedWorkspaceV1 | null) => void;
}

export const useLadderStore = create<LadderStoreState>()(
  temporal(
    immer((set, get) => ({
      // Phase 2.8：關卡 2 預設由乾淨空白階梯出發，寫完或載入示範程式並按 F4 轉換後解鎖關卡 3
      grid: createBlankGridProgram(DEFAULT_GRID_COLS),
      compiledProgram: { rungs: [] },
      dirtyRungIndices: [],
      gridErrors: [],
      stage3Unlocked: false,
      ladderStagePassed: false,
      usedDemoLadder: false,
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

      applyCommand: (command, at) => {
        const target = at ?? get().cursor;
        const result = applyLadderCommandToGrid(get().grid, target, command);
        if (!result.ok) {
          return { ok: false, error: result.error };
        }
        set((state) => {
          state.grid = result.grid;
          state.cursor = result.nextCursor;
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, result.modifiedRungIdx);
        });
        return { ok: true };
      },

      placeContact: (contact, at) =>
        set((state) => {
          const target = at ?? state.cursor;
          const updated = placeContactWithAutoWire(
            state.grid,
            target.rungIdx,
            target.row,
            target.col,
            contact,
          );
          state.grid = ensureTrailingBlankRung(updated, DEFAULT_GRID_COLS);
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
          state.grid = ensureTrailingBlankRung(res.grid, DEFAULT_GRID_COLS);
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
          const updated = placeOutputWithAutoWire(
            state.grid,
            target.rungIdx,
            target.row,
            output,
          );
          state.grid = ensureTrailingBlankRung(updated, DEFAULT_GRID_COLS);
          const nextRungIdx = Math.min(target.rungIdx + 1, state.grid.rungs.length - 1);
          state.cursor = {
            rungIdx: nextRungIdx,
            row: 0,
            col: 0,
          };
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, target.rungIdx);
        }),

      dragParallelBranch: (rungIdx, startRow, startCol, endRow, endCol) =>
        set((state) => {
          const updated = createParallelBranchByDrag(
            state.grid,
            rungIdx,
            startRow,
            startCol,
            endRow,
            endCol,
          );
          state.grid = ensureTrailingBlankRung(updated, DEFAULT_GRID_COLS);
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      setHWire: (rungIdx, row, col, enabled) =>
        set((state) => {
          const updated = setHWireAt(state.grid, rungIdx, row, col, enabled);
          state.grid = ensureTrailingBlankRung(updated, DEFAULT_GRID_COLS);
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      setVWire: (rungIdx, row, col, enabled) =>
        set((state) => {
          const updated = setVWireAt(state.grid, rungIdx, row, col, enabled);
          state.grid = ensureTrailingBlankRung(updated, DEFAULT_GRID_COLS);
          state.dirtyRungIndices = addDirty(state.dirtyRungIndices, rungIdx);
        }),

      ctrlArrowDraw: (dir) =>
        set((state) => {
          const res = ctrlArrowDrawWire(state.grid, state.cursor, dir);
          state.grid = ensureTrailingBlankRung(res.grid, DEFAULT_GRID_COLS);
          state.cursor = res.cursor;
          if (res.modified) {
            state.dirtyRungIndices = addDirty(state.dirtyRungIndices, res.cursor.rungIdx);
          }
        }),

      backspaceAtCursor: () =>
        set((state) => {
          const res = backspaceAtGridCursor(state.grid, state.cursor);
          state.grid = res.grid;
          state.cursor = res.cursor;
          if (res.modified) {
            state.dirtyRungIndices = addDirty(state.dirtyRungIndices, res.cursor.rungIdx);
          }
        }),

      deleteAtCursor: (at) =>
        set((state) => {
          if (at !== undefined) {
            state.grid = deleteAtGridCursor(state.grid, at.rungIdx, at.row, at.col);
            state.dirtyRungIndices = addDirty(state.dirtyRungIndices, at.rungIdx);
            return;
          }
          const res = deleteAtGridCursorWithFallback(state.grid, state.cursor);
          state.grid = res.grid;
          state.cursor = res.cursor;
          if (res.modified) {
            state.dirtyRungIndices = addDirty(state.dirtyRungIndices, res.cursor.rungIdx);
          }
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
          state.grid = ensureTrailingBlankRung(
            { rungs: nextRungs.map((r, i) => ({ ...r, rungIndex: i })) },
            DEFAULT_GRID_COLS,
          );
          state.cursor = { rungIdx: insertAt, row: 0, col: 0 };
        }),

      deleteRung: (rungIdx) =>
        set((state) => {
          if (state.grid.rungs.length <= 1) return;
          const filtered = state.grid.rungs
            .filter((_, i) => i !== rungIdx)
            .map((r, i) => ({ ...r, rungIndex: i }));
          const normalized = ensureTrailingBlankRung({ rungs: filtered }, DEFAULT_GRID_COLS);
          state.grid = normalized;
          const safeIdx = Math.min(rungIdx, normalized.rungs.length - 1);
          state.cursor = { rungIdx: safeIdx, row: 0, col: 0 };
          state.dirtyRungIndices = normalized.rungs
            .map((r, i) => (isRungGridEmpty(r) ? -1 : i))
            .filter((i) => i >= 0);
        }),

      convertF4: () => {
        const result = gridToAst(get().grid);
        if (result.ok && result.program !== null) {
          const isEmpty = result.program.rungs.length === 0;
          // 自動以最緊湊省空間排版重構回寫至編輯器柵格（同時納入 zundo 50 步復原歷程）
          const compacted = isEmpty
            ? createBlankGridProgram(DEFAULT_GRID_COLS)
            : ensureTrailingBlankRung(
                astToGrid(result.program, DEFAULT_GRID_COLS),
                DEFAULT_GRID_COLS,
              );

          set((state) => {
            state.grid = compacted;
            state.compiledProgram = result.program!;
            state.dirtyRungIndices = [];
            state.gridErrors = [];
            state.ladderStagePassed = !isEmpty;
            if (!isEmpty) {
              state.stage3Unlocked = true;
            }
            const safeRung = Math.min(state.cursor.rungIdx, compacted.rungs.length - 1);
            const r = compacted.rungs[safeRung];
            if (r) {
              state.cursor = {
                rungIdx: safeRung,
                row: Math.min(state.cursor.row, r.rows - 1),
                col: Math.min(state.cursor.col, r.cols - 1),
              };
            }
          });
          return { ok: true, isEmpty };
        }

        set((state) => {
          state.gridErrors = result.errors;
          state.ladderStagePassed = false;
          const firstErr = result.errors[0];
          if (firstErr !== undefined) {
            state.cursor = {
              rungIdx: Math.max(0, Math.min(firstErr.rungIndex, state.grid.rungs.length - 1)),
              row: firstErr.row,
              col: firstErr.col,
            };
          }
        });
        return { ok: false, isEmpty: false };
      },

      markAllDirtyAfterHistory: () =>
        set((state) => {
          state.grid = ensureTrailingBlankRung(state.grid, DEFAULT_GRID_COLS);
          state.dirtyRungIndices = state.grid.rungs
            .map((r, i) => (isRungGridEmpty(r) ? -1 : i))
            .filter((i) => i >= 0);
          state.gridErrors = [];
          const safeRung = Math.min(state.cursor.rungIdx, state.grid.rungs.length - 1);
          const rung = state.grid.rungs[safeRung];
          if (rung) {
            state.cursor = {
              rungIdx: safeRung,
              row: Math.min(state.cursor.row, rung.rows - 1),
              col: Math.min(state.cursor.col, rung.cols - 1),
            };
          }
        }),

      loadGoldenProgram: () =>
        set((state) => {
          const qDef = getQuestionUi(useWiringStore.getState().activeQuestionId);
          const loaded = ensureTrailingBlankRung(
            astToGrid(qDef.goldenLadder, DEFAULT_GRID_COLS),
            DEFAULT_GRID_COLS,
          );
          state.grid = loaded;
          state.compiledProgram = cloneJson(qDef.goldenLadder);
          // 載入示範程式後標記待按 F4 轉換以確認解鎖關卡 3（與關卡 1 示範接線一致）
          state.dirtyRungIndices = loaded.rungs
            .map((r, i) => (isRungGridEmpty(r) ? -1 : i))
            .filter((i) => i >= 0);
          state.gridErrors = [];
          state.usedDemoLadder = true;
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),

      loadGoldenStlProgram: () =>
        set((state) => {
          const qDef = getQuestionUi(useWiringStore.getState().activeQuestionId);
          const loaded = ensureTrailingBlankRung(
            astToGrid(qDef.goldenLadderStl, DEFAULT_GRID_COLS),
            DEFAULT_GRID_COLS,
          );
          state.grid = loaded;
          state.compiledProgram = cloneJson(qDef.goldenLadderStl);
          state.dirtyRungIndices = loaded.rungs
            .map((r, i) => (isRungGridEmpty(r) ? -1 : i))
            .filter((i) => i >= 0);
          state.gridErrors = [];
          state.usedDemoLadder = true;
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),

      clearProgram: () =>
        set((state) => {
          const blank = createBlankGridProgram(DEFAULT_GRID_COLS);
          state.grid = blank;
          state.compiledProgram = { rungs: [] };
          state.dirtyRungIndices = [];
          state.gridErrors = [];
          state.ladderStagePassed = false;
          state.usedDemoLadder = false;
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),

      importAstProgram: (program) =>
        set((state) => {
          const nextGrid = ensureTrailingBlankRung(
            astToGrid(program, DEFAULT_GRID_COLS),
            DEFAULT_GRID_COLS,
          );
          state.grid = nextGrid;
          state.compiledProgram = cloneJson(program);
          state.dirtyRungIndices = [];
          state.gridErrors = [];
          state.ladderStagePassed = program.rungs.length > 0;
          state.stage3Unlocked = program.rungs.length > 0;
          state.usedDemoLadder = false;
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),

      importGridProgram: (incomingGrid) => {
        const normalized = ensureTrailingBlankRung(
          cloneJson(incomingGrid),
          DEFAULT_GRID_COLS,
        );
        const result = gridToAst(normalized);
        if (result.ok && result.program !== null) {
          const isEmpty = result.program.rungs.length === 0;
          set((state) => {
            state.grid = normalized;
            state.compiledProgram = result.program!;
            state.dirtyRungIndices = [];
            state.gridErrors = [];
            state.ladderStagePassed = !isEmpty;
            state.stage3Unlocked = !isEmpty;
            state.usedDemoLadder = false;
            state.cursor = { rungIdx: 0, row: 0, col: 0 };
          });
          return { ok: true, isEmpty };
        }
        // 邊界防呆 #3：匯入含錯誤之 .json 時，徹底清除前版示範程式遺留之過關與解鎖狀態
        set((state) => {
          state.grid = normalized;
          state.compiledProgram = { rungs: [] };
          state.dirtyRungIndices = normalized.rungs
            .map((r, i) => (isRungGridEmpty(r) ? -1 : i))
            .filter((i) => i >= 0);
          state.gridErrors = result.errors;
          state.ladderStagePassed = false;
          state.stage3Unlocked = false;
          state.usedDemoLadder = false;
          const firstErr = result.errors[0];
          state.cursor =
            firstErr !== undefined
              ? {
                  rungIdx: Math.max(0, Math.min(firstErr.rungIndex, normalized.rungs.length - 1)),
                  row: firstErr.row,
                  col: firstErr.col,
                }
              : { rungIdx: 0, row: 0, col: 0 };
        });
        return { ok: false, isEmpty: false };
      },

      hydrateFromSnapshot: (snapshot) =>
        set((state) => {
          if (snapshot === null) {
            state.grid = createBlankGridProgram(DEFAULT_GRID_COLS);
            state.compiledProgram = { rungs: [] };
            state.dirtyRungIndices = [];
            state.gridErrors = [];
            state.stage3Unlocked = false;
            state.ladderStagePassed = false;
            state.usedDemoLadder = false;
            state.cursor = { rungIdx: 0, row: 0, col: 0 };
            return;
          }
          const restoredGrid = ensureTrailingBlankRung(
            cloneJson(snapshot.grid),
            DEFAULT_GRID_COLS,
          );
          state.grid = restoredGrid;
          state.compiledProgram = cloneJson(snapshot.compiledProgram);
          state.dirtyRungIndices = [];
          state.gridErrors = [];
          state.stage3Unlocked = Boolean(snapshot.stage3Unlocked);
          state.ladderStagePassed =
            Boolean(snapshot.ladderStagePassed) && snapshot.compiledProgram.rungs.length > 0;
          state.usedDemoLadder = Boolean(snapshot.usedDemoLadder);
          state.cursor = { rungIdx: 0, row: 0, col: 0 };
        }),
    })),
    {
      limit: 50,
      partialize: (state) => ({ grid: state.grid }),
    },
  ),
);

export type ExamStage = 0 | 1 | 2 | 3 | 4;

export type AddWireResult =
  | { ok: true }
  | { ok: false; reason: 'SELF' | 'ALREADY_CONNECTED' };

interface WiringStoreState {
  activeQuestionId: string;
  /** 語意化關卡鍵（guide / wiring / hmi / ladder / simulate），跨 4 關卡與 5 關卡題目統一運作 */
  stageKey: StageKey;
  /** 與 stageKey 同步之顯示關卡編號（保留舊測試相容性） */
  stage: ExamStage;
  /** 是否曾通過關卡 1 審核（解鎖第 1 題關卡 2 階梯圖 / 第 2 題關卡 2 HMI） */
  stage2Unlocked: boolean;
  /** 目前外部接線即時審核狀態 */
  wiringStagePassed: boolean;
  /** Phase 4.3：是否透過載入示範或「套用示範並前進」套用標準接線（僅於清空重接重置） */
  usedDemoWiring: boolean;
  /** Phase 8.2：第 6 題使用者自選 PLC 輸入型式（PNP 源型 S/S→0V ｜ NPN 漏型 S/S→+24V，預設 PNP） */
  q6PlcInputType: 'PNP' | 'NPN';
  wiringAuditResult: WiringStageValidationResult | null;
  /** 目前選取之畫線顏色（直流藍線 / 交流黃線） */
  activeWireColor: WireColor;
  placedComponents: PlacedComponentState[];
  netlist: Netlist;
  lastGradePassed: boolean;
  lastGradeSummary: PersistedGradeSummary | null;

  setActiveQuestion: (questionId: string) => void;
  hydrateFromSnapshot: (
    questionId: string,
    snapshot: PersistedWorkspaceV1 | null,
  ) => void;
  recordGradeResult: (passed: boolean, summary: PersistedGradeSummary) => void;
  setStage: (stage: StageKey | ExamStage) => void;
  setActiveWireColor: (color: WireColor) => void;
  /** Phase 8.2：切換第 6 題 PNP/NPN 輸入型式（可選保留現有導線僅改感測器極性，或同步載入對應黃金接線） */
  setQ6PlcInputType: (
    mode: 'PNP' | 'NPN',
    options?: { loadGolden?: boolean },
  ) => void;
  /** Phase 8.2：切換常駐硬體上之過載接點（SMC_OL / INV_OL）1b NC ↔ 1a NO（供練習測試錯接） */
  toggleUnitContactType: (componentId: string) => void;
  placeComponent: (
    id: WiringComponentId,
    pos?: { x: number; y: number },
    contactType?: 'NO' | 'NC',
  ) => void;
  moveComponent: (id: WiringComponentId, pos: { x: number; y: number }) => void;
  removeComponent: (id: WiringComponentId) => void;
  toggleComponentContactType: (id: WiringComponentId) => void;
  addWire: (
    from: string,
    to: string,
    wireColor?: WireColor,
    pinCoords?: ReadonlyMap<string, Point2D>,
  ) => AddWireResult;
  reconnectWire: (edgeId: string, newFrom: string, newTo: string) => void;
  updateWireColor: (edgeId: string, wireColor: WireColor) => void;
  removeWire: (edgeId: string) => void;
  runWiringAudit: () => WiringStageValidationResult;
  loadGoldenWiring: () => void;
  skipWiringAndEnterStage2: () => void;
  clearWires: () => void;
  importNetlist: (netlist: Netlist) => void;
}

function getPowerSpecOverride(
  questionId: string,
  q6PlcInputType: 'PNP' | 'NPN',
): { plcInputType: 'PNP' | 'NPN' } | undefined {
  return questionId === 'q6' ? { plcInputType: q6PlcInputType } : undefined;
}

function syncAuditAfterMutation(state: WiringStoreState): void {
  if (state.wiringStagePassed || state.wiringAuditResult !== null) {
    const res = validateWiringStage(
      cloneJson(state.netlist),
      state.activeQuestionId,
      getPowerSpecOverride(state.activeQuestionId, state.q6PlcInputType),
    );
    state.wiringAuditResult = res;
    state.wiringStagePassed = res.passed;
  }
}

export const useWiringStore = create<WiringStoreState>()(
  immer((set, get) => ({
    activeQuestionId: 'q1',
    stageKey: 'wiring',
    stage: 1,
    stage2Unlocked: false,
    wiringStagePassed: false,
    usedDemoWiring: false,
    q6PlcInputType: 'PNP',
    wiringAuditResult: null,
    activeWireColor: 'DC_BLUE',
    placedComponents: [],
    netlist: { nodes: [], edges: [] },
    lastGradePassed: false,
    lastGradeSummary: null,

    setActiveQuestion: (questionId) =>
      set((state) => {
        const qDef = getQuestionUi(questionId);
        state.activeQuestionId = qDef.questionId;
        state.stageKey = 'wiring';
        state.stage = 1;
        state.stage2Unlocked = false;
        state.wiringStagePassed = false;
        state.usedDemoWiring = false;
        state.q6PlcInputType = 'PNP';
        state.wiringAuditResult = null;
        state.placedComponents = [];
        state.netlist = createEmptyExamNetlist(qDef.questionId);
        state.lastGradePassed = false;
        state.lastGradeSummary = null;
      }),

    hydrateFromSnapshot: (questionId, snapshot) =>
      set((state) => {
        const qDef = getQuestionUi(questionId);
        state.activeQuestionId = qDef.questionId;
        if (snapshot === null) {
          state.stageKey = 'wiring';
          state.stage = 1;
          state.stage2Unlocked = false;
          state.wiringStagePassed = false;
          state.usedDemoWiring = false;
          state.q6PlcInputType = 'PNP';
          state.wiringAuditResult = null;
          state.placedComponents = [];
          state.netlist = createEmptyExamNetlist(qDef.questionId);
          state.lastGradePassed = false;
          state.lastGradeSummary = null;
          return;
        }
        const restoredNetlist = cloneJson(snapshot.netlist);
        const restoredInputType: 'PNP' | 'NPN' =
          snapshot.q6PlcInputType === 'NPN' ? 'NPN' : 'PNP';
        state.placedComponents = cloneJson(snapshot.placedComponents);
        state.netlist = restoredNetlist;
        state.stage2Unlocked = Boolean(snapshot.stage2Unlocked);
        state.usedDemoWiring = Boolean(snapshot.usedDemoWiring);
        state.q6PlcInputType = restoredInputType;
        state.lastGradePassed = Boolean(snapshot.lastGradePassed);
        state.lastGradeSummary = snapshot.lastGradeSummary
          ? { ...snapshot.lastGradeSummary }
          : null;

        if (snapshot.wiringStagePassed) {
          const audit = validateWiringStage(
            cloneJson(restoredNetlist),
            qDef.questionId,
            getPowerSpecOverride(qDef.questionId, restoredInputType),
          );
          state.wiringAuditResult = audit;
          state.wiringStagePassed = audit.passed;
          if (audit.passed) {
            state.stage2Unlocked = true;
          }
        } else {
          state.wiringAuditResult = null;
          state.wiringStagePassed = false;
        }

        const rawKey: StageKey =
          snapshot.stageKey ?? numToStageKey(snapshot.stage, qDef.hasHmi);
        const hmiUnlocked = !qDef.hasHmi || Boolean(snapshot.stageLadderUnlocked);
        let safeKey: StageKey = rawKey;
        if (safeKey === 'hmi' && (!qDef.hasHmi || !state.stage2Unlocked)) {
          safeKey = 'wiring';
        } else if (
          safeKey === 'ladder' &&
          (!state.stage2Unlocked || (qDef.hasHmi && !hmiUnlocked))
        ) {
          safeKey = state.stage2Unlocked && qDef.hasHmi ? 'hmi' : 'wiring';
        } else if (safeKey === 'simulate' && !snapshot.stage3Unlocked) {
          safeKey =
            state.stage2Unlocked && hmiUnlocked
              ? 'ladder'
              : state.stage2Unlocked && qDef.hasHmi
                ? 'hmi'
                : 'wiring';
        }
        state.stageKey = safeKey;
        state.stage = stageKeyToNum(safeKey, qDef.hasHmi);
      }),

    recordGradeResult: (passed, summary) =>
      set((state) => {
        state.lastGradePassed = passed;
        state.lastGradeSummary = { ...summary };
      }),

    setStage: (target) =>
      set((state) => {
        const qDef = getQuestionUi(state.activeQuestionId);
        const nextKey: StageKey =
          typeof target === 'number' ? numToStageKey(target, qDef.hasHmi) : target;
        if (nextKey === 'guide') {
          state.stageKey = 'guide';
          state.stage = 0;
          return;
        }
        if (nextKey === 'hmi' && (!qDef.hasHmi || (!state.stage2Unlocked && !state.wiringStagePassed))) {
          return;
        }
        if (nextKey === 'ladder' && !state.stage2Unlocked && !state.wiringStagePassed) {
          return;
        }
        state.stageKey = nextKey;
        state.stage = stageKeyToNum(nextKey, qDef.hasHmi);
      }),

    setActiveWireColor: (color) =>
      set((state) => {
        state.activeWireColor = color;
      }),

    setQ6PlcInputType: (mode, options) =>
      set((state) => {
        state.q6PlcInputType = mode;
        if (state.activeQuestionId !== 'q6') return;
        const qDef = getQuestionUi('q6');
        if (options?.loadGolden === true) {
          const golden = createGoldenDemoNetlist('q6', mode);
          state.placedComponents = qDef.wiringCatalog.createDefaultPlacedComponents();
          state.netlist = golden;
          state.usedDemoWiring = true;
          if (state.wiringAuditResult !== null || state.wiringStagePassed) {
            const audit = validateWiringStage(cloneJson(golden), 'q6', {
              plcInputType: mode,
            });
            state.wiringAuditResult = audit;
            state.wiringStagePassed = audit.passed;
            if (audit.passed) state.stage2Unlocked = true;
          } else {
            state.wiringAuditResult = null;
            state.wiringStagePassed = false;
          }
          return;
        }

        // 僅切換極性並保留現有導線：同步更新畫布所有 3 線近接開關之 sensorPolarity
        for (const node of state.netlist.nodes) {
          if (
            node.type === 'PROX_VPOS' ||
            node.type === 'PROX_VNEG' ||
            node.type === 'PROX_OUT'
          ) {
            node.sensorPolarity = mode;
          }
        }
        if (state.netlist.edges.length > 0 || state.wiringAuditResult !== null) {
          const audit = validateWiringStage(cloneJson(state.netlist), 'q6', {
            plcInputType: mode,
          });
          state.wiringAuditResult = audit;
          state.wiringStagePassed = audit.passed;
          if (audit.passed) state.stage2Unlocked = true;
        }
      }),

    toggleUnitContactType: (componentId) =>
      set((state) => {
        let current: 'NO' | 'NC' | null = null;
        for (const node of state.netlist.nodes) {
          if (node.componentId === componentId && node.type === 'CONTACT_PIN') {
            current = node.contactType ?? 'NC';
            break;
          }
        }
        if (current === null) return;
        const nextType: 'NO' | 'NC' = current === 'NC' ? 'NO' : 'NC';
        for (const node of state.netlist.nodes) {
          if (node.componentId === componentId && node.type === 'CONTACT_PIN') {
            node.contactType = nextType;
          }
        }
        syncAuditAfterMutation(state);
      }),

    placeComponent: (id, pos, contactTypeOverride) =>
      set((state) => {
        const catalog = getQuestionUi(state.activeQuestionId).wiringCatalog;
        const spec = catalog.byId[id];
        if (!spec) return;
        const supportsAb =
          spec.kind === 'PB' ||
          spec.kind === 'TH' ||
          spec.kind === 'EMS' ||
          spec.kind === 'LIMIT_SW';
        const existing = state.placedComponents.find((c) => c.id === id);
        if (existing) {
          // 若已置於畫布且使用者從託盤改點另一種 a/b 接點符號，原地更新型態保留導線
          if (
            contactTypeOverride !== undefined &&
            supportsAb &&
            existing.contactType !== contactTypeOverride
          ) {
            existing.contactType = contactTypeOverride;
            for (const node of state.netlist.nodes) {
              if (
                node.componentId === spec.physicalComponentId &&
                node.type === 'CONTACT_PIN'
              ) {
                node.contactType = contactTypeOverride;
              }
            }
            syncAuditAfterMutation(state);
          }
          return;
        }
        const nextPos = pos ?? { ...spec.defaultPos };
        const resolvedContactType = supportsAb
          ? (contactTypeOverride ?? spec.goldenContactType ?? 'NO')
          : undefined;
        state.placedComponents.push({
          id,
          position: nextPos,
          ...(resolvedContactType !== undefined ? { contactType: resolvedContactType } : {}),
        });
        const existingIds = new Set(state.netlist.nodes.map((n) => n.id));
        for (const node of catalog.createNodesForComponent(
          id,
          resolvedContactType,
          state.q6PlcInputType,
        )) {
          if (!existingIds.has(node.id)) {
            state.netlist.nodes.push(node);
          }
        }
        syncAuditAfterMutation(state);
      }),

    moveComponent: (id, pos) =>
      set((state) => {
        const comp = state.placedComponents.find((c) => c.id === id);
        if (comp) {
          comp.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
        }
      }),

    removeComponent: (id) =>
      set((state) => {
        const spec = getQuestionUi(state.activeQuestionId).wiringCatalog.byId[id];
        if (!spec) return;
        const pinSet = new Set(spec.pinIds);
        state.placedComponents = state.placedComponents.filter((c) => c.id !== id);
        state.netlist.edges = state.netlist.edges.filter(
          (e) => !pinSet.has(e.from) && !pinSet.has(e.to),
        );
        state.netlist.nodes = state.netlist.nodes.filter((n) => !pinSet.has(n.id));
        syncAuditAfterMutation(state);
      }),

    toggleComponentContactType: (id) =>
      set((state) => {
        const comp = state.placedComponents.find((c) => c.id === id);
        const spec = getQuestionUi(state.activeQuestionId).wiringCatalog.byId[id];
        if (
          !comp ||
          !spec ||
          (spec.kind !== 'PB' &&
            spec.kind !== 'TH' &&
            spec.kind !== 'EMS' &&
            spec.kind !== 'LIMIT_SW')
        ) {
          return;
        }
        const nextType: 'NO' | 'NC' = comp.contactType === 'NC' ? 'NO' : 'NC';
        comp.contactType = nextType;
        for (const node of state.netlist.nodes) {
          if (
            node.componentId === spec.physicalComponentId &&
            node.type === 'CONTACT_PIN'
          ) {
            node.contactType = nextType;
          }
        }
        syncAuditAfterMutation(state);
      }),

    addWire: (from, to, wireColor, pinCoords) => {
      if (from === to) return { ok: false, reason: 'SELF' };
      const currentEdges = get().netlist.edges;
      if (arePinsInSameNet(currentEdges, from, to)) {
        return { ok: false, reason: 'ALREADY_CONNECTED' };
      }
      const resolvedColor: WireColor = wireColor ?? get().activeWireColor;
      const now = Date.now();
      set((state) => {
        const edge: WiringEdge = {
          id: `w_${from}_${to}_${now}_${state.netlist.edges.length}`,
          from,
          to,
          wireColor: resolvedColor,
        };
        state.netlist.edges.push(edge);
        if (pinCoords !== undefined && pinCoords.size > 0) {
          state.netlist.edges = rebalanceSameColorNetMst(
            state.netlist.edges,
            pinCoords,
            from,
            resolvedColor,
            (u, v, col, idx) => ({
              id: `w_mst_${u}_${v}_${now}_${idx}`,
              from: u,
              to: v,
              wireColor: col,
            }),
          );
        }
        syncAuditAfterMutation(state);
      });
      return { ok: true };
    },

    reconnectWire: (edgeId, newFrom, newTo) =>
      set((state) => {
        if (newFrom === newTo) return;
        const target = state.netlist.edges.find((e) => e.id === edgeId);
        if (!target) return;
        const dup = state.netlist.edges.some(
          (e) =>
            e.id !== edgeId &&
            ((e.from === newFrom && e.to === newTo) ||
              (e.from === newTo && e.to === newFrom)),
        );
        if (dup) return;
        target.from = newFrom;
        target.to = newTo;
        syncAuditAfterMutation(state);
      }),

    updateWireColor: (edgeId, wireColor) =>
      set((state) => {
        const target = state.netlist.edges.find((e) => e.id === edgeId);
        if (!target || target.wireColor === wireColor) return;
        target.wireColor = wireColor;
        syncAuditAfterMutation(state);
      }),

    removeWire: (edgeId) =>
      set((state) => {
        state.netlist.edges = state.netlist.edges.filter((e) => e.id !== edgeId);
        syncAuditAfterMutation(state);
      }),

    runWiringAudit: () => {
      const qId = get().activeQuestionId;
      const inputType = get().q6PlcInputType;
      const result = validateWiringStage(
        cloneJson(get().netlist),
        qId,
        getPowerSpecOverride(qId, inputType),
      );
      set((state) => {
        state.wiringAuditResult = result;
        state.wiringStagePassed = result.passed;
        if (result.passed) {
          state.stage2Unlocked = true;
        }
      });
      return result;
    },

    loadGoldenWiring: () =>
      set((state) => {
        const qDef = getQuestionUi(state.activeQuestionId);
        state.placedComponents = qDef.wiringCatalog.createDefaultPlacedComponents();
        state.netlist = createGoldenDemoNetlist(
          state.activeQuestionId,
          state.q6PlcInputType,
        );
        state.usedDemoWiring = true;
        state.wiringAuditResult = null;
        state.wiringStagePassed = false;
      }),

    skipWiringAndEnterStage2: () =>
      set((state) => {
        const qDef = getQuestionUi(state.activeQuestionId);
        const golden = createGoldenDemoNetlist(
          state.activeQuestionId,
          state.q6PlcInputType,
        );
        const audit = validateWiringStage(
          cloneJson(golden),
          state.activeQuestionId,
          getPowerSpecOverride(state.activeQuestionId, state.q6PlcInputType),
        );
        state.placedComponents = qDef.wiringCatalog.createDefaultPlacedComponents();
        state.netlist = golden;
        state.usedDemoWiring = true;
        state.wiringAuditResult = audit;
        state.wiringStagePassed = audit.passed;
        if (audit.passed) {
          state.stage2Unlocked = true;
          const nextKey: StageKey = qDef.hasHmi ? 'hmi' : 'ladder';
          state.stageKey = nextKey;
          state.stage = stageKeyToNum(nextKey, qDef.hasHmi);
        }
      }),

    clearWires: () =>
      set((state) => {
        state.placedComponents = [];
        state.netlist = createEmptyExamNetlist(state.activeQuestionId);
        state.usedDemoWiring = false;
        state.wiringAuditResult = null;
        state.wiringStagePassed = false;
        state.lastGradePassed = false;
        state.lastGradeSummary = null;
        state.stageKey = 'wiring';
        state.stage = 1;
      }),

    importNetlist: (netlist) =>
      set((state) => {
        const qDef = getQuestionUi(state.activeQuestionId);
        state.netlist = cloneJson(netlist);
        state.placedComponents = qDef.wiringCatalog.createDefaultPlacedComponents();
        state.wiringAuditResult = null;
        state.wiringStagePassed = false;
      }),
  })),
);
