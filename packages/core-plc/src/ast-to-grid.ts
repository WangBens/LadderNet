import {
  DEFAULT_GRID_COLS,
  getOutputSpan,
  type ContactCellNode,
  type LadderGridProgram,
  type RungGrid,
} from './grid-types.js';
import type { ConditionNode, LadderProgram, LadderRung } from './types.js';

interface BoxSize {
  width: number;
  height: number;
}

export function createEmptyRungGrid(
  rungIndex: number,
  rows = 1,
  cols = DEFAULT_GRID_COLS,
  comment?: string,
): RungGrid {
  const safeRows = Math.max(1, rows);
  const safeCols = Math.max(2, cols);
  const cells: RungGrid['cells'] = [];
  const hWires: boolean[][] = [];
  const vWires: boolean[][] = [];

  for (let r = 0; r < safeRows; r += 1) {
    cells.push(Array.from({ length: safeCols }, () => null));
    hWires.push(Array.from({ length: safeCols }, () => false));
    vWires.push(Array.from({ length: safeCols }, () => false));
  }

  const grid: RungGrid = {
    rungIndex,
    cols: safeCols,
    rows: safeRows,
    cells,
    hWires,
    vWires,
  };
  if (comment !== undefined) {
    grid.comment = comment;
  }
  return grid;
}

function measureCondition(node: ConditionNode): BoxSize {
  switch (node.type) {
    case 'CONTACT_NO':
    case 'CONTACT_NC':
    case 'CONTACT_PULSE_UP':
    case 'CONTACT_PULSE_DOWN':
    case 'INV':
      return { width: 1, height: 1 };

    case 'CONTACT_CMP':
      return { width: 3, height: 1 };

    case 'SERIES': {
      if (node.children.length === 0) return { width: 0, height: 1 };
      let totalW = 0;
      let maxH = 1;
      for (const child of node.children) {
        const b = measureCondition(child);
        totalW += b.width;
        if (b.height > maxH) maxH = b.height;
      }
      return { width: totalW, height: maxH };
    }

    case 'PARALLEL': {
      if (node.children.length === 0) return { width: 0, height: 1 };
      let maxW = 0;
      let totalH = 0;
      for (const child of node.children) {
        const b = measureCondition(child);
        if (b.width > maxW) maxW = b.width;
        totalH += b.height;
      }
      return { width: maxW, height: Math.max(1, totalH) };
    }
  }
}

function setHWire(grid: RungGrid, row: number, col: number): void {
  if (
    row < 0 ||
    row >= grid.rows ||
    col < 0 ||
    col >= grid.cols - 1
  ) {
    return;
  }
  const cellRow = grid.cells[row];
  const wireRow = grid.hWires[row];
  if (cellRow === undefined || wireRow === undefined) return;
  // 嚴格互斥：若該格已有元件則不寫入橫線
  if (cellRow[col] === null) {
    wireRow[col] = true;
  }
}

function setVWire(grid: RungGrid, row: number, col: number): void {
  if (
    row < 0 ||
    row >= grid.rows - 1 ||
    col < 1 ||
    col >= grid.cols
  ) {
    return;
  }
  const vRow = grid.vWires[row];
  if (vRow !== undefined) {
    vRow[col] = true;
  }
}

function fillHorizontalSpan(
  grid: RungGrid,
  row: number,
  fromCol: number,
  toColExclusive: number,
): void {
  for (let c = fromCol; c < toColExclusive; c += 1) {
    setHWire(grid, row, c);
  }
}

