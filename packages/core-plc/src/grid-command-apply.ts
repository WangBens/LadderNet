import { createEmptyRungGrid } from './ast-to-grid.js';
import type { ParsedCommandPlacement } from './command-parser.js';
import {
  DEFAULT_GRID_COLS,
  getCellSpanOwner,
  getContactSpan,
  getOutputSpan,
  isReservedByMultiCellSpan,
  type ContactCellNode,
  type LadderGridProgram,
  type RungGrid,
} from './grid-types.js';
import type { OutputNode } from './types.js';

export interface GridCursorPosition {
  rungIdx: number;
  row: number;
  col: number;
}

export type ApplyGridCommandResult =
  | {
      ok: true;
      grid: LadderGridProgram;
      nextCursor: GridCursorPosition;
      modifiedRungIdx: number;
    }
  | {
      ok: false;
      error: string;
    };

function cloneCellSymbol(
  cell: RungGrid['cells'][number][number],
): RungGrid['cells'][number][number] {
  if (cell === null) return null;
  if (cell.kind === 'CONTACT') return { kind: 'CONTACT', node: { ...cell.node } };
  if (cell.kind === 'OUTPUT') return { kind: 'OUTPUT', node: { ...cell.node } };
  if (cell.kind === 'STL') return { kind: 'STL', operand: cell.operand };
  return { kind: 'RET' };
}

function cloneRungGrid(rung: RungGrid): RungGrid {
  return {
    ...rung,
    cells: rung.cells.map((row) => row.map(cloneCellSymbol)),
    hWires: rung.hWires.map((row) => [...row]),
    vWires: rung.vWires.map((row) => [...row]),
  };
}

function ensureMinRowsInRung(rung: RungGrid, minRows: number): RungGrid {
  if (rung.rows >= minRows) return cloneRungGrid(rung);
  const next = cloneRungGrid(rung);
  while (next.rows < minRows) {
    next.cells.push(Array.from({ length: next.cols }, () => null));
    next.hWires.push(Array.from({ length: next.cols }, () => false));
    next.vWires.push(Array.from({ length: next.cols }, () => false));
    next.rows += 1;
  }
  return next;
}

function insertRowAt(rung: RungGrid, insertAt: number): RungGrid {
  const safeAt = Math.max(0, Math.min(insertAt, rung.rows));
  const next = cloneRungGrid(rung);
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
  const inheritedV =
    safeAt > 0
      ? next.vWires[safeAt - 1]!.map((v) => v)
      : Array.from({ length: next.cols }, () => false);
  next.vWires.splice(safeAt, 0, inheritedV);
  next.rows += 1;
  return next;
}

function fillHWireSpan(
  rung: RungGrid,
  row: number,
  fromCol: number,
  toColExclusive: number,
): void {
  const outCol = rung.cols - 1;
  const start = Math.max(0, fromCol);
  const end = Math.min(outCol, toColExclusive);
  for (let c = start; c < end; c += 1) {
    if (rung.cells[row]![c] === null) {
      rung.hWires[row]![c] = true;
    }
  }
}

function updateRung(
  grid: LadderGridProgram,
  rungIdx: number,
  updater: (rung: RungGrid) => RungGrid,
): LadderGridProgram {
  return {
    rungs: grid.rungs.map((r, idx) => (idx === rungIdx ? updater(r) : r)),
  };
}

/**
 * 判斷單條 2D 柵格階梯是否完全空白（無任何元件、水平線與垂直線）。
 */
export function isRungGridEmpty(rung: RungGrid): boolean {
  for (let r = 0; r < rung.rows; r += 1) {
    const cellRow = rung.cells[r];
    const hRow = rung.hWires[r];
    const vRow = rung.vWires[r];
    for (let c = 0; c < rung.cols; c += 1) {
      if (cellRow?.[c] !== null && cellRow?.[c] !== undefined) return false;
      if (hRow?.[c] === true) return false;
      if (vRow?.[c] === true) return false;
    }
  }
  return true;
}

/**
 * 建立僅含 1 條乾淨空白編輯階梯的 2D 柵格程式（供「清空」使用）。
 */
export function createBlankGridProgram(cols = DEFAULT_GRID_COLS): LadderGridProgram {
  return {
    rungs: [createEmptyRungGrid(0, 1, cols)],
  };
}

/**
 * 確保 2D 柵格程式最底部永遠維持 1 條空白編輯階梯（有內容後自動補出下一條空白階梯）。
 */
