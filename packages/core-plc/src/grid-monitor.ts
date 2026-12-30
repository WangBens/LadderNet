import {
  getTimerSpec,
  HSC_COUNTERS,
  parseDeviceAddress,
  toInt16,
  toInt32,
} from './devices.js';
import {
  getContactSpan,
  type ContactCellNode,
  type GridPowerFlow,
  type LadderGridProgram,
  type RungGrid,
  type RungPowerFlow,
} from './grid-types.js';
import type { CmpOperator, OutputNode, PlcMemory } from './types.js';

const LEFT_RAIL_ID = -1;

class MonitorUnionFind {
  private readonly parent = new Map<number, number>();

  public find(x: number): number {
    let cur = x;
    while (this.parent.has(cur) && this.parent.get(cur) !== cur) {
      cur = this.parent.get(cur)!;
    }
    let walk = x;
    while (walk !== cur) {
      const next = this.parent.get(walk)!;
      this.parent.set(walk, cur);
      walk = next;
    }
    if (!this.parent.has(cur)) this.parent.set(cur, cur);
    return cur;
  }

  public union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      if (ra < rb) this.parent.set(rb, ra);
      else this.parent.set(ra, rb);
    }
  }
}

function readBit(mem: PlcMemory, operand: string): boolean {
  const parsed = parseDeviceAddress(operand);
  if (parsed === null) return false;
  switch (parsed.family) {
    case 'X':
      return Boolean(mem.X[parsed.normalized]);
    case 'Y':
      return Boolean(mem.Y[parsed.normalized]);
    case 'M':
      return Boolean(mem.M[parsed.value]);
    case 'S':
      return Boolean(mem.S[parsed.value]);
    case 'T':
      return Boolean(mem.T[parsed.value]?.done);
    case 'C':
      return Boolean(mem.C[parsed.value]?.done);
    case 'D':
    case 'Z':
      return false;
  }
}

function readWordFromMem(mem: PlcMemory, raw: string, is32Bit: boolean): number {
  const upper = raw.trim().toUpperCase();
  const hMatch = /^H([0-9A-F]+)$/.exec(upper);
  if (hMatch && hMatch[1] !== undefined) {
    const val = Number.parseInt(hMatch[1], 16);
    return is32Bit ? toInt32(val) : toInt16(val);
  }
  const kMatch = /^K?(-?[0-9]+)$/.exec(upper);
  if (kMatch && kMatch[1] !== undefined) {
    const val = Number.parseInt(kMatch[1], 10);
    return is32Bit ? toInt32(val) : toInt16(val);
  }
  const parsed = parseDeviceAddress(upper);
  if (parsed === null) return 0;
  switch (parsed.family) {
    case 'D': {
      if (is32Bit) {
        const low = (mem.D[parsed.value] ?? 0) & 0xffff;
        const high = (mem.D[parsed.value + 1] ?? 0) & 0xffff;
        return (low | (high << 16)) | 0;
      }
      return toInt16(mem.D[parsed.value] ?? 0);
    }
    case 'Z':
      return toInt16(mem.Z?.[parsed.value] ?? 0);
    case 'C': {
      const acc = mem.C[parsed.value]?.acc ?? 0;
      return is32Bit || HSC_COUNTERS.has(parsed.value) ? toInt32(acc) : toInt16(acc);
    }
    case 'T': {
      const t = mem.T[parsed.value];
      if (t === undefined) return 0;
      const ticks = Math.floor(t.accMs / getTimerSpec(parsed.value).unitMs);
      return is32Bit ? toInt32(ticks) : toInt16(ticks);
    }
    default:
      return 0;
  }
}

function evaluateContactCmp(
  mem: PlcMemory,
  op: CmpOperator,
  s1: string,
  s2: string,
  is32Bit: boolean,
): boolean {
  const v1 = readWordFromMem(mem, s1, is32Bit);
  const v2 = readWordFromMem(mem, s2, is32Bit);
  switch (op) {
    case '=':
      return v1 === v2;
    case '<>':
      return v1 !== v2;
    case '>':
      return v1 > v2;
    case '>=':
      return v1 >= v2;
    case '<':
      return v1 < v2;
    case '<=':
      return v1 <= v2;
  }
}

function isOutputActiveInMemory(mem: PlcMemory, output: OutputNode): boolean {
  switch (output.type) {
    case 'COIL_OUT':
    case 'COIL_SET':
    case 'COIL_PLS':
    case 'COIL_PLF':
    case 'COIL_ALTP':
    case 'COIL_TMR':
    case 'COIL_CNT':
      return readBit(mem, output.operand);
    case 'COIL_RST':
    case 'COIL_ZRST':
    case 'COIL_CMP':
    case 'COIL_MOV':
    case 'COIL_MATH':
    case 'COIL_INC':
    case 'COIL_POS':
    case 'COIL_DSW':
    case 'COIL_ADPRW':
      return false;
  }
}