function placeCondition(
  grid: RungGrid,
  node: ConditionNode,
  startRow: number,
  startCol: number,
  endColExclusive: number,
): void {
  switch (node.type) {
    case 'CONTACT_NO':
    case 'CONTACT_NC':
    case 'CONTACT_PULSE_UP':
    case 'CONTACT_PULSE_DOWN':
    case 'INV': {
      const cellRow = grid.cells[startRow];
      const wireRow = grid.hWires[startRow];
      if (cellRow !== undefined && wireRow !== undefined) {
        const contactNode: ContactCellNode =
          node.type === 'INV'
            ? { type: 'INV' }
            : { type: node.type, operand: node.operand };
        cellRow[startCol] = { kind: 'CONTACT', node: contactNode };
        wireRow[startCol] = false;
      }
      fillHorizontalSpan(grid, startRow, startCol + 1, endColExclusive);
      return;
    }

    case 'CONTACT_CMP': {
      const cellRow = grid.cells[startRow];
      const wireRow = grid.hWires[startRow];
      if (cellRow !== undefined && wireRow !== undefined) {
        const cmpNode: ContactCellNode = {
          type: 'CONTACT_CMP',
          op: node.op,
          s1: node.s1,
          s2: node.s2,
          ...(node.is32Bit === true ? { is32Bit: true } : {}),
        };
        cellRow[startCol] = { kind: 'CONTACT', node: cmpNode };
        // 3 格比較接點佔用 startCol..startCol+2，延伸格不畫手動橫線（由跨欄渲染與網表連接）
        wireRow[startCol] = false;
        if (startCol + 1 < grid.cols - 1) wireRow[startCol + 1] = false;
        if (startCol + 2 < grid.cols - 1) wireRow[startCol + 2] = false;
      }
      fillHorizontalSpan(grid, startRow, startCol + 3, endColExclusive);
      return;
    }

    case 'SERIES': {
      if (node.children.length === 0) {
        fillHorizontalSpan(grid, startRow, startCol, endColExclusive);
        return;
      }
      let curCol = startCol;
      for (let i = 0; i < node.children.length; i += 1) {
        const child = node.children[i];
        if (child === undefined) continue;
        const box = measureCondition(child);
        const childEnd =
          i === node.children.length - 1 ? endColExclusive : curCol + box.width;
        placeCondition(grid, child, startRow, curCol, childEnd);
        curCol = childEnd;
      }
      return;
    }

    case 'PARALLEL': {
      if (node.children.length === 0) {
        fillHorizontalSpan(grid, startRow, startCol, endColExclusive);
        return;
      }
      const branchRows: number[] = [];
      let curRow = startRow;
      for (const child of node.children) {
        const box = measureCondition(child);
        branchRows.push(curRow);
        placeCondition(grid, child, curRow, startCol, endColExclusive);
        curRow += box.height;
      }

      const firstRow = branchRows[0];
      const lastRow = branchRows[branchRows.length - 1];
      if (firstRow !== undefined && lastRow !== undefined && lastRow > firstRow) {
        for (let r = firstRow; r < lastRow; r += 1) {
          // startCol === 0 時直接接於左母線，無須重複畫左側縱線
          if (startCol > 0) {
            setVWire(grid, r, startCol);
          }
          setVWire(grid, r, endColExclusive);
        }
      }
      return;
    }
  }
}