export function ensureTrailingBlankRung(
  grid: LadderGridProgram,
  cols = DEFAULT_GRID_COLS,
): LadderGridProgram {
  if (grid.rungs.length === 0) {
    return createBlankGridProgram(cols);
  }
  const last = grid.rungs[grid.rungs.length - 1]!;
  if (isRungGridEmpty(last)) {
    return {
      rungs: grid.rungs.map((r, idx) => (r.rungIndex === idx ? r : { ...r, rungIndex: idx })),
    };
  }
  const appended = [
    ...grid.rungs,
    createEmptyRungGrid(grid.rungs.length, 1, last.cols || cols),
  ];
  return {
    rungs: appended.map((r, idx) => ({ ...r, rungIndex: idx })),
  };
}

function applySerialContactToGrid(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
  contact: ContactCellNode,
): ApplyGridCommandResult {
  const orig = grid.rungs[cursor.rungIdx];
  if (orig === undefined) {
    return { ok: false, error: '游標所在階梯不存在' };
  }
  const outCol = orig.cols - 1;
  const contactSpan = getContactSpan(contact);
  if (cursor.col >= outCol || cursor.col + contactSpan > outCol) {
    return {
      ok: false,
      error: `接點需要 ${contactSpan} 欄空間，請將游標移至欄 0–${Math.max(0, outCol - contactSpan)} 再輸入`,
    };
  }

  const row = Math.max(0, cursor.row);
  const col = Math.max(0, cursor.col);

  // 多欄指令跨欄保護：禁止於 [STL][Sx] 延伸格 (0, 1) 或多欄指令佔用區放置接點
  if (row < orig.rows) {
    for (let dc = 0; dc < contactSpan; dc += 1) {
      const reserved = isReservedByMultiCellSpan(orig, row, col + dc);
      if (reserved !== null) {
        return {
          ok: false,
          error: `儲存格 (${row}, ${col + dc}) 已被多欄指令佔用，請移動至其他空白欄再輸入接點`,
        };
      }
      if (dc > 0 && orig.cells[row]?.[col + dc] !== null && orig.cells[row]?.[col + dc] !== undefined) {
        return {
          ok: false,
          error: `儲存格 (${row}, ${col + dc}) 已有元件，與 ${contactSpan} 欄比較接點重疊`,
        };
      }
    }
    if (orig.cells[0]?.[0]?.kind === 'STL' && col < 2) {
      return {
        ok: false,
        error: '步進階梯 [STL] 佔用欄 0–1，請於欄 2 起放置接點',
      };
    }
  }

  const updated = updateRung(grid, cursor.rungIdx, (r) => {
    const next = ensureMinRowsInRung(r, row + 1);
    const hasStlOnRung = next.cells[0]?.[0]?.kind === 'STL';
    next.cells[row]![col] = { kind: 'CONTACT', node: { ...contact } };
    // 嚴格互斥：放接點必清同格及跨欄延伸格橫線
    for (let dc = 0; dc < contactSpan; dc += 1) {
      next.hWires[row]![col + dc] = false;
      if (dc > 0) next.cells[row]![col + dc] = null;
    }

    // 向左補齊橫線（連接相鄰接點／橫線／縱線，或在主幹第 0 列直連左母線／STL 副母線）
    let leftAnchor = -1;
    const minLeftCol = hasStlOnRung ? 2 : 0;
    for (let c = col - 1; c >= minLeftCol; c -= 1) {
      const sym = next.cells[row]![c];
      if (sym !== null && sym !== undefined) {
        leftAnchor = sym.kind === 'CONTACT' ? c + getContactSpan(sym.node) : c + 1;
        break;
      }
      if (next.hWires[row]![c] === true) {
        leftAnchor = c + 1;
        break;
      }
      if (c > 0 && ((row > 0 && next.vWires[row - 1]![c]) || next.vWires[row]![c])) {
        leftAnchor = c;
        break;
      }
    }
    if (leftAnchor === -1 && col > minLeftCol && row === 0) {
      leftAnchor = minLeftCol;
    }
    if (leftAnchor >= minLeftCol && leftAnchor < col) {
      fillHWireSpan(next, row, leftAnchor, col);
    }

    // 向右補齊橫線（若右側已有接點、橫線或輸出線圈）
    const endCol = col + contactSpan;
    let rightAnchor = -1;
    for (let c = endCol; c < next.cols; c += 1) {
      if (next.cells[row]![c] !== null || (c < outCol && next.hWires[row]![c] === true)) {
        rightAnchor = c;
        break;
      }
    }
    if (rightAnchor > endCol) {
      fillHWireSpan(next, row, endCol, rightAnchor);
    }

    return next;
  });

  return {
    ok: true,
    grid: ensureTrailingBlankRung(updated),
    nextCursor: {
      rungIdx: cursor.rungIdx,
      row,
      col: Math.min(col + contactSpan, outCol),
    },
    modifiedRungIdx: cursor.rungIdx,
  };
}

