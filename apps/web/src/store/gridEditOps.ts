import {
  createEmptyRungGrid,
  DEFAULT_GRID_COLS,
  type ContactCellNode,
  type LadderGridProgram,
  type OutputNode,
  type RungGrid,
} from '@laddernet/core-plc';

export interface GridCursor {
  rungIdx: number;
  row: number;
  col: number;
}

export type EditorToolMode = 'SELECT' | 'WIRE' | 'ERASE';

export type ArrowDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

function cloneRung(rung: RungGrid): RungGrid {
  return {
    ...rung,
    cells: rung.cells.map((row) =>
      row.map((cell) => (cell === null ? null : { ...cell, node: { ...cell.node } } as typeof cell)),
    ),
    hWires: rung.hWires.map((row) => [...row]),
    vWires: rung.vWires.map((row) => [...row]),
  };
}

export function cloneGridProgram(grid: LadderGridProgram): LadderGridProgram {
  return {
    rungs: grid.rungs.map(cloneRung),
  };
}

/**
 * 確保指定 Rung 至少擁有 minRows 列，自動補齊空儲存格與空導線陣列。
 */
export function ensureMinRows(rung: RungGrid, minRows: number): RungGrid {
  if (rung.rows >= minRows) return rung;
  const next = cloneRung(rung);
  while (next.rows < minRows) {
    next.cells.push(Array.from({ length: next.cols }, () => null));
    next.hWires.push(Array.from({ length: next.cols }, () => false));
    next.vWires.push(Array.from({ length: next.cols }, () => false));
    next.rows += 1;
  }
  return next;
}

/**
 * 在 index 位置插入一列（向下推移下方列，並維持跨過插入列之既有縱線連續）。
 */
export function insertRowInRung(rung: RungGrid, insertAt: number): RungGrid {
  const safeAt = Math.max(0, Math.min(insertAt, rung.rows));
  const next = cloneRung(rung);
  next.cells.splice(
    safeAt,
    0,
    Array.from({ length: next.cols }, () => null),
  );
  next.hWires.splice(
    safeAt,
    0,
    Array.from({ length: next.cols }, () => false),
  );

  // 若上方列 safeAt-1 在某欄已有縱線向下延伸，於新插入列同步延續該縱線
  const inheritedV =
    safeAt > 0
      ? next.vWires[safeAt - 1]!.map((v) => v)
      : Array.from({ length: next.cols }, () => false);
  next.vWires.splice(safeAt, 0, inheritedV);
  next.rows += 1;
  return next;
}

function updateRungAt(
  grid: LadderGridProgram,
  rungIdx: number,
  updater: (rung: RungGrid) => RungGrid,
): LadderGridProgram {
  return {
    rungs: grid.rungs.map((r, idx) => (idx === rungIdx ? updater(r) : r)),
  };
}

function fillHWireSpan(rung: RungGrid, row: number, fromCol: number, toColExclusive: number): void {
  const outCol = rung.cols - 1;
  const start = Math.max(0, fromCol);
  const end = Math.min(outCol, toColExclusive);
  for (let c = start; c < end; c += 1) {
    if (rung.cells[row]![c] === null) {
      rung.hWires[row]![c] = true;
    }
  }
}

/**
 * 放置接點並嚴格保證與 hWires 互斥（hWires[row][col] = false），同時自動補齊與鄰近既有元素間之橫線。
 */
