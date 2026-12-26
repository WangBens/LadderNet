import type { LadderProgram, OutputNode } from './types.js';

/** GX Works2 預設 11 欄（col 0..9 接點／橫線，col 10 輸出線圈與應用指令） */
export const DEFAULT_GRID_COLS = 11;

export type ContactCellNode =
  | { type: 'CONTACT_NO'; operand: string }
  | { type: 'CONTACT_NC'; operand: string }
  | { type: 'CONTACT_PULSE_UP'; operand: string }
  | { type: 'CONTACT_PULSE_DOWN'; operand: string }
  | { type: 'INV' };

export type GridCellSymbol =
  | { kind: 'CONTACT'; node: ContactCellNode }
  | { kind: 'OUTPUT'; node: OutputNode }
  | { kind: 'STL'; operand: string }
  | { kind: 'RET' };

export interface RungGrid {
  rungIndex: number;
  comment?: string;
  cols: number;
  rows: number;
  /** [rows][cols]：儲存格元件（接點置於 0..cols-2；輸出置於 cols-1） */
  cells: Array<Array<GridCellSymbol | null>>;
  /** [rows][cols]：水平導線 (r, c) <-> (r, c+1)，與 CONTACT 嚴格互斥且輸出欄恆為 false */
  hWires: boolean[][];
  /** [rows][cols]：儲存格 (r, c) 左側邊界向下縱線 (r, c) <-> (r+1, c)（c >= 1, r < rows-1） */
  vWires: boolean[][];
}

export interface LadderGridProgram {
  rungs: RungGrid[];
}

export type GridCompileErrorCode =
  | 'INVALID_CELL_PLACEMENT'
  | 'INVALID_ADDRESS'
  | 'INVALID_PARAM'
  | 'MISSING_OUTPUT'
  | 'DISCONNECTED_OUTPUT'
  | 'DANGLING_CONTACT'
  | 'DANGLING_WIRE'
  | 'SHORTED_CONTACT'
  | 'BACKFEED_LOOP'
  | 'UNSUPPORTED_BRIDGE_TOPOLOGY'
  | 'INVALID_INV_PLACEMENT'
  | 'INVALID_STL_PLACEMENT'
  | 'MISSING_RET';

export interface GridCompileError {
  rungIndex: number;
  row: number;
  col: number;
  code: GridCompileErrorCode;
  message: string;
}

export interface GridCompileResult {
  ok: boolean;
  program: LadderProgram | null;
  errors: GridCompileError[];
}

export interface RungPowerFlow {
  energizedJunctions: boolean[][];
  energizedHWires: boolean[][];
  energizedVWires: boolean[][];
  energizedCells: boolean[][];
}

export interface GridPowerFlow {
  rungs: RungPowerFlow[];
}