function getContactOwnerAt(
  rung: RungGrid,
  row: number,
  col: number,
): { anchorCol: number; span: number } | null {
  if (row < 0 || row >= rung.rows || col < 0 || col >= rung.cols - 1) return null;
  const direct = rung.cells[row]?.[col];
  if (direct?.kind === 'CONTACT') {
    return { anchorCol: col, span: getContactSpan(direct.node) };
  }
  const spanOwner = getCellSpanOwner(rung, row, col);
  if (spanOwner !== null && spanOwner.symbol.kind === 'CONTACT') {
    return { anchorCol: spanOwner.anchorCol, span: spanOwner.span };
  }
  return null;
}

function checkRowJoinableToRightCol(
  rung: RungGrid,
  rowIdx: number,
  startCol: number,
  rightCol: number,
): string | null {
  if (rowIdx < 0 || rowIdx >= rung.rows) return null;
  for (let colCheck = startCol; colCheck < rightCol; colCheck += 1) {
    const sym = rung.cells[rowIdx]?.[colCheck];
    if (sym === null || sym === undefined) continue;
    if (sym.kind !== 'CONTACT') {
      return `列 ${rowIdx} 欄 ${colCheck} 包含非接點元件，無法直接建立跨欄並聯匯流`;
    }
    const symSpan = getContactSpan(sym.node);
    if (colCheck + symSpan > rightCol) {
      return `列 ${rowIdx} 欄 ${colCheck} 的多欄比較接點跨出右側匯流欄 ${rightCol}，無法直接並聯`;
    }
  }
  const straddlingRight = isReservedByMultiCellSpan(rung, rowIdx, rightCol);
  if (straddlingRight !== null) {
    return `列 ${rowIdx} 欄 ${rightCol} 已被多欄元件跨欄佔用，無法於此繪製並聯縱線`;
  }
  return null;
}

/**
 * 三態智慧並聯接點寫入（OR / ORI / ORP / ORF / OR= / OR> 等）：
 * - 嚴格防呆：col === 0 為永久左母線，絕不寫入 vWires[r][0]，僅連接右側 vWires[r][rightCol]。
 * - 支援 3 格比較接點（CONTACT_CMP）與一般 1 格接點混排並聯，並補上越界與碰撞保護。
 * - 支援 3 支以上連續並聯盲打（如 ld x0 -> or y0 -> or m0 -> ani x1 -> out y0）。
 */