export function placeContactWithAutoWire(
  grid: LadderGridProgram,
  rungIdx: number,
  row: number,
  col: number,
  contact: ContactCellNode,
): LadderGridProgram {
  return updateRungAt(grid, rungIdx, (orig) => {
    const outCol = orig.cols - 1;
    const safeCol = Math.max(0, Math.min(col, outCol - 1));
    const next = ensureMinRows(orig, row + 1);

    next.cells[row]![safeCol] = { kind: 'CONTACT', node: { ...contact } };
    // 防呆 #2：接點與水平導線嚴格互斥
    next.hWires[row]![safeCol] = false;

    // 若同列左側已有接點／橫線／左母線起點，自動補齊中間斷隙
    let leftAnchor = -1;
    for (let c = safeCol - 1; c >= 0; c -= 1) {
      if (next.cells[row]![c] !== null || next.hWires[row]![c] === true) {
        leftAnchor = c + 1;
        break;
      }
      if (c > 0 && ((row > 0 && next.vWires[row - 1]![c]) || next.vWires[row]![c])) {
        leftAnchor = c;
        break;
      }
    }
    if (leftAnchor >= 0 && leftAnchor < safeCol) {
      fillHWireSpan(next, row, leftAnchor, safeCol);
    }

    // 若同列右側已有輸出線圈或接點／橫線，自動向右連通
    let rightAnchor = -1;
    for (let c = safeCol + 1; c < next.cols; c += 1) {
      if (next.cells[row]![c] !== null || (c < outCol && next.hWires[row]![c] === true)) {
        rightAnchor = c;
        break;
      }
    }
    if (rightAnchor > safeCol + 1) {
      fillHWireSpan(next, row, safeCol + 1, rightAnchor);
    }

    return next;
  });
}

/**
 * 於最右側輸出欄放置輸出線圈／應用指令（輸出欄永不寫入 hWires），並自動向左補齊橫線至該列最右端元件。
 */
export function placeOutputWithAutoWire(
  grid: LadderGridProgram,
  rungIdx: number,
  row: number,
  output: OutputNode,
): LadderGridProgram {
  return updateRungAt(grid, rungIdx, (orig) => {
    const next = ensureMinRows(orig, row + 1);
    const outCol = next.cols - 1;
    next.cells[row]![outCol] = { kind: 'OUTPUT', node: { ...output } };
    // 防呆 #2：輸出欄永不寫入 hWires
    next.hWires[row]![outCol] = false;

    // 尋找該列最右側既有接點、橫線或縱線交點並補齊至 outCol
    let connectFrom = -1;
    for (let c = outCol - 1; c >= 0; c -= 1) {
      if (next.cells[row]![c] !== null || next.hWires[row]![c] === true) {
        connectFrom = c + 1;
        break;
      }
      if (
        c > 0 &&
        ((row > 0 && next.vWires[row - 1]![c]) || (row < next.rows - 1 && next.vWires[row]![c]))
      ) {
        connectFrom = c;
        break;
      }
    }
    // 若該列在 outCol 左側本身已有來自上方之縱線（多線圈右對齊扇出），則不強塞橫線
    const hasRightFanoutV =
      (row > 0 && next.vWires[row - 1]![outCol]) ||
      (row < next.rows - 1 && next.vWires[row]![outCol]);

    if (!hasRightFanoutV && connectFrom >= 0 && connectFrom < outCol) {
      fillHWireSpan(next, row, connectFrom, outCol);
    }

    return next;
  });
}

/**
 * Shift+F5 / Shift+F6：於游標正下方建立並聯接點分支，自動補列與兩側縱線。
 */
export function insertParallelContactBelow(
  grid: LadderGridProgram,
  rungIdx: number,
  row: number,
  col: number,
  contact: ContactCellNode,
): { grid: LadderGridProgram; nextRow: number } {
  const orig = grid.rungs[rungIdx];
  if (orig === undefined) return { grid, nextRow: row };
  const outCol = orig.cols - 1;
  const safeCol = Math.max(0, Math.min(col, outCol - 1));
  const targetRow = row + 1;

  const updated = updateRungAt(grid, rungIdx, (r) => {
    const needInsert =
      targetRow < r.rows &&
      (r.cells[targetRow]![safeCol] !== null || r.hWires[targetRow]![safeCol] === true);
    const next = needInsert
      ? insertRowInRung(r, targetRow)
      : ensureMinRows(r, targetRow + 1);

    next.cells[targetRow]![safeCol] = { kind: 'CONTACT', node: { ...contact } };
    next.hWires[targetRow]![safeCol] = false;

    if (safeCol > 0) {
      next.vWires[row]![safeCol] = true;
    }
    if (safeCol + 1 < next.cols) {
      next.vWires[row]![safeCol + 1] = true;
    }
    return next;
  });

  return { grid: updated, nextRow: targetRow };
}