function layoutRung(rung: LadderRung, minCols: number): RungGrid {
  // 獨立 [RET] 步進結束階梯
  if (rung.isRet === true) {
    const grid = createEmptyRungGrid(rung.rungIndex, 1, minCols, rung.comment);
    grid.cells[0]![0] = { kind: 'RET' };
    return grid;
  }

  const hasStlHeader = rung.stlState !== undefined;
  // [STL][Sx] 佔用左邊 col 0..1 兩格，後續接點與步進副母線由 col 2 開始
  const baseCol = hasStlHeader ? 2 : 0;

  const trunkBox =
    rung.condition !== null ? measureCondition(rung.condition) : { width: 0, height: 1 };

  const branchBoxes = rung.outputs.map((branch) =>
    branch.condition !== undefined
      ? measureCondition(branch.condition)
      : { width: 0, height: 1 },
  );
  const branchOutputSpans = rung.outputs.map((branch) => getOutputSpan(branch.output));
  const maxOutputSpan = branchOutputSpans.reduce((acc, span) => Math.max(acc, span), 1);

  const hasAnyBranchCondition = rung.outputs.some((b) => b.condition !== undefined);
  const maxBranchTotalWidth = rung.outputs.reduce((acc, _b, i) => {
    const condW = branchBoxes[i]?.width ?? 0;
    const outSpan = branchOutputSpans[i] ?? 1;
    return Math.max(acc, condW + outSpan);
  }, maxOutputSpan);
  const totalBranchHeight = Math.max(
    1,
    branchBoxes.reduce((acc, b) => acc + b.height, 0),
  );

  // 計算所需欄數（計入 [STL][Sx] 2 欄與右側多詞元輸出 1~3 欄；超出預設 12 欄自動擴欄）
  const requiredCols = hasAnyBranchCondition
    ? baseCol + trunkBox.width + maxBranchTotalWidth
    : baseCol + trunkBox.width + maxOutputSpan;
  const cols = Math.max(minCols, requiredCols);
  const rows = Math.max(trunkBox.height, totalBranchHeight);
  const outCol = cols - 1;

  const grid = createEmptyRungGrid(rung.rungIndex, rows, cols, rung.comment);

  if (hasStlHeader && rung.stlState !== undefined) {
    grid.cells[0]![0] = { kind: 'STL', operand: rung.stlState };
    grid.hWires[0]![0] = false;
    if (cols > 1) {
      grid.hWires[0]![1] = false;
    }
  }

  if (rung.outputs.length === 0) {
    if (rung.condition !== null) {
      placeCondition(grid, rung.condition, 0, baseCol, baseCol + trunkBox.width);
    }
    return grid;
  }

  // GX Works2 右對齊多線圈排版：主幹就近閉合併聯縱線，並於所有多欄輸出最左側 fanoutCol 垂直扇出
  if (!hasAnyBranchCondition) {
    if (rung.condition !== null) {
      placeCondition(grid, rung.condition, 0, baseCol, baseCol + trunkBox.width);
      fillHorizontalSpan(grid, 0, baseCol + trunkBox.width, outCol);
    } else {
      fillHorizontalSpan(grid, 0, baseCol, outCol);
    }

    const fanoutCol = Math.max(baseCol, cols - maxOutputSpan);
    for (let i = 0; i < rung.outputs.length; i += 1) {
      const branch = rung.outputs[i];
      if (branch === undefined) continue;
      const cellRow = grid.cells[i];
      if (cellRow !== undefined) {
        cellRow[outCol] = { kind: 'OUTPUT', node: { ...branch.output } };
      }
      if (i > 0) {
        setVWire(grid, i - 1, fanoutCol);
        if (fanoutCol < outCol) {
          fillHorizontalSpan(grid, i, fanoutCol, outCol);
        }
      }
    }
    return grid;
  }

  // 含獨立分支條件之多輸出排版（分支條件於 splitCol + box.width 就近閉合，絕不侵佔右側多欄輸出區）
  const splitCol = baseCol + trunkBox.width;
  if (rung.condition !== null) {
    placeCondition(grid, rung.condition, 0, baseCol, splitCol);
  }

  const branchStartRows: number[] = [];
  let curRow = 0;
  for (let i = 0; i < rung.outputs.length; i += 1) {
    const branch = rung.outputs[i];
    const box = branchBoxes[i];
    if (branch === undefined || box === undefined) continue;

    branchStartRows.push(curRow);
    if (branch.condition !== undefined) {
      const condEndCol = splitCol + box.width;
      placeCondition(grid, branch.condition, curRow, splitCol, condEndCol);
      fillHorizontalSpan(grid, curRow, condEndCol, outCol);
    } else {
      fillHorizontalSpan(grid, curRow, splitCol, outCol);
    }

    const cellRow = grid.cells[curRow];
    if (cellRow !== undefined) {
      cellRow[outCol] = { kind: 'OUTPUT', node: { ...branch.output } };
    }
    curRow += box.height;
  }

  const firstBranchRow = branchStartRows[0];
  const lastBranchRow = branchStartRows[branchStartRows.length - 1];
  if (
    splitCol > 0 &&
    firstBranchRow !== undefined &&
    lastBranchRow !== undefined &&
    lastBranchRow > firstBranchRow
  ) {
    for (let r = firstBranchRow; r < lastBranchRow; r += 1) {
      setVWire(grid, r, splitCol);
    }
  }

  return grid;
}

/**
 * 將標準 LadderProgram AST 自動排版為無重疊、符合 GX Works2 習慣之 2D 柵格程式。
 */
export function astToGrid(
  program: LadderProgram,
  minCols = DEFAULT_GRID_COLS,
): LadderGridProgram {
  return {
    rungs: program.rungs.map((rung) => layoutRung(rung, minCols)),
  };
}
