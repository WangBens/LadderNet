import { compileLadderToDsl } from './compiler.js';
import {
  assertCmpSourceOperand,
  assertDswBlockOperand,
  assertReadableBitOperand,
  assertTimerPresetOperand,
  assertValidPreset,
  assertWordDestOperand,
  assertWordSourceOperand,
  assertWritableCoilOperand,
  expandCmpDestinations,
  expandZrstRange,
  resolvePositioningAxis,
} from './devices.js';
import {
  getContactSpan,
  getOutputSpan,
  type ContactCellNode,
  type GridCompileError,
  type GridCompileResult,
  type LadderGridProgram,
  type RungGrid,
} from './grid-types.js';
import {
  CompileError,
  InvalidAddressError,
  type ConditionNode,
  type LadderRung,
  type OutputBranch,
  type OutputNode,
} from './types.js';

class UnionFind {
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
    if (!this.parent.has(cur)) {
      this.parent.set(cur, cur);
    }
    return cur;
  }

  public union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      // 保留較小編號作為代表（確保 LEFT_RAIL = -1 永遠為根）
      if (ra < rb) {
        this.parent.set(rb, ra);
      } else {
        this.parent.set(ra, rb);
      }
    }
  }
}

interface ContactEdge {
  id: number;
  u: number;
  v: number;
  row: number;
  col: number;
  ast: ConditionNode;
}

interface OutputTerminal {
  row: number;
  col: number;
  net: number;
  output: OutputNode;
}

const LEFT_RAIL_ID = -1;

function junctionKey(r: number, j: number, cols: number): number {
  return r * cols + j;
}