function createBlankRungFlow(rows: number, cols: number): RungPowerFlow {
  return {
    energizedJunctions: Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => false),
    ),
    energizedHWires: Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => false),
    ),
    energizedVWires: Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => false),
    ),
    energizedCells: Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => false),
    ),
  };
}

function evaluateRungPowerFlow(
  rung: RungGrid,
  mem: PlcMemory,
  inheritedStlState: string | null,
): { flow: RungPowerFlow; nextStlState: string | null } {
  const { rows, cols, cells, hWires, vWires } = rung;
  const outCol = cols - 1;
  const flow = createBlankRungFlow(rows, cols);

  const headSym = cells[0]?.[0] ?? null;
  if (headSym?.kind === 'RET') {
    return { flow, nextStlState: null };
  }

  const isStlHeader = headSym?.kind === 'STL';
  const effectiveStlState = isStlHeader ? headSym.operand : inheritedStlState;
  const railLive =
    effectiveStlState === null ? true : readBit(mem, effectiveStlState);

  if (isStlHeader) {
    flow.energizedCells[0]![0] = railLive;
    if (cols > 1) {
      flow.energizedCells[0]![1] = railLive;
    }
  }

  // 非活躍 STL 區間內全部元件、橫線、縱線與線圈維持熄滅，避免與活躍區間之同名 OUT 視覺混淆
  if (!railLive) {
    return { flow, nextStlState: effectiveStlState };
  }

  // [STL][Sx] 佔用左邊 col 0..1 兩格，步進副母線交點位於 col 2
  const startCol = isStlHeader ? 2 : 0;
  const uf = new MonitorUnionFind();
  uf.find(LEFT_RAIL_ID);

  if (isStlHeader) {
    uf.union(LEFT_RAIL_ID, Math.min(2, outCol)); // (0, 2) 步進副母線起點
  }

  for (let r = 0; r < rows; r += 1) {
    if (!isStlHeader) {
      const c0 = cells[r]?.[0] ?? null;
      const hw0 = hWires[r]?.[0] ?? false;
      if (c0 !== null || hw0) {
        uf.union(LEFT_RAIL_ID, r * cols);
      }
    }
    for (let c = startCol; c < outCol; c += 1) {
      if (cells[r]?.[c] === null && hWires[r]?.[c] === true) {
        uf.union(r * cols + c, r * cols + c + 1);
      }
    }
    if (r < rows - 1) {
      for (let c = 1; c < cols; c += 1) {
        if (vWires[r]?.[c] === true) {
          uf.union(r * cols + c, (r + 1) * cols + c);
        }
      }
    }
  }

  interface EvalEdge {
    u: number;
    v: number;
    row: number;
    col: number;
    node: ContactCellNode;
  }

  const allNets = new Set<number>([LEFT_RAIL_ID]);
  const outEdges = new Map<number, EvalEdge[]>();
  const inDeg = new Map<number, number>();

  for (let r = 0; r < rows; r += 1) {
    for (let c = startCol; c < outCol; c += 1) {
      const sym = cells[r]?.[c];
      if (sym?.kind === 'CONTACT') {
        const span = getContactSpan(sym.node);
        const endCol = Math.min(outCol, c + span);
        const u = uf.find(r * cols + c);
        const v = uf.find(r * cols + endCol);
        allNets.add(u);
        allNets.add(v);
        const edge: EvalEdge = { u, v, row: r, col: c, node: sym.node };
        const list = outEdges.get(u) ?? [];
        list.push(edge);
        outEdges.set(u, list);
        inDeg.set(v, (inDeg.get(v) ?? 0) + 1);
        if (!inDeg.has(u)) inDeg.set(u, 0);
      }
    }
  }

  // 標記結構上自左母線／步進副母線可達的節點，避免孤立懸空的 INV 憑空亮起
  const structurallyReachable = new Set<number>([LEFT_RAIL_ID]);
  const rQueue: number[] = [LEFT_RAIL_ID];
  for (let i = 0; i < rQueue.length; i += 1) {
    const cur = rQueue[i]!;
    for (const e of outEdges.get(cur) ?? []) {
      if (!structurallyReachable.has(e.v)) {
        structurallyReachable.add(e.v);
        rQueue.push(e.v);
      }
    }
  }

  // 拓樸排序（Kahn 演算法）以嚴格由左至右推算導通狀態，正確支援 INV（輸入 false -> 輸出 true）
  const netLive = new Map<number, boolean>();
  netLive.set(LEFT_RAIL_ID, true);

  const topoQueue: number[] = [];
  for (const n of allNets) {
    if ((inDeg.get(n) ?? 0) === 0) {
      topoQueue.push(n);
    }
  }

  for (let i = 0; i < topoQueue.length; i += 1) {
    const u = topoQueue[i]!;
    const uLive = netLive.get(u) === true;
    const uReachable = structurallyReachable.has(u);

    for (const e of outEdges.get(u) ?? []) {
      let edgeConducts = false;
      if (e.node.type === 'INV') {
        edgeConducts = uReachable && !uLive;
      } else if (e.node.type === 'CONTACT_CMP') {
        edgeConducts =
          uLive &&
          evaluateContactCmp(
            mem,
            e.node.op,
            e.node.s1,
            e.node.s2,
            e.node.is32Bit === true,
          );
      } else if (e.node.type === 'CONTACT_NO') {
        edgeConducts = uLive && readBit(mem, e.node.operand);
      } else if (e.node.type === 'CONTACT_NC') {
        edgeConducts = uLive && !readBit(mem, e.node.operand);
      } else {
        edgeConducts = uLive && readBit(mem, e.node.operand);
      }

      if (edgeConducts) {
        netLive.set(e.v, true);
        const span = getContactSpan(e.node);
        for (let dc = 0; dc < span && e.col + dc < outCol; dc += 1) {
          flow.energizedCells[e.row]![e.col + dc] = true;
        }
      }

      const nextDeg = (inDeg.get(e.v) ?? 1) - 1;
      inDeg.set(e.v, nextDeg);
      if (nextDeg === 0) {
        topoQueue.push(e.v);
      }
    }
  }

  // Pass 1：先回填全部列的交點導通狀態（避免讀取尚未計算之 r + 1 列）
  for (let r = 0; r < rows; r += 1) {
    for (let j = 0; j < cols; j += 1) {
      const net = uf.find(r * cols + j);
      flow.energizedJunctions[r]![j] = netLive.get(net) === true;
    }
  }

  // Pass 2：回填橫線、縱線與輸出線圈之即時導通狀態
  for (let r = 0; r < rows; r += 1) {
    for (let c = startCol; c < outCol; c += 1) {
      if (cells[r]?.[c] === null && hWires[r]?.[c] === true) {
        flow.energizedHWires[r]![c] =
          flow.energizedJunctions[r]![c] === true &&
          flow.energizedJunctions[r]![c + 1] === true;
      }
    }

    if (r < rows - 1) {
      for (let c = 1; c < cols; c += 1) {
        if (vWires[r]?.[c] === true) {
          flow.energizedVWires[r]![c] =
            flow.energizedJunctions[r]![c] === true &&
            flow.energizedJunctions[r + 1]![c] === true;
        }
      }
    }

    const outSym = cells[r]?.[outCol];
    if (outSym?.kind === 'OUTPUT') {
      const driven = flow.energizedJunctions[r]![outCol] === true;
      const activeMem = isOutputActiveInMemory(mem, outSym.node);
      flow.energizedCells[r]![outCol] = driven || activeMem;
    }
  }

  return { flow, nextStlState: effectiveStlState };
}

