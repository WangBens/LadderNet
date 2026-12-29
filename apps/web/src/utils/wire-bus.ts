/**
 * 關卡 1 正交導線引擎 — 共用幾何型別、Union-Find 同電位 MST 與共用單一母線（Shared Bus Y）。
 */

export interface Point2D {
  x: number;
  y: number;
}

export type PinSide = 'top' | 'bottom' | 'left' | 'right';

export interface PinAnchor {
  x: number;
  y: number;
  side: PinSide;
}

export type WireDomainColor = 'DC_BLUE' | 'AC_YELLOW';
export type JunctionDotColor = 'DC_BLUE' | 'AC_YELLOW' | 'MIXED';

export interface SimpleWireEdge {
  id: string;
  from: string;
  to: string;
  wireColor?: WireDomainColor;
}

export interface OrthogonalEdgeInput {
  id: string;
  fromPin: string;
  toPin: string;
  wireColor: WireDomainColor;
  svgPath?: string;
  points?: ReadonlyArray<Point2D>;
}

export interface RoutedWirePath {
  svgPath: string;
  points: Point2D[];
  labelX: number;
  labelY: number;
}

/** 畫布大型硬體外殼障礙區（PLC / PSU / AC / XPS-AF / HMI Power / Servo Drive） */
export interface ObstacleRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeometricJunctionDot {
  x: number;
  y: number;
  color: JunctionDotColor;
  netId: string;
  rayCount: number;
}

export interface JunctionComputationResult {
  dots: GeometricJunctionDot[];
  pinsCoveredByBusDot: Set<string>;
}

export interface RoutedWiringLayout {
  paths: Map<string, RoutedWirePath>;
  junctions: JunctionComputationResult;
}

export const COORD_EPS = 1.5;
export const CLUSTER_EPS = 2.5;
export const MIN_SEG_LEN = 1.0;
export const MIN_RAY_LEN = 2.0;
export const PIN_COVER_DIST = 32;
const BUS_OFFSET = 22;
const SIDE_STUB = 22;
const BAND_Y_TOLERANCE = 48;