function applyParallelContactToGrid(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
  contact: ContactCellNode,
): ApplyGridCommandResult {
  const orig = grid.rungs[cursor.rungIdx];
  if (orig === undefined) {
    return { ok: false, error: '游標所在階梯不存在' };
  }
  const outCol = orig.cols - 1;
  const r = Math.max(0, Math.min(cursor.row, orig.rows - 1));
  const c = Math.max(0, Math.min(cursor.col, outCol));

  const curCell = orig.cells[r]?.[c] ?? null;
  const reservedHere = isReservedByMultiCellSpan(orig, r, c);
  if (reservedHere !== null) {
    return {
      ok: false,
      error: `儲存格 (${r}, ${c}) 已被多欄指令佔用，請移至其他欄位再執行並聯`,
    };
  }
  const hasStlOnRung = orig.cells[0]?.[0]?.kind === 'STL';
  if (hasStlOnRung && c < 2) {
    return {
      ok: false,
      error: '步進階梯 [STL] 佔用欄 0–1，請於欄 2 起執行並聯',
    };
  }

  const contactSpan = getContactSpan(contact);
  const aboveHasElement =
    r > 0 &&
    c < outCol &&
    (orig.cells[r - 1]?.[c] !== null || orig.hWires[r - 1]?.[c] === true);
  const leftContactOwner = c > 0 ? getContactOwnerAt(orig, r, c - 1) : null;

  // 情況 A：游標在既有接點／導線正下方的空白格
  if (curCell === null && aboveHasElement) {
    const aboveContactOwner = getContactOwnerAt(orig, r - 1, c);
    const aboveSpan =
      aboveContactOwner !== null && aboveContactOwner.anchorCol === c
        ? aboveContactOwner.span
        : 1;
    const blockSpan = Math.max(aboveSpan, contactSpan);
    const rightCol = c + blockSpan;

    if (rightCol > outCol) {
      return {
        ok: false,
        error: `並聯接點需佔用 ${blockSpan} 欄（欄 ${c}–${rightCol - 1}），超出輸出欄左側可用範圍（最多至欄 ${outCol - 1}）`,
      };
    }
    for (let dc = 0; dc < contactSpan; dc += 1) {
      if (
        orig.cells[r]?.[c + dc] !== null ||
        isReservedByMultiCellSpan(orig, r, c + dc) !== null
      ) {
        return {
          ok: false,
          error: `儲存格 (${r}, ${c + dc}) 已被佔用，無法放置 ${contactSpan} 欄並聯接點`,
        };
      }
    }
    const aboveErr = checkRowJoinableToRightCol(orig, r - 1, c, rightCol);
    if (aboveErr !== null) {
      return { ok: false, error: aboveErr };
    }
    if (isReservedByMultiCellSpan(orig, r, rightCol) !== null) {
      return {
        ok: false,
        error: `儲存格 (${r}, ${rightCol}) 已被多欄元件佔用，無法連接右側並聯縱線`,
      };
    }

    const updated = updateRung(grid, cursor.rungIdx, (rung) => {
      const next = ensureMinRowsInRung(rung, r + 1);
      next.cells[r]![c] = { kind: 'CONTACT', node: { ...contact } };
      for (let dc = 0; dc < contactSpan; dc += 1) {
        next.hWires[r]![c + dc] = false;
      }
      if (contactSpan < blockSpan) {
        for (let colFill = c + contactSpan; colFill < rightCol; colFill += 1) {
          if (
            next.cells[r]![colFill] === null &&
            isReservedByMultiCellSpan(next, r, colFill) === null
          ) {
            next.hWires[r]![colFill] = true;
          }
        }
      }
      if (aboveSpan < blockSpan) {
        for (let colFill = c + aboveSpan; colFill < rightCol; colFill += 1) {
          if (
            next.cells[r - 1]![colFill] === null &&
            isReservedByMultiCellSpan(next, r - 1, colFill) === null
          ) {
            next.hWires[r - 1]![colFill] = true;
          }
        }
      }
      // 邊界防呆 #1：col === 0 永不寫入 vWires[r - 1][0]
      if (c > 0) {
        next.vWires[r - 1]![c] = true;
      }
      if (rightCol < next.cols) {
        next.vWires[r - 1]![rightCol] = true;
      }
      return next;
    });
    return {
      ok: true,
      grid: ensureTrailingBlankRung(updated),
      nextCursor: {
        rungIdx: cursor.rungIdx,
        row: r,
        col: Math.min(rightCol, outCol),
      },
      modifiedRungIdx: cursor.rungIdx,
    };
  }

  // 情況 B（直接停在既有接點上）或 情況 C（剛打完接點游標自動右移至空白格，支援 3+ 支連續並聯與多欄比較接點盲打）
  const isCaseB = curCell?.kind === 'CONTACT' && c < outCol;
  const isCaseC = curCell === null && leftContactOwner !== null;

  if (isCaseB || isCaseC) {
    const anchorCol = isCaseB ? c : leftContactOwner!.anchorCol;
    const topSpan = isCaseB
      ? getContactSpan(curCell!.node)
      : leftContactOwner!.span;
    const blockSpan = Math.max(topSpan, contactSpan);
    const rightCol = anchorCol + blockSpan;

    if (rightCol > outCol) {
      return {
        ok: false,
        error: `並聯接點需佔用 ${blockSpan} 欄（欄 ${anchorCol}–${rightCol - 1}），超出輸出欄左側可用範圍（最多至欄 ${outCol - 1}）`,
      };
    }

    const topJoinErr = checkRowJoinableToRightCol(orig, r, anchorCol, rightCol);
    if (topJoinErr !== null) {
      return { ok: false, error: topJoinErr };
    }

    // 沿著既有並聯堆疊往下找到第一個可放入的新列
    let walkRow = r + 1;
    while (walkRow < orig.rows) {
      const rowCell = orig.cells[walkRow]?.[anchorCol];
      if (rowCell?.kind !== 'CONTACT') break;
      const rowSpan = getContactSpan(rowCell.node);
      const leftLinked = anchorCol === 0 || orig.vWires[walkRow - 1]?.[anchorCol] === true;
      const rightLinked =
        orig.vWires[walkRow - 1]?.[anchorCol + rowSpan] === true ||
        orig.vWires[walkRow - 1]?.[rightCol] === true;
      if (!leftLinked || !rightLinked) break;
      walkRow += 1;
    }
    const placedRow = walkRow;

    // 保護多欄比較接點內部不被既有縱線切穿（anchorCol + 1 .. anchorCol + contactSpan - 1）
    if (contactSpan > 1 && placedRow < orig.rows) {
      for (let cc = anchorCol + 1; cc < anchorCol + contactSpan; cc += 1) {
        if (orig.vWires[placedRow - 1]?.[cc] === true) {
          return {
            ok: false,
            error: `列 ${placedRow} 欄 ${cc} 已有縱向連線穿過，無法在此放入 ${contactSpan} 欄並聯比較接點`,
          };
        }
      }
    }

    const updated = updateRung(grid, cursor.rungIdx, (rung) => {
      let needInsert = false;
      if (placedRow < rung.rows) {
        for (let colCheck = anchorCol; colCheck < rightCol; colCheck += 1) {
          if (
            rung.cells[placedRow]?.[colCheck] !== null ||
            rung.hWires[placedRow]?.[colCheck] === true ||
            isReservedByMultiCellSpan(rung, placedRow, colCheck) !== null
          ) {
            needInsert = true;
            break;
          }
        }
      }

      const next = needInsert
        ? insertRowAt(rung, placedRow)
        : ensureMinRowsInRung(rung, placedRow + 1);

      next.cells[placedRow]![anchorCol] = { kind: 'CONTACT', node: { ...contact } };
      for (let dc = 0; dc < contactSpan; dc += 1) {
        next.hWires[placedRow]![anchorCol + dc] = false;
      }

      // 若新並聯接點較窄（例如 1 格接點並聯於 3 格比較接點下方），右側補齊橫線至 rightCol
      if (contactSpan < blockSpan) {
        for (let colFill = anchorCol + contactSpan; colFill < rightCol; colFill += 1) {
          if (
            next.cells[placedRow]![colFill] === null &&
            isReservedByMultiCellSpan(next, placedRow, colFill) === null
          ) {
            next.hWires[placedRow]![colFill] = true;
          }
        }
      }

      // 若上方主幹接點較窄（例如 1 格接點並聯 3 格比較接點），上方主幹空隙補齊橫線至 rightCol
      if (topSpan < blockSpan) {
        for (let colFill = anchorCol + topSpan; colFill < rightCol; colFill += 1) {
          if (
            next.cells[r]![colFill] === null &&
            isReservedByMultiCellSpan(next, r, colFill) === null
          ) {
            next.hWires[r]![colFill] = true;
          }
        }
      }

      // 從主幹列 r 連續向下連接縱線至 placedRow（嚴格遵守 anchorCol === 0 不寫 vWires[*][0]）
      for (let rr = r; rr < placedRow; rr += 1) {
        if (anchorCol > 0) {
          next.vWires[rr]![anchorCol] = true;
        }
        if (rightCol < next.cols) {
          next.vWires[rr]![rightCol] = true;
        }
      }
      return next;
    });

    return {
      ok: true,
      grid: ensureTrailingBlankRung(updated),
      // 情況 C 保持游標於主幹 (r, rightCol) 方便接續打 or / ani / out；情況 B 移至新並聯接點右側相鄰格
      nextCursor: isCaseC
        ? { rungIdx: cursor.rungIdx, row: r, col: Math.min(rightCol, outCol) }
        : {
            rungIdx: cursor.rungIdx,
            row: placedRow,
            col: Math.min(rightCol, outCol),
          },
      modifiedRungIdx: cursor.rungIdx,
    };
  }

  // 情況 D（空白格且上方與左側皆無接點）：若在接點欄則優雅退化為直接放置接點
  return applySerialContactToGrid(grid, cursor, contact);
}