/**
 * 滑鼠於既有接點／導線上往右下拖曳：自動建立縱線與水平並聯分支。
 */
export function createParallelBranchByDrag(
  grid: LadderGridProgram,
  rungIdx: number,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
): LadderGridProgram {
  return updateRungAt(grid, rungIdx, (orig) => {
    const outCol = orig.cols - 1;
    const r1 = Math.max(0, Math.min(startRow, endRow));
    const r2 = Math.max(0, Math.max(startRow, endRow));
    const c1 = Math.max(0, Math.min(startCol, endCol));
    const c2 = Math.max(0, Math.min(Math.max(startCol, endCol), outCol));

    const next = ensureMinRows(orig, r2 + 1);

    if (r1 === r2) {
      fillHWireSpan(next, r1, c1, Math.min(c2 + 1, outCol));
      return next;
    }

    // 左側縱線：c1 > 0 時將 (r1..r2, c1) 往下相連（c1 === 0 為左母線）
    if (c1 > 0) {
      for (let r = r1; r < r2; r += 1) {
        next.vWires[r]![c1] = true;
      }
    }

    // 下層分支水平橫線
    const hEnd = c2 === outCol ? outCol : Math.min(c2 + 1, outCol);
    fillHWireSpan(next, r2, c1, hEnd);

    // 右側回接縱線
    const rightVCol = c2 === outCol ? outCol : Math.min(c2 + 1, outCol);
    if (rightVCol >= 1 && rightVCol < next.cols) {
      for (let r = r1; r < r2; r += 1) {
        next.vWires[r]![rightVCol] = true;
      }
    }

    return next;
  });
}

/**
 * 設定／刪除單格水平橫線（F9 畫線、Ctrl+F9 刪線；遵守接點互斥與輸出欄禁止規則）。
 */
export function setHWireAt(
  grid: LadderGridProgram,
  rungIdx: number,
  row: number,
  col: number,
  enabled: boolean,
): LadderGridProgram {
  return updateRungAt(grid, rungIdx, (orig) => {
    const outCol = orig.cols - 1;
    if (row < 0 || row >= orig.rows || col < 0 || col >= outCol) return orig;
    const next = cloneRung(orig);
    if (enabled && next.cells[row]![col] !== null) {
      return orig; // 防呆 #2：有接點時不寫入橫線
    }
    next.hWires[row]![col] = enabled;
    return next;
  });
}

/**
 * 設定／刪除游標左側縱線（Shift+F9 畫線、Ctrl+F10 刪線；col >= 1）。
 */
export function setVWireAt(
  grid: LadderGridProgram,
  rungIdx: number,
  row: number,
  col: number,
  enabled: boolean,
): LadderGridProgram {
  return updateRungAt(grid, rungIdx, (orig) => {
    if (col < 1 || col >= orig.cols || row < 0) return orig;
    if (!enabled && row >= orig.rows - 1) return orig;
    const next = enabled ? ensureMinRows(orig, row + 2) : cloneRung(orig);
    next.vWires[row]![col] = enabled;
    return next;
  });
}

/**
 * GX Works2 經典 Ctrl + 方向鍵連續畫線：
 * - Ctrl+→：於目前格畫橫線（若無接點）並右移 1 格
 * - Ctrl+←：左移 1 格並畫橫線
 * - Ctrl+↓：於目前游標左側畫往下縱線（自動補列）並下移 1 格
 * - Ctrl+↑：上移 1 格並於左側畫縱線
 */