export function arePinsInSameNet(
  edges: ReadonlyArray<Pick<SimpleWireEdge, 'from' | 'to'>>,
  fromPin: string,
  toPin: string,
): boolean {
  if (fromPin === toPin) return true;
  if (edges.length === 0) return false;

  const adj = new Map<string, string[]>();
  for (const e of edges) {
    let listA = adj.get(e.from);
    if (!listA) {
      listA = [];
      adj.set(e.from, listA);
    }
    listA.push(e.to);

    let listB = adj.get(e.to);
    if (!listB) {
      listB = [];
      adj.set(e.to, listB);
    }
    listB.push(e.from);
  }

  const visited = new Set<string>([fromPin]);
  const queue: string[] = [fromPin];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (next === toPin) return true;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

function edgePairKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

export function rebalanceSameColorNetMst<T extends SimpleWireEdge>(
  edges: ReadonlyArray<T>,
  pinCoords: ReadonlyMap<string, Point2D>,
  targetPin: string,
  wireColor: WireDomainColor,
  makeEdge: (from: string, to: string, color: WireDomainColor, index: number) => T,
): T[] {
  const sameColorAdj = new Map<string, Array<{ to: string; edgeIdx: number }>>();
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i]!;
    const col: WireDomainColor = e.wireColor === 'AC_YELLOW' ? 'AC_YELLOW' : 'DC_BLUE';
    if (col !== wireColor) continue;

    const la = sameColorAdj.get(e.from) ?? [];
    la.push({ to: e.to, edgeIdx: i });
    sameColorAdj.set(e.from, la);

    const lb = sameColorAdj.get(e.to) ?? [];
    lb.push({ to: e.from, edgeIdx: i });
    sameColorAdj.set(e.to, lb);
  }

  const compPins = new Set<string>([targetPin]);
  const compEdgeIndices = new Set<number>();
  const queue: string[] = [targetPin];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nb of sameColorAdj.get(cur) ?? []) {
      compEdgeIndices.add(nb.edgeIdx);
      if (!compPins.has(nb.to)) {
        compPins.add(nb.to);
        queue.push(nb.to);
      }
    }
  }

  if (compEdgeIndices.size < 2 || compPins.size < 3) {
    return [...edges];
  }

  const pins = Array.from(compPins).sort((a, b) => {
    const pa = pinCoords.get(a);
    const pb = pinCoords.get(b);
    if (!pa || !pb) return a.localeCompare(b);
    if (Math.abs(pa.x - pb.x) > 1) return pa.x - pb.x;
    return pa.y - pb.y;
  });
  for (const p of pins) {
    if (!pinCoords.has(p)) return [...edges];
  }

  const existingByPair = new Map<string, T>();
  for (const idx of compEdgeIndices) {
    const e = edges[idx]!;
    existingByPair.set(edgePairKey(e.from, e.to), e);
  }

  const inTree = new Set<string>([pins[0]!]);
  const mstEdges: T[] = [];
  let createdIdx = 0;

  while (inTree.size < pins.length) {
    let bestFrom: string | null = null;
    let bestTo: string | null = null;
    let bestCost = Number.POSITIVE_INFINITY;

    for (const u of inTree) {
      const pu = pinCoords.get(u)!;
      for (const v of pins) {
        if (inTree.has(v)) continue;
        const pv = pinCoords.get(v)!;
        const dx = Math.abs(pu.x - pv.x);
        const dy = Math.abs(pu.y - pv.y);
        const cost = dx <= 2 ? dy : dx + dy * 1.15;
        if (cost < bestCost - 1e-6) {
          bestCost = cost;
          bestFrom = u;
          bestTo = v;
        }
      }
    }

    if (bestFrom === null || bestTo === null) break;
    inTree.add(bestTo);
    const reused = existingByPair.get(edgePairKey(bestFrom, bestTo));
    if (reused !== undefined) {
      mstEdges.push(reused);
    } else {
      mstEdges.push(makeEdge(bestFrom, bestTo, wireColor, createdIdx));
      createdIdx += 1;
    }
  }

  if (mstEdges.length !== pins.length - 1) {
    return [...edges];
  }

  const result: T[] = [];
  for (let i = 0; i < edges.length; i += 1) {
    if (!compEdgeIndices.has(i)) {
      result.push(edges[i]!);
    }
  }
  result.push(...mstEdges);
  return result;
}

export function simplifyCollinearPoints(raw: ReadonlyArray<Point2D>): Point2D[] {
  const dedup: Point2D[] = [];
  for (const pt of raw) {
    const prev = dedup[dedup.length - 1];
    if (prev && Math.hypot(prev.x - pt.x, prev.y - pt.y) < 0.25) continue;
    dedup.push({ x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 });
  }
  if (dedup.length <= 2) return dedup;

  const out: Point2D[] = [dedup[0]!];
  for (let i = 1; i < dedup.length - 1; i += 1) {
    const a = out[out.length - 1]!;
    const b = dedup[i]!;
    const c = dedup[i + 1]!;
    const sameX = Math.abs(a.x - b.x) < 0.4 && Math.abs(b.x - c.x) < 0.4;
    const sameY = Math.abs(a.y - b.y) < 0.4 && Math.abs(b.y - c.y) < 0.4;
    if (sameX || sameY) continue;
    out.push(b);
  }
  out.push(dedup[dedup.length - 1]!);
  return out;
}

export function pointsToSvgPath(pts: ReadonlyArray<Point2D>): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 1; i < pts.length; i += 1) {
    d += ` L ${pts[i]!.x} ${pts[i]!.y}`;
  }
  return d;
}