/**
 * 輸出／應用指令寫入：無論游標目前在哪一欄，自動向右補齊 hWires 至輸出欄（col = cols - 1），
 * 寫入線圈或指令方塊（輸出欄永不寫 hWires），並自動換行移至下一條 Rung 的 col = 0（若在最末自動補空階梯）。
 */
function applyOutputToGrid(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
  output: OutputNode,
): ApplyGridCommandResult {
  const orig = grid.rungs[cursor.rungIdx];
  if (orig === undefined) {
    return { ok: false, error: '游標所在階梯不存在' };
  }

  const row = Math.max(0, cursor.row);
  const outColOrig = orig.cols - 1;
  const outSpan = getOutputSpan(output);
  const spanStart = Math.max(0, outColOrig - outSpan + 1);

  // 多欄輸出跨欄保護：檢查本列 [cols - span .. cols - 2] 是否已被接點或 [STL][Sx] 佔用
  if (row < orig.rows) {
    for (let c = spanStart; c < outColOrig; c += 1) {
      const existing = orig.cells[row]?.[c];
      if (existing !== null && existing !== undefined) {
        return {
          ok: false,
          error: `儲存格 (${row}, ${c}) 已有元件，與 ${outSpan} 欄輸出指令重疊，請先清除重疊接點`,
        };
      }
    }
    if (row === 0 && orig.cells[0]?.[0]?.kind === 'STL' && spanStart < 2) {
      return {
        ok: false,
        error: '目前欄寬不足以同時容納 [STL] 與多欄輸出指令',
      };
    }
  }

  const updated = updateRung(grid, cursor.rungIdx, (r) => {
    const next = ensureMinRowsInRung(r, row + 1);
    const outCol = next.cols - 1;
    const hasStlOnRung = next.cells[0]?.[0]?.kind === 'STL';
    const minLeftCol = hasStlOnRung ? Math.min(2, outCol) : 0;

    next.cells[row]![outCol] = { kind: 'OUTPUT', node: { ...output } };
    // 嚴格防呆：輸出欄永不寫入 hWires
    next.hWires[row]![outCol] = false;

    const hasRightFanoutV =
      (row > 0 && next.vWires[row - 1]![outCol] === true) ||
      (row < next.rows - 1 && next.vWires[row]![outCol] === true);

    let connectFrom = -1;
    for (let c = outCol - 1; c >= minLeftCol; c -= 1) {
      const sym = next.cells[row]![c];
      if (sym !== null && sym !== undefined) {
        connectFrom = sym.kind === 'CONTACT' ? c + getContactSpan(sym.node) : c + 1;
        break;
      }
      if (next.hWires[row]![c] === true) {
        connectFrom = c + 1;
        break;
      }
      if (
        c > 0 &&
        ((row > 0 && next.vWires[row - 1]![c] === true) ||
          (row < next.rows - 1 && next.vWires[row]![c] === true))
      ) {
        connectFrom = c;
        break;
      }
    }

    if (connectFrom >= minLeftCol) {
      if (connectFrom < outCol) {
        fillHWireSpan(next, row, connectFrom, outCol);
      }
    } else if (!hasRightFanoutV) {
      // 該列左側無任何接點／導線且非右對齊扇出列：由左母線（或 STL 欄 2 副母線）一路補橫線至輸出欄
      fillHWireSpan(next, row, minLeftCol, outCol);
    }

    return next;
  });

  const withTrailingBlank = ensureTrailingBlankRung(updated);
  const nextRungIdx = Math.min(cursor.rungIdx + 1, withTrailingBlank.rungs.length - 1);

  return {
    ok: true,
    grid: withTrailingBlank,
    nextCursor: {
      rungIdx: nextRungIdx,
      row: 0,
      col: 0,
    },
    modifiedRungIdx: cursor.rungIdx,
  };
}

