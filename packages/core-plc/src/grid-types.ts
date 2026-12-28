import type { LadderProgram, OutputNode } from './types.js';

/** GX Works2 預設 12 欄（col 0..10 接點／橫線，col 11 輸出錨點；多詞元指令向右對齊跨佔 2~3 欄） */
export const DEFAULT_GRID_COLS = 12;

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

export interface GridSymbolSpanMeta {
  /** 以空白分隔之詞元清單，每詞元於 GX Works2 畫布各佔 1 欄 */
  tokens: string[];
  /** 總佔用欄數（1、2 或 3） */
  span: number;
  /** 左對齊（STL/RET/接點）或靠右對齊輸出欄（OUTPUT） */
  align: 'LEFT' | 'RIGHT';
  /** 是否為 GX Works2 漸層方塊指令（SET/RST/OUT T/OUT C/PLS/PLF/ALTP/ZRST/STL/RET） */
  isInstructionBox: boolean;
}

export interface GridSearchMatch {
  rungIdx: number;
  row: number;
  col: number;
  kind: 'SYMBOL' | 'COMMENT';
  label: string;
}

export interface GridSpanOwner {
  anchorCol: number;
  startCol: number;
  endCol: number;
  span: number;
  symbol: GridCellSymbol;
}

/**
 * 取得輸出指令於 2D 柵格所佔用之欄數（1 = 一般線圈，2 = SET/RST/PLS/PLF/ALTP，3 = TMR/CNT/ZRST）。
 */
export function getOutputSpan(node: OutputNode): number {
  switch (node.type) {
    case 'COIL_OUT':
      return 1;
    case 'COIL_SET':
    case 'COIL_RST':
    case 'COIL_PLS':
    case 'COIL_PLF':
    case 'COIL_ALTP':
      return 2;
    case 'COIL_TMR':
    case 'COIL_CNT':
    case 'COIL_ZRST':
      return 3;
    case 'COIL_CMP':
      return 4;
  }
}

/**
 * 將柵格元件拆解為 GX Works2 多格分詞渲染中繼資料（每詞元各佔 1 格）。
 */
export function getGridSymbolTokens(sym: GridCellSymbol): GridSymbolSpanMeta {
  if (sym.kind === 'STL') {
    return {
      tokens: ['STL', sym.operand],
      span: 2,
      align: 'LEFT',
      isInstructionBox: true,
    };
  }
  if (sym.kind === 'RET') {
    return {
      tokens: ['RET'],
      span: 1,
      align: 'LEFT',
      isInstructionBox: true,
    };
  }
  if (sym.kind === 'CONTACT') {
    return {
      tokens: [sym.node.type === 'INV' ? 'INV' : sym.node.operand],
      span: 1,
      align: 'LEFT',
      isInstructionBox: false,
    };
  }

  const out = sym.node;
  switch (out.type) {
    case 'COIL_OUT':
      return {
        tokens: [out.operand],
        span: 1,
        align: 'RIGHT',
        isInstructionBox: false,
      };
    case 'COIL_SET':
      return {
        tokens: ['SET', out.operand],
        span: 2,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_RST':
      return {
        tokens: ['RST', out.operand],
        span: 2,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_PLS':
      return {
        tokens: ['PLS', out.operand],
        span: 2,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_PLF':
      return {
        tokens: ['PLF', out.operand],
        span: 2,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_ALTP':
      return {
        tokens: ['ALTP', out.operand],
        span: 2,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_TMR':
      return {
        tokens: ['OUT', out.operand, `K${out.preset}`],
        span: 3,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_CNT':
      return {
        tokens: ['OUT', out.operand, `K${out.preset}`],
        span: 3,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_ZRST':
      return {
        tokens: ['ZRST', out.start, out.end],
        span: 3,
        align: 'RIGHT',
        isInstructionBox: true,
      };
    case 'COIL_CMP':
      return {
        tokens: ['CMP', out.s1, out.s2, out.dest],
        span: 4,
        align: 'RIGHT',
        isInstructionBox: true,
      };
  }
}

/**
 * 查詢儲存格 (row, col) 是否歸屬於多欄指令（[STL][Sx] 佔 col 0..1，或右側多欄輸出佔 [cols-span .. cols-1]）。
 */
export function getCellSpanOwner(
  rung: RungGrid,
  row: number,
  col: number,
): GridSpanOwner | null {
  if (row < 0 || row >= rung.rows || col < 0 || col >= rung.cols) {
    return null;
  }

  // 左側雙欄 [STL][Sx]（col 0..1）
  const headSym = rung.cells[0]?.[0] ?? null;
  if (row === 0 && headSym?.kind === 'STL' && (col === 0 || col === 1)) {
    return {
      anchorCol: 0,
      startCol: 0,
      endCol: Math.min(1, rung.cols - 1),
      span: 2,
      symbol: headSym,
    };
  }

  // 右側多欄輸出指令（錨點於 outCol = cols - 1，向左跨佔 span 欄）
  const outCol = rung.cols - 1;
  const outSym = rung.cells[row]?.[outCol] ?? null;
  if (outSym?.kind === 'OUTPUT') {
    const span = getOutputSpan(outSym.node);
    const startCol = Math.max(0, outCol - span + 1);
    if (col >= startCol && col <= outCol) {
      return {
        anchorCol: outCol,
        startCol,
        endCol: outCol,
        span,
        symbol: outSym,
      };
    }
  }

  return null;
}

/**
 * 判斷儲存格 (row, col) 是否為多欄指令的「非錨點延伸格」（禁止放置接點或手動覆寫水平導線）：
 * - [STL][Sx] 的 col 1；
 * - 2~3 欄輸出指令的 [cols - span .. cols - 2]。
 */
export function isReservedByMultiCellSpan(
  rung: RungGrid,
  row: number,
  col: number,
): GridSpanOwner | null {
  const owner = getCellSpanOwner(rung, row, col);
  if (owner === null || owner.span <= 1) return null;
  if (col === owner.anchorCol) return null;
  return owner;
}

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