export function computePathMidpoint(pts: ReadonlyArray<Point2D>): { x: number; y: number } {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return { x: pts[0]!.x, y: pts[0]!.y };

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const len = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen <= 0.01) {
    return { x: pts[0]!.x, y: pts[0]!.y };
  }
  let target = totalLen / 2;
  for (let i = 0; i < segLens.length; i += 1) {
    const len = segLens[i]!;
    if (target <= len || i === segLens.length - 1) {
      const ratio = len > 0 ? target / len : 0;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      return {
        x: Math.round((a.x + (b.x - a.x) * ratio) * 10) / 10,
        y: Math.round((a.y + (b.y - a.y) * ratio) * 10) / 10,
      };
    }
    target -= len;
  }
  return { x: pts[0]!.x, y: pts[0]!.y };
}

function buildRouted(rawPts: ReadonlyArray<Point2D>): RoutedWirePath {
  const points = simplifyCollinearPoints(rawPts);
  const mid = computePathMidpoint(points);
  return {
    svgPath: pointsToSvgPath(points),
    points,
    labelX: mid.x,
    labelY: mid.y,
  };
}

interface YBand {
  side: 'top' | 'bottom';
  minY: number;
  maxY: number;
  busY: number;
  pinIds: Set<string>;
}

function clusterPinsIntoYBands(
  pins: ReadonlyArray<{ pinId: string; anchor: PinAnchor }>,
  side: 'top' | 'bottom',
): YBand[] {
  const sorted = [...pins].sort((a, b) => a.anchor.y - b.anchor.y);
  const bands: YBand[] = [];
  for (const item of sorted) {
    const last = bands[bands.length - 1];
    if (last && item.anchor.y - last.maxY <= BAND_Y_TOLERANCE) {
      last.maxY = Math.max(last.maxY, item.anchor.y);
      last.minY = Math.min(last.minY, item.anchor.y);
      last.pinIds.add(item.pinId);
    } else {
      bands.push({
        side,
        minY: item.anchor.y,
        maxY: item.anchor.y,
        busY: side === 'top' ? item.anchor.y - BUS_OFFSET : item.anchor.y + BUS_OFFSET,
        pinIds: new Set([item.pinId]),
      });
    }
  }
  for (const band of bands) {
    band.busY = side === 'top' ? band.minY - BUS_OFFSET : band.maxY + BUS_OFFSET;
  }
  return bands;
}

function routeLocalTwoPin(a: PinAnchor, b: PinAnchor): RoutedWirePath | null {
  const isOppositeVertical =
    (a.side === 'bottom' && b.side === 'top') || (a.side === 'top' && b.side === 'bottom');
  if (isOppositeVertical) {
    const upper = a.side === 'bottom' ? a : b;
    const lower = a.side === 'bottom' ? b : a;
    if (upper.y <= lower.y + COORD_EPS) {
      if (Math.abs(a.x - b.x) <= COORD_EPS) {
        return buildRouted([
          { x: a.x, y: a.y },
          { x: a.x, y: b.y },
        ]);
      }
      const midY = Math.round(((a.y + b.y) / 2) * 10) / 10;
      return buildRouted([
        { x: a.x, y: a.y },
        { x: a.x, y: midY },
        { x: b.x, y: midY },
        { x: b.x, y: b.y },
      ]);
    }
  }

  if (a.side === 'top' && b.side === 'top') {
    const busY = Math.min(a.y, b.y) - BUS_OFFSET;
    return buildRouted([
      { x: a.x, y: a.y },
      { x: a.x, y: busY },
      { x: b.x, y: busY },
      { x: b.x, y: b.y },
    ]);
  }
  if (a.side === 'bottom' && b.side === 'bottom') {
    const busY = Math.max(a.y, b.y) + BUS_OFFSET;
    return buildRouted([
      { x: a.x, y: a.y },
      { x: a.x, y: busY },
      { x: b.x, y: busY },
      { x: b.x, y: b.y },
    ]);
  }

  return null;
}