export function ctrlArrowDrawWire(
  grid: LadderGridProgram,
  cursor: GridCursor,
  dir: ArrowDirection,
): { grid: LadderGridProgram; cursor: GridCursor } {
  const rung = grid.rungs[cursor.rungIdx];
  if (rung === undefined) return { grid, cursor };
  const outCol = rung.cols - 1;

  switch (dir) {
    case 'RIGHT': {
      const nextGrid =
        cursor.col < outCol
          ? setHWireAt(grid, cursor.rungIdx, cursor.row, cursor.col, true)
          : grid;
      return {
        grid: nextGrid,
        cursor: {
          ...cursor,
          col: Math.min(cursor.col + 1, outCol),
        },
      };
    }

    case 'LEFT': {
      if (cursor.col <= 0) return { grid, cursor };
      const targetCol = cursor.col - 1;
      const nextGrid = setHWireAt(grid, cursor.rungIdx, cursor.row, targetCol, true);
      return {
        grid: nextGrid,
        cursor: { ...cursor, col: targetCol },
      };
    }

    case 'DOWN': {
      if (cursor.col < 1) {
        // col 0 已為左母線，僅下移游標（自動補列）
        const nextGrid = updateRungAt(grid, cursor.rungIdx, (r) =>
          ensureMinRows(r, cursor.row + 2),
        );
        return {
          grid: nextGrid,
          cursor: { ...cursor, row: cursor.row + 1 },
        };
      }
      const nextGrid = setVWireAt(grid, cursor.rungIdx, cursor.row, cursor.col, true);
      return {
        grid: nextGrid,
        cursor: { ...cursor, row: cursor.row + 1 },
      };
    }

    case 'UP': {
      if (cursor.row <= 0) return { grid, cursor };
      const targetRow = cursor.row - 1;
      const nextGrid =
        cursor.col >= 1
          ? setVWireAt(grid, cursor.rungIdx, targetRow, cursor.col, true)
          : grid;
      return {
        grid: nextGrid,
        cursor: { ...cursor, row: targetRow },
      };
    }
  }
}

/**
 * Delete：刪除游標所在格元件（優先）或水平橫線；若全空且該格左側有縱線則刪除縱線。
 */
export function deleteAtGridCursor(
  grid: LadderGridProgram,
  rungIdx: number,
  row: number,
  col: number,
): LadderGridProgram {
  return updateRungAt(grid, rungIdx, (orig) => {
    if (row < 0 || row >= orig.rows || col < 0 || col >= orig.cols) return orig;
    const next = cloneRung(orig);
    if (next.cells[row]![col] !== null) {
      next.cells[row]![col] = null;
      return next;
    }
    if (col < next.cols - 1 && next.hWires[row]![col] === true) {
      next.hWires[row]![col] = false;
      return next;
    }
    if (col >= 1 && row < next.rows - 1 && next.vWires[row]![col] === true) {
      next.vWires[row]![col] = false;
      return next;
    }
    return orig;
  });
}

export function createStarterGridProgram(): LadderGridProgram {
  const r0 = createEmptyRungGrid(
    0,
    1,
    DEFAULT_GRID_COLS,
    '可使用 F5/F6/F7/F8/F9/Ctrl+方向鍵 拉線，按 F4 轉換編譯',
  );
  r0.cells[0]![0] = { kind: 'CONTACT', node: { type: 'CONTACT_NO', operand: 'X0' } };
  for (let c = 1; c < DEFAULT_GRID_COLS - 1; c += 1) {
    r0.hWires[0]![c] = true;
  }
  r0.cells[0]![DEFAULT_GRID_COLS - 1] = {
    kind: 'OUTPUT',
    node: { type: 'COIL_OUT', operand: 'Y0' },
  };
  return { rungs: [r0] };
}

export function suggestOctalCorrection(raw: string): string | null {
  const m = /^([XY])0*([0-9]+)$/.exec(raw.trim().toUpperCase());
  if (!m) return null;
  const prefix = m[1];
  const digits = m[2];
  if (!prefix || !digits) return null;
  if (digits.includes('8') || digits.includes('9')) {
    const dec = Number.parseInt(digits, 10);
    if (!Number.isNaN(dec) && dec >= 8 && dec <= 31) {
      return `${prefix}${dec.toString(8)}`;
    }
    return `${prefix}10`;
  }
  return null;
}