function applyStlHeaderToGrid(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
  operand: string,
): ApplyGridCommandResult {
  const orig = grid.rungs[cursor.rungIdx];
  if (orig === undefined) {
    return { ok: false, error: '游標所在階梯不存在' };
  }
  if (orig.cells[0]?.[1] !== null && orig.cells[0]?.[1] !== undefined) {
    return {
      ok: false,
      error: '欄 1 已有元件，無法放置雙欄 [STL] 步進指令，請先清空欄 0–1',
    };
  }
  const updated = updateRung(grid, cursor.rungIdx, (r) => {
    const next = ensureMinRowsInRung(r, 1);
    next.cells[0]![0] = { kind: 'STL', operand };
    next.hWires[0]![0] = false;
    if (next.cols > 1) {
      next.cells[0]![1] = null;
      next.hWires[0]![1] = false;
    }
    return next;
  });
  const withBlank = ensureTrailingBlankRung(updated);
  return {
    ok: true,
    grid: withBlank,
    nextCursor: {
      rungIdx: cursor.rungIdx,
      row: 0,
      col: Math.min(2, orig.cols - 1),
    },
    modifiedRungIdx: cursor.rungIdx,
  };
}

function applyStlRetToGrid(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
): ApplyGridCommandResult {
  const orig = grid.rungs[cursor.rungIdx];
  if (orig === undefined) {
    return { ok: false, error: '游標所在階梯不存在' };
  }
  const updated = updateRung(grid, cursor.rungIdx, (r) => {
    const clean = createEmptyRungGrid(r.rungIndex, 1, r.cols, r.comment);
    clean.cells[0]![0] = { kind: 'RET' };
    return clean;
  });
  const withBlank = ensureTrailingBlankRung(updated);
  const nextRungIdx = Math.min(cursor.rungIdx + 1, withBlank.rungs.length - 1);
  return {
    ok: true,
    grid: withBlank,
    nextCursor: {
      rungIdx: nextRungIdx,
      row: 0,
      col: 0,
    },
    modifiedRungIdx: cursor.rungIdx,
  };
}

/**
 * 統一將解析後之 GX Works2 直打指令套用至 2D 柵格並回傳更新後柵格與智慧下一步游標。
 */
export function applyLadderCommandToGrid(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
  command: ParsedCommandPlacement,
): ApplyGridCommandResult {
  switch (command.kind) {
    case 'CONTACT_SERIAL':
      return applySerialContactToGrid(grid, cursor, command.node);
    case 'CONTACT_PARALLEL':
      return applyParallelContactToGrid(grid, cursor, command.node);
    case 'OUTPUT':
      return applyOutputToGrid(grid, cursor, command.node);
    case 'STL_HEADER':
      return applyStlHeaderToGrid(grid, cursor, command.operand);
    case 'STL_RET':
      return applyStlRetToGrid(grid, cursor);
  }
}