export function buildNetIdByEdge(
  edges: ReadonlyArray<SimpleWireEdge>,
): Map<string, string> {
  const parent = edges.map((_, i) => i);
  const find = (i: number): number => {
    let cur = i;
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]!]!;
      cur = parent[cur]!;
    }
    return cur;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const firstByPin = new Map<string, number>();
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i]!;
    for (const pin of [e.from, e.to]) {
      const prev = firstByPin.get(pin);
      if (prev === undefined) firstByPin.set(pin, i);
      else unite(prev, i);
    }
  }
  const map = new Map<string, string>();
  for (let i = 0; i < edges.length; i += 1) {
    map.set(edges[i]!.id, `net_${find(i)}`);
  }
  return map;
}

export function computeSharedBusPaths(
  edges: ReadonlyArray<SimpleWireEdge>,
  pinPoints: ReadonlyMap<string, PinAnchor>,
): Map<string, RoutedWirePath> {
  const routedMap = new Map<string, RoutedWirePath>();
  if (edges.length === 0) return routedMap;

  const parent = edges.map((_, i) => i);
  const find = (i: number): number => {
    let cur = i;
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]!]!;
      cur = parent[cur]!;
    }
    return cur;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const firstEdgeByPin = new Map<string, number>();
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i]!;
    for (const pin of [e.from, e.to]) {
      const prev = firstEdgeByPin.get(pin);
      if (prev === undefined) firstEdgeByPin.set(pin, i);
      else unite(prev, i);
    }
  }

  const netGroups = new Map<number, number[]>();
  for (let i = 0; i < edges.length; i += 1) {
    const root = find(i);
    const list = netGroups.get(root) ?? [];
    list.push(i);
    netGroups.set(root, list);
  }

  for (const edgeIndices of netGroups.values()) {
    if (edgeIndices.length === 1) {
      const e = edges[edgeIndices[0]!]!;
      const a = pinPoints.get(e.from);
      const b = pinPoints.get(e.to);
      if (a && b) {
        const local = routeLocalTwoPin(a, b);
        if (local) routedMap.set(e.id, local);
      }
      continue;
    }

    const netPins = new Map<string, PinAnchor>();
    for (const idx of edgeIndices) {
      const e = edges[idx]!;
      const pa = pinPoints.get(e.from);
      const pb = pinPoints.get(e.to);
      if (pa) netPins.set(e.from, pa);
      if (pb) netPins.set(e.to, pb);
    }

    const topPins: Array<{ pinId: string; anchor: PinAnchor }> = [];
    const bottomPins: Array<{ pinId: string; anchor: PinAnchor }> = [];
    for (const [pinId, anchor] of netPins.entries()) {
      if (anchor.side === 'top') topPins.push({ pinId, anchor });
      else if (anchor.side === 'bottom') bottomPins.push({ pinId, anchor });
    }

    const topBands = clusterPinsIntoYBands(topPins, 'top');
    const bottomBands = clusterPinsIntoYBands(bottomPins, 'bottom');

    const corridorPairBusY = new Map<YBand, number>();
    for (const bb of bottomBands) {
      for (const tb of topBands) {
        const gap = tb.minY - bb.maxY;
        if (gap >= 16 && gap <= 140) {
          const corridorY = Math.round(((bb.maxY + tb.minY) / 2) * 10) / 10;
          corridorPairBusY.set(bb, corridorY);
          corridorPairBusY.set(tb, corridorY);
          bb.busY = corridorY;
          tb.busY = corridorY;
        }
      }
    }

    const findBand = (pinId: string, side: PinSide): YBand | null => {
      const list = side === 'top' ? topBands : side === 'bottom' ? bottomBands : [];
      for (const b of list) {
        if (b.pinIds.has(pinId)) return b;
      }
      return null;
    };

    const primaryTopBand =
      topBands.find((b) => b.pinIds.size >= 2) ?? (topBands.length === 1 ? topBands[0]! : null);
    const multiBottomBands = bottomBands.filter((b) => b.pinIds.size >= 2);
    const primaryBottomBand =
      multiBottomBands[multiBottomBands.length - 1] ??
      (bottomBands.length === 1 ? bottomBands[0]! : null);

    for (const idx of edgeIndices) {
      const e = edges[idx]!;
      const a = pinPoints.get(e.from);
      const b = pinPoints.get(e.to);
      if (!a || !b) continue;

      const bandA = findBand(e.from, a.side);
      const bandB = findBand(e.to, b.side);

      if (a.side === 'top' && b.side === 'top') {
        const targetBusY =
          bandA && bandB && bandA === bandB
            ? bandA.busY
            : primaryTopBand !== null &&
                primaryTopBand.busY <= Math.min(a.y, b.y) - 8
              ? primaryTopBand.busY
              : Math.min(a.y, b.y) - BUS_OFFSET;
        routedMap.set(
          e.id,
          buildRouted([
            { x: a.x, y: a.y },
            { x: a.x, y: targetBusY },
            { x: b.x, y: targetBusY },
            { x: b.x, y: b.y },
          ]),
        );
        continue;
      }

      if (a.side === 'bottom' && b.side === 'bottom') {
        if (bandA && bandB && bandA === bandB) {
          routedMap.set(
            e.id,
            buildRouted([
              { x: a.x, y: a.y },
              { x: a.x, y: bandA.busY },
              { x: b.x, y: bandA.busY },
              { x: b.x, y: b.y },
            ]),
          );
          continue;
        }
        const targetBusY =
          primaryBottomBand !== null && primaryBottomBand.busY >= Math.max(a.y, b.y) + 8
            ? primaryBottomBand.busY
            : Math.max(a.y, b.y) + BUS_OFFSET;
        routedMap.set(
          e.id,
          buildRouted([
            { x: a.x, y: a.y },
            { x: a.x, y: targetBusY },
            { x: b.x, y: targetBusY },
            { x: b.x, y: b.y },
          ]),
        );
        continue;
      }

      if (
        ((a.side === 'bottom' && b.side === 'top') ||
          (a.side === 'top' && b.side === 'bottom')) &&
        bandA &&
        bandB &&
        corridorPairBusY.has(bandA) &&
        corridorPairBusY.get(bandA) === corridorPairBusY.get(bandB)
      ) {
        const corridorY = corridorPairBusY.get(bandA)!;
        if (Math.abs(a.x - b.x) <= COORD_EPS) {
          routedMap.set(
            e.id,
            buildRouted([
              { x: a.x, y: a.y },
              { x: a.x, y: b.y },
            ]),
          );
        } else {
          routedMap.set(
            e.id,
            buildRouted([
              { x: a.x, y: a.y },
              { x: a.x, y: corridorY },
              { x: b.x, y: corridorY },
              { x: b.x, y: b.y },
            ]),
          );
        }
        continue;
      }

      const isASide = a.side === 'left' || a.side === 'right';
      const isBSide = b.side === 'left' || b.side === 'right';
      if (isASide !== isBSide) {
        const sideAnchor = isASide ? a : b;
        const vertAnchor = isASide ? b : a;
        const vertBand = isASide ? bandB : bandA;

        if (vertBand && vertBand.pinIds.size >= 2) {
          const stubX =
            sideAnchor.side === 'left'
              ? sideAnchor.x - SIDE_STUB
              : sideAnchor.x + SIDE_STUB;
          const busY = vertBand.busY;
          const pts: Point2D[] = isASide
            ? [
                { x: sideAnchor.x, y: sideAnchor.y },
                { x: stubX, y: sideAnchor.y },
                { x: stubX, y: busY },
                { x: vertAnchor.x, y: busY },
                { x: vertAnchor.x, y: vertAnchor.y },
              ]
            : [
                { x: vertAnchor.x, y: vertAnchor.y },
                { x: vertAnchor.x, y: busY },
                { x: stubX, y: busY },
                { x: stubX, y: sideAnchor.y },
                { x: sideAnchor.x, y: sideAnchor.y },
              ];
          routedMap.set(e.id, buildRouted(pts));
          continue;
        }
      }

      const fallback = routeLocalTwoPin(a, b);
      if (fallback) {
        routedMap.set(e.id, fallback);
      }
    }
  }

  return routedMap;
}