/**
 * 依據 PLC 即時記憶體快照，依拓樸順序計算 2D 柵格內每一條橫線、縱線、接點、STL 步進區間與線圈的即時導通狀態。
 * 若傳入 dirtyRungIndices，對尚未 F4 轉換之灰底 Rung 暫停電力流高亮，避免與執行中 VM 狀態錯位。
 */
export function evaluateGridPowerFlow(
  grid: LadderGridProgram,
  memory: PlcMemory | null,
  dirtyRungIndices?: ReadonlySet<number>,
): GridPowerFlow {
  const isUnpowered =
    memory === null || memory.powered === false || memory.M[8000] === false;
  let activeStlState: string | null = null;
  const rungs: RungPowerFlow[] = [];

  for (let idx = 0; idx < grid.rungs.length; idx += 1) {
    const rung = grid.rungs[idx]!;
    const headSym = rung.cells[0]?.[0] ?? null;

    if (isUnpowered || dirtyRungIndices?.has(idx)) {
      // 即使該列暫停高亮或 PLC 斷電，仍同步追蹤 STL/RET 邊界以免影響後續階梯狀態歸屬
      if (headSym?.kind === 'RET') activeStlState = null;
      else if (headSym?.kind === 'STL') activeStlState = headSym.operand;
      rungs.push(createBlankRungFlow(rung.rows, rung.cols));
      continue;
    }

    const res = evaluateRungPowerFlow(rung, memory, activeStlState);
    activeStlState = res.nextStlState;
    rungs.push(res.flow);
  }

  return { rungs };
}