function validateContactNode(
  node: ContactCellNode,
  rungIndex: number,
  row: number,
  col: number,
  errors: GridCompileError[],
): ConditionNode | null {
  if (node.type === 'INV') {
    return { type: 'INV' };
  }
  if (node.type === 'CONTACT_CMP') {
    try {
      const is32 = node.is32Bit === true;
      const opLabel = `${is32 ? 'D' : ''}${node.op}`;
      const s1 = assertWordSourceOperand(node.s1, is32, opLabel, rungIndex);
      const s2 = assertWordSourceOperand(node.s2, is32, opLabel, rungIndex);
      return {
        type: 'CONTACT_CMP',
        op: node.op,
        s1: s1.normalized,
        s2: s2.normalized,
        ...(is32 ? { is32Bit: true } : {}),
      };
    } catch (err) {
      errors.push({
        rungIndex,
        row,
        col,
        code: err instanceof InvalidAddressError ? 'INVALID_ADDRESS' : 'INVALID_PARAM',
        message: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }
  try {
    const parsed = assertReadableBitOperand(node.operand, rungIndex);
    return { type: node.type, operand: parsed.normalized };
  } catch (err) {
    errors.push({
      rungIndex,
      row,
      col,
      code: 'INVALID_ADDRESS',
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

function validateOutputNode(
  node: OutputNode,
  rungIndex: number,
  row: number,
  col: number,
  errors: GridCompileError[],
): OutputNode | null {
  try {
    switch (node.type) {
      case 'COIL_OUT': {
        const t = assertWritableCoilOperand(node.operand, ['Y', 'M', 'S'], 'OUT', rungIndex);
        return { type: 'COIL_OUT', operand: t.normalized };
      }
      case 'COIL_SET': {
        const t = assertWritableCoilOperand(node.operand, ['Y', 'M', 'S'], 'SET', rungIndex);
        return { type: 'COIL_SET', operand: t.normalized };
      }
      case 'COIL_RST': {
        const t = assertWritableCoilOperand(
          node.operand,
          ['Y', 'M', 'S', 'T', 'C', 'D', 'Z'],
          'RST',
          rungIndex,
        );
        return { type: 'COIL_RST', operand: t.normalized };
      }
      case 'COIL_PLS': {
        const t = assertWritableCoilOperand(node.operand, ['Y', 'M'], 'PLS', rungIndex);
        return { type: 'COIL_PLS', operand: t.normalized };
      }
      case 'COIL_PLF': {
        const t = assertWritableCoilOperand(node.operand, ['Y', 'M'], 'PLF', rungIndex);
        return { type: 'COIL_PLF', operand: t.normalized };
      }
      case 'COIL_ALTP': {
        const t = assertWritableCoilOperand(node.operand, ['Y', 'M', 'S'], 'ALTP', rungIndex);
        return { type: 'COIL_ALTP', operand: t.normalized };
      }
      case 'COIL_TMR': {
        const t = assertWritableCoilOperand(node.operand, ['T'], 'TMR', rungIndex);
        if (node.presetOperand !== undefined) {
          const reg = assertTimerPresetOperand(node.presetOperand, rungIndex);
          return {
            type: 'COIL_TMR',
            operand: t.normalized,
            preset: 0,
            presetOperand: reg.normalized,
          };
        }
        const k = assertValidPreset(node.preset, 'TMR', rungIndex);
        return { type: 'COIL_TMR', operand: t.normalized, preset: k };
      }
      case 'COIL_CNT': {
        const t = assertWritableCoilOperand(node.operand, ['C'], 'CNT', rungIndex);
        const k = assertValidPreset(node.preset, 'CNT', rungIndex, t.value);
        return { type: 'COIL_CNT', operand: t.normalized, preset: k };
      }
      case 'COIL_ZRST': {
        const expanded = expandZrstRange(node.start, node.end, rungIndex);
        const first = expanded[0]!;
        const last = expanded[expanded.length - 1]!;
        return { type: 'COIL_ZRST', start: first.normalized, end: last.normalized };
      }
      case 'COIL_CMP': {
        const s1 = assertCmpSourceOperand(node.s1, rungIndex);
        const s2 = assertCmpSourceOperand(node.s2, rungIndex);
        const [dest0] = expandCmpDestinations(node.dest, rungIndex);
        return {
          type: 'COIL_CMP',
          s1: s1.normalized,
          s2: s2.normalized,
          dest: dest0.normalized,
        };
      }
      case 'COIL_MOV': {
        const is32 = node.is32Bit === true;
        const pulse = node.pulse === true;
        const opName = `${is32 ? 'D' : ''}MOV${pulse ? 'P' : ''}`;
        const s = assertWordSourceOperand(node.s, is32, opName, rungIndex);
        const d = assertWordDestOperand(node.d, is32 ? 2 : 1, opName, rungIndex);
        return {
          type: 'COIL_MOV',
          ...(is32 ? { is32Bit: true } : {}),
          ...(pulse ? { pulse: true } : {}),
          s: s.normalized,
          d: d.normalized,
        };
      }
      case 'COIL_MATH': {
        const is32 = node.is32Bit === true;
        const pulse = node.pulse === true;
        const opName = `${is32 ? 'D' : ''}${node.op}${pulse ? 'P' : ''}`;
        const s1 = assertWordSourceOperand(node.s1, is32, opName, rungIndex);
        const s2 = assertWordSourceOperand(node.s2, is32, opName, rungIndex);
        const wordsNeeded: 1 | 2 | 4 =
          node.op === 'MUL' || node.op === 'DIV'
            ? is32
              ? 4
              : 2
            : is32
              ? 2
              : 1;
        const d = assertWordDestOperand(node.d, wordsNeeded, opName, rungIndex);
        return {
          type: 'COIL_MATH',
          op: node.op,
          ...(is32 ? { is32Bit: true } : {}),
          ...(pulse ? { pulse: true } : {}),
          s1: s1.normalized,
          s2: s2.normalized,
          d: d.normalized,
        };
      }
      case 'COIL_INC': {
        const is32 = node.is32Bit === true;
        const pulse = node.pulse === true;
        const opName = `${is32 ? 'D' : ''}${node.op}${pulse ? 'P' : ''}`;
        const d = assertWordDestOperand(node.operand, is32 ? 2 : 1, opName, rungIndex);
        return {
          type: 'COIL_INC',
          op: node.op,
          ...(is32 ? { is32Bit: true } : {}),
          ...(pulse ? { pulse: true } : {}),
          operand: d.normalized,
        };
      }
      case 'COIL_POS': {
        if (node.mode === 'DZRN') {
          const s1 = assertWordSourceOperand(node.s1, true, 'DZRN', rungIndex);
          const s2 = assertWordSourceOperand(node.s2, true, 'DZRN', rungIndex);
          const dog = assertReadableBitOperand(node.dogIn, rungIndex);
          const { device: pulseDev } = resolvePositioningAxis(
            node.pulseOut,
            'DZRN',
            rungIndex,
          );
          return {
            type: 'COIL_POS',
            mode: 'DZRN',
            s1: s1.normalized,
            s2: s2.normalized,
            dogIn: dog.normalized,
            pulseOut: pulseDev.normalized,
          };
        }
        const s1 = assertWordSourceOperand(node.s1, true, node.mode, rungIndex);
        const s2 = assertWordSourceOperand(node.s2, true, node.mode, rungIndex);
        const { device: pulseDev } = resolvePositioningAxis(
          node.pulseOut,
          node.mode,
          rungIndex,
        );
        const dirDev = assertWritableCoilOperand(node.dirOut, ['Y'], node.mode, rungIndex);
        return {
          type: 'COIL_POS',
          mode: node.mode,
          s1: s1.normalized,
          s2: s2.normalized,
          pulseOut: pulseDev.normalized,
          dirOut: dirDev.normalized,
        };
      }
      case 'COIL_DSW': {
        const inStart = assertDswBlockOperand(node.inputStart, 'X', rungIndex);
        const strobeStart = assertDswBlockOperand(node.strobeStart, 'Y', rungIndex);
        const groups = node.groups === 2 ? 2 : 1;
        const dest = assertWordDestOperand(node.dest, groups === 2 ? 2 : 1, 'DSW', rungIndex);
        return {
          type: 'COIL_DSW',
          inputStart: inStart.normalized,
          strobeStart: strobeStart.normalized,
          dest: dest.normalized,
          groups,
        };
      }
      case 'COIL_ADPRW': {
        const station = assertWordSourceOperand(node.station, false, 'ADPRW', rungIndex);
        const funcCode = assertWordSourceOperand(node.funcCode, false, 'ADPRW', rungIndex);
        const modbusAddr = assertWordSourceOperand(node.modbusAddr, false, 'ADPRW', rungIndex);
        const count = assertWordSourceOperand(node.count, false, 'ADPRW', rungIndex);
        const dest = assertWordDestOperand(node.dest, 1, 'ADPRW', rungIndex);
        return {
          type: 'COIL_ADPRW',
          station: station.normalized,
          funcCode: funcCode.normalized,
          modbusAddr: modbusAddr.normalized,
          count: count.normalized,
          dest: dest.normalized,
        };
      }
    }
  } catch (err) {
    errors.push({
      rungIndex,
      row,
      col,
      code: err instanceof InvalidAddressError ? 'INVALID_ADDRESS' : 'INVALID_PARAM',
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

function buildAdjacency(
  edges: ReadonlyArray<ContactEdge>,
): { fwd: Map<number, ContactEdge[]>; rev: Map<number, ContactEdge[]> } {
  const fwd = new Map<number, ContactEdge[]>();
  const rev = new Map<number, ContactEdge[]>();
  for (const e of edges) {
    const fl = fwd.get(e.u) ?? [];
    fl.push(e);
    fwd.set(e.u, fl);
    const rl = rev.get(e.v) ?? [];
    rl.push(e);
    rev.set(e.v, rl);
  }
  return { fwd, rev };
}

function bfsDirected(start: number, adj: Map<number, ContactEdge[]>, forward: boolean): Set<number> {
  const visited = new Set<number>([start]);
  const queue: number[] = [start];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const e of adj.get(cur) ?? []) {
      const next = forward ? e.v : e.u;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

function bfsUndirected(start: number, edges: ReadonlyArray<ContactEdge>): Set<number> {
  const adj = new Map<number, number[]>();
  for (const e of edges) {
    const a = adj.get(e.u) ?? [];
    a.push(e.v);
    adj.set(e.u, a);
    const b = adj.get(e.v) ?? [];
    b.push(e.u);
    adj.set(e.v, b);
  }
  const visited = new Set<number>([start]);
  const queue: number[] = [start];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  return visited;
}

function detectDirectedCycleEdges(edges: ReadonlyArray<ContactEdge>): ContactEdge[] {
  const nodes = new Set<number>();
  const inDeg = new Map<number, number>();
  const { fwd } = buildAdjacency(edges);

  for (const e of edges) {
    nodes.add(e.u);
    nodes.add(e.v);
    inDeg.set(e.v, (inDeg.get(e.v) ?? 0) + 1);
    if (!inDeg.has(e.u)) inDeg.set(e.u, 0);
  }

  const queue: number[] = [];
  for (const n of nodes) {
    if ((inDeg.get(n) ?? 0) === 0) {
      queue.push(n);
    }
  }

  let processed = 0;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    processed += 1;
    for (const e of fwd.get(cur) ?? []) {
      const deg = (inDeg.get(e.v) ?? 1) - 1;
      inDeg.set(e.v, deg);
      if (deg === 0) queue.push(e.v);
    }
  }

  if (processed === nodes.size) {
    return [];
  }
  return edges.filter((e) => (inDeg.get(e.u) ?? 0) > 0 && (inDeg.get(e.v) ?? 0) > 0);
}

/**
 * 萃取自 source 可達且能抵達 sink 的嚴格子 DAG 邊集合（確保嵌套多輸出不互擾）。
 */
function extractSubDag(
  edges: ReadonlyArray<ContactEdge>,
  source: number,
  sink: number,
): ContactEdge[] {
  if (source === sink) {
    return [];
  }
  const { fwd, rev } = buildAdjacency(edges);
  const fromSource = bfsDirected(source, fwd, true);
  const toSink = bfsDirected(sink, rev, false);
  return edges.filter((e) => fromSource.has(e.u) && toSink.has(e.v));
}

function computeDominators(
  edges: ReadonlyArray<ContactEdge>,
  root: number,
): Map<number, Set<number>> {
  const { fwd, rev } = buildAdjacency(edges);
  const reachable = bfsDirected(root, fwd, true);
  const dom = new Map<number, Set<number>>();

  for (const n of reachable) {
    dom.set(n, n === root ? new Set([root]) : new Set(reachable));
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const n of reachable) {
      if (n === root) continue;
      const preds = (rev.get(n) ?? [])
        .map((e) => e.u)
        .filter((u) => reachable.has(u));
      if (preds.length === 0) continue;

      const firstDom = dom.get(preds[0]!)!;
      const nextSet = new Set<number>();
      for (const candidate of firstDom) {
        if (preds.every((p) => dom.get(p)!.has(candidate))) {
          nextSet.add(candidate);
        }
      }
      nextSet.add(n);

      const current = dom.get(n)!;
      if (
        nextSet.size !== current.size ||
        [...nextSet].some((v) => !current.has(v))
      ) {
        dom.set(n, nextSet);
        changed = true;
      }
    }
  }
  return dom;
}

function mergeSeriesAst(a: ConditionNode, b: ConditionNode): ConditionNode {
  const children: ConditionNode[] = [];
  if (a.type === 'SERIES') children.push(...a.children);
  else children.push(a);
  if (b.type === 'SERIES') children.push(...b.children);
  else children.push(b);
  return { type: 'SERIES', children };
}

function mergeParallelAst(nodes: ReadonlyArray<ConditionNode>): ConditionNode {
  const children: ConditionNode[] = [];
  for (const n of nodes) {
    if (n.type === 'PARALLEL') children.push(...n.children);
    else children.push(n);
  }
  return { type: 'PARALLEL', children };
}

interface SpReduceResult {
  ok: boolean;
  condition: ConditionNode | null;
  irreducibleEdges: ContactEdge[];
}

/**
 * 2-Terminal Series-Parallel 圖約簡演算法（回傳標準 ConditionNode AST，若遇橋接拓樸即回報不可約簡之邊）。
 */
function reduceSeriesParallel(
  subEdges: ReadonlyArray<ContactEdge>,
  source: number,
  sink: number,
): SpReduceResult {
  if (source === sink) {
    return { ok: true, condition: null, irreducibleEdges: [] };
  }
  if (subEdges.length === 0) {
    return { ok: false, condition: null, irreducibleEdges: [] };
  }

  let working: ContactEdge[] = subEdges.map((e) => ({ ...e }));
  let nextEdgeId = 1_000_000;

  let changed = true;
  while (changed && working.length > 1) {
    changed = false;

    // 1. 並聯約簡：同 (u, v) 多條平行邊按最小列序合併為 PARALLEL
    const byPair = new Map<string, ContactEdge[]>();
    for (const e of working) {
      const k = `${e.u}->${e.v}`;
      const list = byPair.get(k) ?? [];
      list.push(e);
      byPair.set(k, list);
    }

    const afterParallel: ContactEdge[] = [];
    for (const group of byPair.values()) {
      if (group.length > 1) {
        group.sort((a, b) => a.row - b.row || a.col - b.col);
        const first = group[0]!;
        afterParallel.push({
          id: nextEdgeId++,
          u: first.u,
          v: first.v,
          row: first.row,
          col: first.col,
          ast: mergeParallelAst(group.map((g) => g.ast)),
        });
        changed = true;
      } else {
        afterParallel.push(group[0]!);
      }
    }
    working = afterParallel;
    if (working.length <= 1) break;

    // 2. 串聯約簡：內部節點 w (w !== source && w !== sink) 滿足 inDeg === 1 && outDeg === 1
    const inMap = new Map<number, ContactEdge[]>();
    const outMap = new Map<number, ContactEdge[]>();
    for (const e of working) {
      const il = inMap.get(e.v) ?? [];
      il.push(e);
      inMap.set(e.v, il);
      const ol = outMap.get(e.u) ?? [];
      ol.push(e);
      outMap.set(e.u, ol);
    }

    let mergedNode: number | null = null;
    for (const [node, inEdges] of inMap.entries()) {
      if (node === source || node === sink) continue;
      const outEdges = outMap.get(node);
      if (inEdges.length === 1 && outEdges !== undefined && outEdges.length === 1) {
        const e1 = inEdges[0]!;
        const e2 = outEdges[0]!;
        if (e1.id !== e2.id) {
          mergedNode = node;
          working = working.filter((e) => e.id !== e1.id && e.id !== e2.id);
          working.push({
            id: nextEdgeId++,
            u: e1.u,
            v: e2.v,
            row: Math.min(e1.row, e2.row),
            col: Math.min(e1.col, e2.col),
            ast: mergeSeriesAst(e1.ast, e2.ast),
          });
          changed = true;
          break;
        }
      }
    }
    if (mergedNode !== null) {
      continue;
    }
  }

  if (working.length === 1 && working[0]!.u === source && working[0]!.v === sink) {
    return { ok: true, condition: working[0]!.ast, irreducibleEdges: [] };
  }

  return { ok: false, condition: null, irreducibleEdges: working };
}

function compileSingleRungGrid(
  grid: RungGrid,
  errors: GridCompileError[],
): LadderRung | null {
  const { rungIndex, rows, cols, cells, hWires, vWires } = grid;
  const outCol = cols - 1;
  const beforeErrors = errors.length;

  // === 階段 1：欄位合法性與軟元件位址校驗 ===
  let hasAnyContent = false;
  let hasNonHeaderContent = false;
  let stlState: string | undefined;
  let isRetRung = false;

  const rawContacts: Array<{ row: number; col: number; span: number; ast: ConditionNode }> = [];
  const rawOutputs: Array<{ row: number; col: number; output: OutputNode }> = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const sym = cells[r]?.[c] ?? null;
      const hw = hWires[r]?.[c] ?? false;
      const vw = r < rows - 1 ? (vWires[r]?.[c] ?? false) : false;
      if (sym !== null || hw || vw) {
        hasAnyContent = true;
      }

      if (sym?.kind === 'RET') {
        if (r !== 0 || c !== 0) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'INVALID_STL_PLACEMENT',
            message: '步進結束指令 RET 必須獨立置於該階梯最左側 (0, 0)',
          });
          continue;
        }
        isRetRung = true;
        continue;
      }

      if (sym?.kind === 'STL') {
        if (r !== 0 || c !== 0) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'INVALID_STL_PLACEMENT',
            message: '步進狀態接點 STL 必須掛載於階梯左母線首位 (0, 0)',
          });
          continue;
        }
        try {
          const parsedStl = assertWritableCoilOperand(sym.operand, ['S'], 'STL', rungIndex);
          stlState = parsedStl.normalized;
        } catch (err) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'INVALID_ADDRESS',
            message: err instanceof Error ? err.message : String(err),
          });
        }
        continue;
      }

      // [STL][Sx] 佔用 (0, 0) 與 (0, 1) 兩格：col 1 不可放其他元件，且其橫線視為延伸格不誤判
      if (stlState !== undefined && r === 0 && c === 1) {
        if (sym !== null) {
          errors.push({
            rungIndex,
            row: 0,
            col: 1,
            code: 'INVALID_STL_PLACEMENT',
            message: `儲存格 (0, 1) 為雙欄步進指令 [STL ${stlState}] 延伸格，請由欄 2 起放置接點`,
          });
        }
        if (vw) {
          errors.push({
            rungIndex,
            row: 0,
            col: 1,
            code: 'INVALID_STL_PLACEMENT',
            message: `步進階梯 [STL ${stlState}] 的並列縱線須接於欄 2（[STL ${stlState}] 右側）`,
          });
        }
        continue;
      }

      if (sym !== null || hw || vw) {
        hasNonHeaderContent = true;
      }

      if (sym === null) continue;

      if (sym.kind === 'CONTACT') {
        const span = getContactSpan(sym.node);
        if (c >= outCol || c + span > outCol) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'INVALID_CELL_PLACEMENT',
            message: `接點不可放置於最右側輸出欄（col ${outCol}）或跨出接點區`,
          });
          continue;
        }
        if (hw) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'SHORTED_CONTACT',
            message: `儲存格 (${r}, ${c}) 同時包含接點與水平導線（接點被自身橫線短接）`,
          });
          continue;
        }
        let spanOverlap = false;
        for (let dc = 1; dc < span; dc += 1) {
          if (cells[r]?.[c + dc] !== null || hWires[r]?.[c + dc] === true) {
            errors.push({
              rungIndex,
              row: r,
              col: c + dc,
              code: 'INVALID_CELL_PLACEMENT',
              message: `儲存格 (${r}, ${c + dc}) 已被 ${span} 欄比較接點佔用，不可重疊元件或橫線`,
            });
            spanOverlap = true;
          }
        }
        if (spanOverlap) continue;
        const validated = validateContactNode(sym.node, rungIndex, r, c, errors);
        if (validated !== null) {
          rawContacts.push({ row: r, col: c, span, ast: validated });
        }
      } else {
        if (c !== outCol) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'INVALID_CELL_PLACEMENT',
            message: `輸出線圈／應用指令必須置於最右側輸出欄（col ${outCol}）`,
          });
          continue;
        }
        const validated = validateOutputNode(sym.node, rungIndex, r, c, errors);
        if (validated !== null) {
          rawOutputs.push({ row: r, col: c, output: validated });
        }
      }
    }
  }

  if (!hasAnyContent) {
    return null; // 完全空白 Rung 靜默跳過
  }

  if (errors.length > beforeErrors) {
    return null;
  }

  // 獨立 [RET] 階梯驗證
  if (isRetRung) {
    if (hasNonHeaderContent) {
      errors.push({
        rungIndex,
        row: 0,
        col: 1,
        code: 'INVALID_STL_PLACEMENT',
        message: 'RET 必須為獨立結束列，不可於同一階梯混放其他接點、導線或輸出線圈',
      });
      return null;
    }
    const retRung: LadderRung = {
      rungIndex,
      isRet: true,
      condition: null,
      outputs: [],
    };
    if (grid.comment !== undefined) retRung.comment = grid.comment;
    return retRung;
  }

  // 標題式 [STL Sx] 單獨開啟步進狀態區間（無其他接點／導線／輸出）
  if (stlState !== undefined && !hasNonHeaderContent) {
    const headerRung: LadderRung = {
      rungIndex,
      stlState,
      condition: null,
      outputs: [],
    };
    if (grid.comment !== undefined) headerRung.comment = grid.comment;
    return headerRung;
  }

  // 合併式 [STL Sx] 階梯：驗證 col 0–1（列 >= 1）不可偷塞元件或橫線繞過雙欄步進接點
  if (stlState !== undefined) {
    for (let r = 1; r < rows; r += 1) {
      for (let c = 0; c <= 1 && c < outCol; c += 1) {
        if (cells[r]?.[c] !== null || hWires[r]?.[c] === true) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'INVALID_STL_PLACEMENT',
            message: `步進階梯 [STL ${stlState}] 的並列條件須接於欄 2 步進副母線，不可於欄 0–1 繞過步進接點`,
          });
        }
      }
      if (r < rows - 1 && vWires[r]?.[1] === true) {
        errors.push({
          rungIndex,
          row: r,
          col: 1,
          code: 'INVALID_STL_PLACEMENT',
          message: `步進階梯 [STL ${stlState}] 的並列縱線須接於欄 2（[STL ${stlState}] 右側）`,
        });
      }
    }
    if (errors.length > beforeErrors) {
      return null;
    }
  }

  // 多欄輸出指令（2~5 欄）跨欄防重疊檢核：禁止同列接點（含 3 欄比較接點延伸格）落於 [cols - span .. cols - 2]
  for (const ro of rawOutputs) {
    const span = getOutputSpan(ro.output);
    if (span > 1) {
      const spanStart = Math.max(0, outCol - span + 1);
      for (const rc of rawContacts) {
        const rcEnd = rc.col + rc.span - 1;
        if (rc.row === ro.row && rcEnd >= spanStart && rc.col < outCol) {
          errors.push({
            rungIndex,
            row: rc.row,
            col: rc.col,
            code: 'INVALID_CELL_PLACEMENT',
            message: `儲存格 (${rc.row}, ${rc.col}) 已被右側 ${span} 欄輸出指令佔用，請移除重疊接點或擴增欄數`,
          });
        }
      }
    }
  }
  if (errors.length > beforeErrors) {
    return null;
  }

  if (rawOutputs.length === 0) {
    const anchor = rawContacts[0];
    errors.push({
      rungIndex,
      row: anchor?.row ?? 0,
      col: anchor?.col ?? outCol,
      code: 'MISSING_OUTPUT',
      message: `第 R${String(rungIndex).padStart(2, '0')} 階梯缺少輸出線圈或應用指令`,
    });
    return null;
  }

  // === 階段 2：Union-Find 合併等位導線節點 ===
  const uf = new UnionFind();
  uf.find(LEFT_RAIL_ID);
  const startCol = stlState !== undefined ? Math.min(2, outCol) : 0;

  if (stlState !== undefined) {
    // [STL][Sx] 佔用 col 0..1，其右端交點 (0, 2) 即為本階梯之步進副母線起點
    uf.union(LEFT_RAIL_ID, junctionKey(0, startCol, cols));
  }

  for (let r = 0; r < rows; r += 1) {
    if (stlState === undefined) {
      const c0 = cells[r]?.[0] ?? null;
      const hw0 = hWires[r]?.[0] ?? false;
      if (c0 !== null || hw0) {
        uf.union(LEFT_RAIL_ID, junctionKey(r, 0, cols));
      }
    }

    for (let c = startCol; c < outCol; c += 1) {
      const sym = cells[r]?.[c] ?? null;
      const hw = hWires[r]?.[c] ?? false;
      if (sym === null && hw) {
        uf.union(junctionKey(r, c, cols), junctionKey(r, c + 1, cols));
      }
    }

    if (r < rows - 1) {
      for (let c = 1; c < cols; c += 1) {
        if (vWires[r]?.[c] === true) {
          uf.union(junctionKey(r, c, cols), junctionKey(r + 1, c, cols));
        }
      }
    }
  }

  const contactEdges: ContactEdge[] = rawContacts.map((rc, idx) => ({
    id: idx,
    u: uf.find(junctionKey(rc.row, rc.col, cols)),
    v: uf.find(junctionKey(rc.row, rc.col + rc.span, cols)),
    row: rc.row,
    col: rc.col,
    ast: rc.ast,
  }));

  const outputTerminals: OutputTerminal[] = rawOutputs
    .sort((a, b) => a.row - b.row)
    .map((ro) => ({
      row: ro.row,
      col: ro.col,
      net: uf.find(junctionKey(ro.row, ro.col, cols)),
      output: ro.output,
    }));

  // === 階段 3：嚴格非法拓樸偵測 ===
  // 3a. 接點跨接短路（兩端落入同一等位導線網）
  for (const e of contactEdges) {
    if (e.u === e.v) {
      errors.push({
        rungIndex,
        row: e.row,
        col: e.col,
        code: 'SHORTED_CONTACT',
        message: `儲存格 (${e.row}, ${e.col}) 的接點兩端被導線直接短接`,
      });
    }
  }

  // 3b. 有向回頭線環路檢查
  const cycleEdges = detectDirectedCycleEdges(contactEdges);
  for (const ce of cycleEdges) {
    errors.push({
      rungIndex,
      row: ce.row,
      col: ce.col,
      code: 'BACKFEED_LOOP',
      message: `儲存格 (${ce.row}, ${ce.col}) 偵測到訊號回頭線環路`,
    });
  }

  if (errors.length > beforeErrors) {
    return null;
  }

  const { fwd, rev } = buildAdjacency(contactEdges);
  const fwdReachable = bfsDirected(LEFT_RAIL_ID, fwd, true);
  const undirReachable = bfsUndirected(LEFT_RAIL_ID, contactEdges);

  // 3c. 輸出線圈連通性與逆向回流檢查
  for (const out of outputTerminals) {
    if (!fwdReachable.has(out.net)) {
      if (undirReachable.has(out.net)) {
        errors.push({
          rungIndex,
          row: out.row,
          col: out.col,
          code: 'BACKFEED_LOOP',
          message: `輸出 (${out.row}, ${out.col}) 僅能經由逆向（右至左）訊號回頭路徑抵達，違反左至右掃描拓樸`,
        });
      } else {
        errors.push({
          rungIndex,
          row: out.row,
          col: out.col,
          code: 'DISCONNECTED_OUTPUT',
          message: `孤立輸出線圈 (${out.row}, ${out.col})：未連通至左母線`,
        });
      }
    }
  }

  // 計算所有能抵達任一合法輸出端點之節點集合
  const canReachAnyOutput = new Set<number>();
  for (const out of outputTerminals) {
    const revSet = bfsDirected(out.net, rev, false);
    for (const n of revSet) {
      canReachAnyOutput.add(n);
    }
  }

  // 3d. 懸空／死路接點檢查
  for (const e of contactEdges) {
    if (!fwdReachable.has(e.u) || !canReachAnyOutput.has(e.v)) {
      errors.push({
        rungIndex,
        row: e.row,
        col: e.col,
        code: 'DANGLING_CONTACT',
        message: `懸空接點 (${e.row}, ${e.col})：未完整串接於左母線至輸出線圈之有效路徑上`,
      });
    }
  }

  // 3e. 懸空導線與死胡同線尾檢查（交點度數須涵蓋左母線、相鄰接點、相鄰輸出與橫縱線）
  const junctionDeg: number[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 0),
  );
  const hasOutputAt: boolean[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => false),
  );

  for (const ro of rawOutputs) {
    hasOutputAt[ro.row]![ro.col] = true;
    junctionDeg[ro.row]![ro.col]! += 1; // 輸出線圈接向右母線
  }
  for (const rc of rawContacts) {
    junctionDeg[rc.row]![rc.col]! += 1;
    junctionDeg[rc.row]![rc.col + rc.span]! += 1;
  }
  for (let r = 0; r < rows; r += 1) {
    for (let c = startCol; c < outCol; c += 1) {
      const hasContact = cells[r]?.[c]?.kind === 'CONTACT';
      const hasWire = !hasContact && (hWires[r]?.[c] ?? false);
      if (hasWire) {
        junctionDeg[r]![c]! += 1;
        junctionDeg[r]![c + 1]! += 1;
      }
    }
    if (r < rows - 1) {
      for (let c = 1; c < cols; c += 1) {
        if (vWires[r]?.[c] === true) {
          junctionDeg[r]![c]! += 1;
          junctionDeg[r + 1]![c]! += 1;
        }
      }
    }
  }

  const isDeadEndJunction = (r: number, j: number): boolean => {
    if (stlState === undefined && j === 0) return false; // 主左母線為合法起點
    if (stlState !== undefined && r === 0 && j === startCol) return false; // [STL][Sx] 右側步進副母線起點 (0, 2)
    if (hasOutputAt[r]?.[j] === true) return false; // 輸出端點
    return (junctionDeg[r]?.[j] ?? 0) === 1;
  };

  // 邊界防呆 #2：位於有效 LEFT_RAIL->Output 連通分量內且無死胡同之同電位 U 型空導線繞路放行（於 F4 壓縮消除）；
  // 完全孤立之封閉矩形導線框因 activeNet === false，仍嚴格報 DANGLING_WIRE！
  for (let r = 0; r < rows; r += 1) {
    for (let c = startCol; c < outCol; c += 1) {
      if (cells[r]?.[c] === null && hWires[r]?.[c] === true) {
        const net = uf.find(junctionKey(r, c, cols));
        const activeNet = fwdReachable.has(net) && canReachAnyOutput.has(net);
        const deadEnd = isDeadEndJunction(r, c) || isDeadEndJunction(r, c + 1);
        if (!activeNet || deadEnd) {
          errors.push({
            rungIndex,
            row: r,
            col: c,
            code: 'DANGLING_WIRE',
            message: `懸空水平導線 (${r}, ${c})：導線未閉合、孤立於主迴路或存在死胡同線尾`,
          });
        }
      }
    }
    if (r < rows - 1) {
      for (let c = 1; c < cols; c += 1) {
        if (vWires[r]?.[c] === true) {
          const net = uf.find(junctionKey(r, c, cols));
          const activeNet = fwdReachable.has(net) && canReachAnyOutput.has(net);
          const deadEnd = isDeadEndJunction(r, c) || isDeadEndJunction(r + 1, c);
          if (!activeNet || deadEnd) {
            errors.push({
              rungIndex,
              row: r,
              col: c,
              code: 'DANGLING_WIRE',
              message: `懸空垂直導線 (${r}, ${c})：縱線未連接至有效分支、孤立於主迴路或存在死胡同線尾`,
            });
          }
        }
      }
    }
  }

  if (errors.length > beforeErrors) {
    return null;
  }

  // === 階段 4：Dominator 多分支拆解 ＋ Series-Parallel 圖約簡 ===
  let rungCondition: ConditionNode | null = null;
  const outputBranches: OutputBranch[] = [];

  const uniqueOutputNets = [...new Set(outputTerminals.map((o) => o.net))];

  if (uniqueOutputNets.length === 1) {
    const targetNet = uniqueOutputNets[0]!;
    const subEdges = extractSubDag(contactEdges, LEFT_RAIL_ID, targetNet);
    const reduced = reduceSeriesParallel(subEdges, LEFT_RAIL_ID, targetNet);
    if (!reduced.ok) {
      const bad = reduced.irreducibleEdges[0] ?? contactEdges[0];
      errors.push({
        rungIndex,
        row: bad?.row ?? 0,
        col: bad?.col ?? 0,
        code: 'UNSUPPORTED_BRIDGE_TOPOLOGY',
        message: '偵測到無法約簡為標準串並聯（Series-Parallel）之橋接拓樸，請拆分階梯分支',
      });
      return null;
    }
    rungCondition = reduced.condition;
    for (const out of outputTerminals) {
      outputBranches.push({ output: out.output });
    }
  } else {
    // 計算所有輸出端點之最深共同支配點（Lowest Common Dominator = MPS 主幹分叉點 P）
    const domMap = computeDominators(contactEdges, LEFT_RAIL_ID);
    const firstDom = domMap.get(uniqueOutputNets[0]!) ?? new Set([LEFT_RAIL_ID]);
    const commonDoms = [...firstDom].filter((candidate) =>
      uniqueOutputNets.every((net) => domMap.get(net)?.has(candidate) === true),
    );

    // 支配樹最深節點即為具有最多支配者的節點
    let splitNode = LEFT_RAIL_ID;
    let bestDepth = -1;
    for (const cand of commonDoms) {
      const depth = domMap.get(cand)?.size ?? 0;
      if (depth > bestDepth) {
        bestDepth = depth;
        splitNode = cand;
      }
    }

    // 約簡主幹 (LEFT_RAIL -> splitNode)
    const trunkSubEdges = extractSubDag(contactEdges, LEFT_RAIL_ID, splitNode);
    const trunkReduced = reduceSeriesParallel(trunkSubEdges, LEFT_RAIL_ID, splitNode);
    if (!trunkReduced.ok) {
      const bad = trunkReduced.irreducibleEdges[0] ?? contactEdges[0];
      errors.push({
        rungIndex,
        row: bad?.row ?? 0,
        col: bad?.col ?? 0,
        code: 'UNSUPPORTED_BRIDGE_TOPOLOGY',
        message: '主幹區段包含無法約簡之橋接拓樸，請簡化串並聯結構',
      });
      return null;
    }
    rungCondition = trunkReduced.condition;

    // 逐輸出分支萃取嚴格子 DAG (splitNode -> out.net) 並各自約簡（完整支援多層嵌套分叉如 X0 -> [Y0, X1 -> [Y1, Y2]]）
    for (const out of outputTerminals) {
      const branchSubEdges = extractSubDag(contactEdges, splitNode, out.net);
      const branchReduced = reduceSeriesParallel(branchSubEdges, splitNode, out.net);
      if (!branchReduced.ok) {
        const bad = branchReduced.irreducibleEdges[0] ?? contactEdges[0];
        errors.push({
          rungIndex,
          row: bad?.row ?? out.row,
          col: bad?.col ?? out.col,
          code: 'UNSUPPORTED_BRIDGE_TOPOLOGY',
          message: `輸出 (${out.row}, ${out.col}) 的分支包含無法約簡之橋接拓樸`,
        });
        return null;
      }
      const branch: OutputBranch = { output: out.output };
      if (branchReduced.condition !== null) {
        branch.condition = branchReduced.condition;
      }
      outputBranches.push(branch);
    }
  }

  const builtRung: LadderRung = {
    rungIndex,
    condition: rungCondition,
    outputs: outputBranches,
  };
  if (stlState !== undefined) {
    builtRung.stlState = stlState;
  }
  if (grid.comment !== undefined) {
    builtRung.comment = grid.comment;
  }

  // === 階段 5：單階梯語意複驗（攔截如 INV 位於 SERIES 首位等語意錯誤；若含 STL 則臨時配對 RET） ===
  try {
    const checkRungs: LadderRung[] =
      stlState !== undefined
        ? [builtRung, { rungIndex: rungIndex + 1, isRet: true, condition: null, outputs: [] }]
        : [builtRung];
    compileLadderToDsl({ rungs: checkRungs });
  } catch (err) {
    const invContact = rawContacts.find((c) => c.ast.type === 'INV') ?? rawContacts[0];
    errors.push({
      rungIndex,
      row: invContact?.row ?? 0,
      col: invContact?.col ?? 0,
      code:
        err instanceof CompileError && err.message.includes('INV')
          ? 'INVALID_INV_PLACEMENT'
          : 'INVALID_PARAM',
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  return builtRung;
}

/**
 * 將 2D 柵格階梯圖（LadderGridProgram）嚴格驗證並轉換為標準 LadderProgram AST（對應 GX Works2 F4 轉換）。
 */
export function gridToAst(grid: LadderGridProgram): GridCompileResult {
  const errors: GridCompileError[] = [];
  const compiledRungs: LadderRung[] = [];

  for (const rungGrid of grid.rungs) {
    const rung = compileSingleRungGrid(rungGrid, errors);
    if (rung !== null) {
      compiledRungs.push(rung);
    }
  }

  // 跨階梯 STL / RET 配對驗證（僅於單階梯皆無語法錯誤時執行）
  if (errors.length === 0) {
    let inStl = false;
    let lastStlRungIndex = 0;

    for (const r of compiledRungs) {
      if (r.isRet === true) {
        if (!inStl) {
          errors.push({
            rungIndex: r.rungIndex,
            row: 0,
            col: 0,
            code: 'INVALID_STL_PLACEMENT',
            message: 'RET 指令不可置於尚未開啟步進狀態（STL）的主母線區間',
          });
        } else {
          inStl = false;
        }
      } else if (r.stlState !== undefined) {
        inStl = true;
        lastStlRungIndex = r.rungIndex;
      }
    }

    if (inStl) {
      errors.push({
        rungIndex: lastStlRungIndex,
        row: 0,
        col: 0,
        code: 'MISSING_RET',
        message: '已開啟步進階梯圖區間（STL），請於步進流程末尾補上 RET 指令返回主母線',
      });
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      program: null,
      errors,
    };
  }

  return {
    ok: true,
    program: {
      rungs: compiledRungs.map((r, idx) => ({ ...r, rungIndex: idx })),
    },
    errors: [],
  };
}
