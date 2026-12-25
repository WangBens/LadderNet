import { parseDeviceAddress } from './devices.js';
import type {
  ContactCellNode,
  GridPowerFlow,
  LadderGridProgram,
  RungGrid,
  RungPowerFlow,
} from './grid-types.js';
import type { OutputNode, PlcMemory } from './types.js';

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
      return false;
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

function evaluateRungPowerFlow(rung: RungGrid, mem: PlcMemory): RungPowerFlow {
  const { rows, cols, cells, hWires, vWires } = rung;
  const outCol = cols - 1;
  const flow = createBlankRungFlow(rows, cols);

  const uf = new MonitorUnionFind();
  uf.find(LEFT_RAIL_ID);

  for (let r = 0; r < rows; r += 1) {
    const c0 = cells[r]?.[0] ?? null;
    const hw0 = hWires[r]?.[0] ?? false;
    if (c0 !== null || hw0) {
      uf.union(LEFT_RAIL_ID, r * cols);
    }
    for (let c = 0; c < outCol; c += 1) {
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

  const edges: EvalEdge[] = [];
  const allNets = new Set<number>([LEFT_RAIL_ID]);
  const outEdges = new Map<number, EvalEdge[]>();
  const inDeg = new Map<number, number>();

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < outCol; c += 1) {
      const sym = cells[r]?.[c];
      if (sym?.kind === 'CONTACT') {
        const u = uf.find(r * cols + c);
        const v = uf.find(r * cols + c + 1);
        allNets.add(u);
        allNets.add(v);
        const edge: EvalEdge = { u, v, row: r, col: c, node: sym.node };
        edges.push(edge);
        const list = outEdges.get(u) ?? [];
        list.push(edge);
        outEdges.set(u, list);
        inDeg.set(v, (inDeg.get(v) ?? 0) + 1);
        if (!inDeg.has(u)) inDeg.set(u, 0);
      }
    }
  }

  // 標記結構上自左母線可達的節點，避免孤立懸空的 INV 憑空亮起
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
      } else if (e.node.type === 'CONTACT_NO') {
        edgeConducts = uLive && readBit(mem, e.node.operand);
      } else if (e.node.type === 'CONTACT_NC') {
        edgeConducts = uLive && !readBit(mem, e.node.operand);
      } else {
        // 脈波接點於監控顯示時反映左端有電且元件目前為 ON（單週期亮閃）
        edgeConducts = uLive && readBit(mem, e.node.operand);
      }

      if (edgeConducts) {
        netLive.set(e.v, true);
        flow.energizedCells[e.row]![e.col] = true;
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
    for (let c = 0; c < outCol; c += 1) {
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

  return flow;
}

/**
 * 依據 PLC 即時記憶體快照，依拓樸順序計算 2D 柵格內每一條橫線、縱線、接點與線圈的即時導通狀態。
 * 若傳入 dirtyRungIndices，對尚未 F4 轉換之灰底 Rung 暫停電力流高亮，避免與執行中 VM 狀態錯位。
 */
export function evaluateGridPowerFlow(
  grid: LadderGridProgram,
  memory: PlcMemory | null,
  dirtyRungIndices?: ReadonlySet<number>,
): GridPowerFlow {
  return {
    rungs: grid.rungs.map((rung, idx) => {
      if (memory === null || dirtyRungIndices?.has(idx)) {
        return createBlankRungFlow(rung.rows, rung.cols);
      }
      return evaluateRungPowerFlow(rung, memory);
    }),
  };
}