export type GridArrowDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface GridCursorEditResult {
  grid: LadderGridProgram;
  cursor: GridCursorPosition;
  modified: boolean;
}

function clearSingleSlot(
  rung: RungGrid,
  row: number,
  col: number,
): { modified: boolean; landCol: number } {
  if (row < 0 || row >= rung.rows || col < 0 || col >= rung.cols) {
    return { modified: false, landCol: col };
  }
  const spanOwner = getCellSpanOwner(rung, row, col);
  if (spanOwner !== null) {
    rung.cells[row]![spanOwner.anchorCol] = null;
    return { modified: true, landCol: spanOwner.startCol };
  }
  if (rung.cells[row]![col] !== null) {
    rung.cells[row]![col] = null;
    return { modified: true, landCol: col };
  }
  if (col < rung.cols - 1 && rung.hWires[row]![col] === true) {
    rung.hWires[row]![col] = false;
    return { modified: true, landCol: col };
  }
  if (col >= 1 && row < rung.rows - 1 && rung.vWires[row]![col] === true) {
    rung.vWires[row]![col] = false;
    return { modified: true, landCol: col };
  }
  return { modified: false, landCol: col };
}

/**
 * Phase 2.7：GX Works2 Ctrl + 方向鍵雙向「拉線 / 收線（Toggle）」：
 * - Ctrl+→：切換游標格 hWires[r][c]（無線畫線、有線收回；不覆蓋接點）並右移 1 格
 * - Ctrl+←：左移 1 格並切換 hWires[r][c - 1]
 * - Ctrl+↓：切換游標左側 vWires[r][c]（僅拉線且在最底列時自動補列，收線不補空列；c===0 左母線忽略）並下移 1 格
 * - Ctrl+↑：上移 1 格並切換左側 vWires[r - 1][c]（不新增列）
 */
export function toggleCtrlArrowWire(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
  dir: GridArrowDirection,
): GridCursorEditResult {
  const rung = grid.rungs[cursor.rungIdx];
  if (rung === undefined) return { grid, cursor, modified: false };
  const outCol = rung.cols - 1;
  const r = Math.max(0, Math.min(cursor.row, rung.rows - 1));
  const c = Math.max(0, Math.min(cursor.col, outCol));

  switch (dir) {
    case 'RIGHT': {
      let modified = false;
      const canToggleH =
        c < outCol &&
        rung.cells[r]![c] === null &&
        isReservedByMultiCellSpan(rung, r, c) === null;
      const nextGrid = canToggleH
        ? updateRung(grid, cursor.rungIdx, (orig) => {
            const next = cloneRungGrid(orig);
            next.hWires[r]![c] = !next.hWires[r]![c];
            modified = true;
            return next;
          })
        : grid;
      return {
        grid: nextGrid,
        cursor: { ...cursor, row: r, col: Math.min(c + 1, outCol) },
        modified,
      };
    }

    case 'LEFT': {
      if (c <= 0) return { grid, cursor: { ...cursor, row: r, col: 0 }, modified: false };
      const targetCol = c - 1;
      let modified = false;
      const canToggleH =
        rung.cells[r]![targetCol] === null &&
        isReservedByMultiCellSpan(rung, r, targetCol) === null;
      const nextGrid = canToggleH
        ? updateRung(grid, cursor.rungIdx, (orig) => {
            const next = cloneRungGrid(orig);
            next.hWires[r]![targetCol] = !next.hWires[r]![targetCol];
            modified = true;
            return next;
          })
        : grid;
      return {
        grid: nextGrid,
        cursor: { ...cursor, row: r, col: targetCol },
        modified,
      };
    }

    case 'DOWN': {
      // col === 0 為永久左母線，[STL] 的 col 1 亦禁畫縱線：僅於既有列範圍內下移（絕不自動新增空白列）
      const minVCol = rung.cells[0]?.[0]?.kind === 'STL' ? 2 : 1;
      if (c < minVCol) {
        return {
          grid,
          cursor: { ...cursor, row: Math.min(r + 1, rung.rows - 1), col: c },
          modified: false,
        };
      }
      const hadVWire = r < rung.rows - 1 && rung.vWires[r]![c] === true;
      if (hadVWire) {
        // 收線：清除縱線，不補空白列，下移 1 格
        const nextGrid = updateRung(grid, cursor.rungIdx, (orig) => {
          const next = cloneRungGrid(orig);
          next.vWires[r]![c] = false;
          return next;
        });
        return {
          grid: nextGrid,
          cursor: { ...cursor, row: Math.min(r + 1, rung.rows - 1), col: c },
          modified: true,
        };
      }
      // 拉線：若在最底列自動補列，設定縱線並下移至 r + 1
      const nextGrid = updateRung(grid, cursor.rungIdx, (orig) => {
        const next = ensureMinRowsInRung(orig, r + 2);
        next.vWires[r]![c] = true;
        return next;
      });
      return {
        grid: nextGrid,
        cursor: { ...cursor, row: r + 1, col: c },
        modified: true,
      };
    }

    case 'UP': {
      if (r <= 0) return { grid, cursor: { ...cursor, row: 0, col: c }, modified: false };
      const targetRow = r - 1;
      const minVCol = rung.cells[0]?.[0]?.kind === 'STL' ? 2 : 1;
      if (c < minVCol) {
        return {
          grid,
          cursor: { ...cursor, row: targetRow, col: c },
          modified: false,
        };
      }
      const nextGrid = updateRung(grid, cursor.rungIdx, (orig) => {
        const next = cloneRungGrid(orig);
        next.vWires[targetRow]![c] = !next.vWires[targetRow]![c];
        return next;
      });
      return {
        grid: nextGrid,
        cursor: { ...cursor, row: targetRow, col: c },
        modified: true,
      };
    }
  }
}

/**
 * Phase 2.7：Backspace 退格刪除前一格：
 * - col > 0：左移至 (r, col - 1) 並刪除該格之元件／橫線／縱線（若遇多欄指令則整組刪除）；
 * - col === 0：若該格有元件／橫線則就地刪除，否則若 r > 0 則退回上一列 (r - 1, 0)。
 */
export function backspaceAtGridCursor(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
): GridCursorEditResult {
  const rung = grid.rungs[cursor.rungIdx];
  if (rung === undefined) return { grid, cursor, modified: false };
  const r = Math.max(0, Math.min(cursor.row, rung.rows - 1));
  const c = Math.max(0, Math.min(cursor.col, rung.cols - 1));

  if (c > 0) {
    const prevCol = c - 1;
    let modified = false;
    let landCol = prevCol;
    const nextGrid = updateRung(grid, cursor.rungIdx, (orig) => {
      const next = cloneRungGrid(orig);
      const res = clearSingleSlot(next, r, prevCol);
      modified = res.modified;
      landCol = res.landCol;
      return modified ? next : orig;
    });
    return {
      grid: nextGrid,
      cursor: { ...cursor, row: r, col: landCol },
      modified,
    };
  }

  let modified = false;
  const nextGrid = updateRung(grid, cursor.rungIdx, (orig) => {
    const next = cloneRungGrid(orig);
    const res = clearSingleSlot(next, r, 0);
    modified = res.modified;
    return modified ? next : orig;
  });
  if (modified) {
    return {
      grid: nextGrid,
      cursor: { ...cursor, row: r, col: 0 },
      modified: true,
    };
  }

  if (r > 0) {
    return {
      grid,
      cursor: { ...cursor, row: r - 1, col: 0 },
      modified: false,
    };
  }
  return { grid, cursor: { ...cursor, row: 0, col: 0 }, modified: false };
}

/**
 * Phase 2.7：Delete 連貫刪除：
 * - 優先刪除目前游標格 (r, col) 元件／橫線／左側縱線（若為多欄指令則整組刪除）；
 * - 若目前游標格已空且 col > 0，自動退回 (r, col - 1) 並刪除前一格元件或線段。
 */
export function deleteAtGridCursorWithFallback(
  grid: LadderGridProgram,
  cursor: GridCursorPosition,
): GridCursorEditResult {
  const rung = grid.rungs[cursor.rungIdx];
  if (rung === undefined) return { grid, cursor, modified: false };
  const r = Math.max(0, Math.min(cursor.row, rung.rows - 1));
  const c = Math.max(0, Math.min(cursor.col, rung.cols - 1));

  let modifiedCurrent = false;
  let landColCurrent = c;
  const afterCurrent = updateRung(grid, cursor.rungIdx, (orig) => {
    const next = cloneRungGrid(orig);
    const res = clearSingleSlot(next, r, c);
    modifiedCurrent = res.modified;
    landColCurrent = res.landCol;
    return modifiedCurrent ? next : orig;
  });

  if (modifiedCurrent) {
    return {
      grid: afterCurrent,
      cursor: { ...cursor, row: r, col: landColCurrent },
      modified: true,
    };
  }

  if (c > 0) {
    const prevCol = c - 1;
    let modifiedPrev = false;
    let landColPrev = prevCol;
    const afterPrev = updateRung(grid, cursor.rungIdx, (orig) => {
      const next = cloneRungGrid(orig);
      const res = clearSingleSlot(next, r, prevCol);
      modifiedPrev = res.modified;
      landColPrev = res.landCol;
      return modifiedPrev ? next : orig;
    });
    return {
      grid: afterPrev,
      cursor: { ...cursor, row: r, col: landColPrev },
      modified: modifiedPrev,
    };
  }

  return { grid, cursor: { ...cursor, row: r, col: c }, modified: false };
}
