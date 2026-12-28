/**
 * Phase 3.2 + Phase 3.6：純 TypeScript 正交導線智慧走線、同電位 MST、共用單一母線與 T 字接點解析引擎
 * （零 DOM 依賴，支援單元測試）
 *
 * 核心能力：
 * 1. arePinsInSameNet()：Union-Find 判斷兩端點是否已處於同一電位連通網（攔截重複冗餘連線）。
 * 2. rebalanceSameColorNetMst()：同電位且同線色連通網以曼哈頓最短路徑（水平同排優先）自動重組 MST，
 *    保持每段導線獨立可單獨刪除，且絕不跨色合併。
 * 3. computeSharedBusPaths()：
 *    - 明確區分「對向 2 端點直連（如 PB2 底端 → X2 頂端）」與「同側共用母線（如 +24V 與上排開關 Top 端）」。
 *    - 對向 2 端點當 |x1 - x2| <= 1.5 時繪製純筆直垂直線，不繞走母線。
 *    - 同側匯流母線群組收斂至單一 Shared Bus Y，徹底消除雙層平行線；對向走廊匯流（如 MC1–3 → SR 23-24）共用走廊中線。
 * 4. computeOrthogonalJunctionDots()：同電位射線 ≥ 3 處繪製同色實心小圓點，異電位十字交叉嚴格不畫點。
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
  /** 由 getSmoothStepPath(..., borderRadius: 0) 或 computeSharedBusPaths 產出之 SVG path 字串 */
  svgPath?: string;
  /** 或直接傳入折線頂點序列（供測試與非 SVG 場景使用） */
  points?: ReadonlyArray<Point2D>;
}

export interface RoutedWirePath {
  svgPath: string;
  points: Point2D[];
  labelX: number;
  labelY: number;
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
  /** 已於鄰近母線（≤ 32px 正交對齊）畫出幾何 T 字點之端點，供端子元件避免重複畫雙點 */
  pinsCoveredByBusDot: Set<string>;
}

interface HSegment {
  y: number;
  x1: number;
  x2: number;
  color: WireDomainColor;
}

interface VSegment {
  x: number;
  y1: number;
  y2: number;
  color: WireDomainColor;
}

const COORD_EPS = 1.5;
const CLUSTER_EPS = 2.5;
const MIN_SEG_LEN = 1.0;
const MIN_RAY_LEN = 2.0;
const PIN_COVER_DIST = 32;
const BUS_OFFSET = 22;
const SIDE_STUB = 22;
const BAND_Y_TOLERANCE = 48;

/**
 * Union-Find 檢查兩個端點是否已經在現有導線圖中處於同一連通電位網。
 */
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

/**
 * 針對包含 targetPin 且線色均為 wireColor 的同電位連通分量，以加權曼哈頓距離計算最小生成樹（MST），
 * 讓不論使用者以何種順序點選端點，同側元件永遠自動整齊串接（絕不跨線色合併）。
 */
export function rebalanceSameColorNetMst<T extends SimpleWireEdge>(
  edges: ReadonlyArray<T>,
  pinCoords: ReadonlyMap<string, Point2D>,
  targetPin: string,
  wireColor: WireDomainColor,
  makeEdge: (from: string, to: string, color: WireDomainColor, index: number) => T,
): T[] {
  // 僅沿著同色邊尋找與 targetPin 連通之分量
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

  // 少於 2 條邊（<= 2 端點）無須重組
  if (compEdgeIndices.size < 2 || compPins.size < 3) {
    return [...edges];
  }

  // 確認分量內全部端點均有即時座標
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

  // 記錄原有邊以保留既有 edge.id
  const existingByPair = new Map<string, T>();
  for (const idx of compEdgeIndices) {
    const e = edges[idx]!;
    existingByPair.set(edgePairKey(e.from, e.to), e);
  }

  // Prim's MST（加權曼哈頓距離：略微偏重 Y 差值，優先讓同高度同排端點緊密水平串接）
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
        // 若幾乎垂直對齊則略給小額獎勵；否則優先水平同排串接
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

  // 保留其他所有非本分量之邊，並以重整後的 MST 取代本分量
  const result: T[] = [];
  for (let i = 0; i < edges.length; i += 1) {
    if (!compEdgeIndices.has(i)) {
      result.push(edges[i]!);
    }
  }
  result.push(...mstEdges);
  return result;
}

function simplifyCollinearPoints(raw: ReadonlyArray<Point2D>): Point2D[] {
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

function pointsToSvgPath(pts: ReadonlyArray<Point2D>): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 1; i < pts.length; i += 1) {
    d += ` L ${pts[i]!.x} ${pts[i]!.y}`;
  }
  return d;
}

function computePathMidpoint(pts: ReadonlyArray<Point2D>): { x: number; y: number } {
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
  // 1. 明確區分「對向垂直 2 端點直連」（如 PB2 底端 → X2 頂端、Y1 底端 → MC1 頂端）
  const isOppositeVertical =
    (a.side === 'bottom' && b.side === 'top') || (a.side === 'top' && b.side === 'bottom');
  if (isOppositeVertical) {
    const upper = a.side === 'bottom' ? a : b;
    const lower = a.side === 'bottom' ? b : a;
    if (upper.y <= lower.y + COORD_EPS) {
      if (Math.abs(a.x - b.x) <= COORD_EPS) {
        // |x1 - x2| <= 1.5：純筆直垂直線，不繞走任何母線！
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

  // 2. 同側 2 端點連線（Top ↔ Top 或 Bottom ↔ Bottom）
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

  // 其餘對向水平／側向 2 端點交由 React Flow getSmoothStepPath(..., borderRadius: 0) 處理
  return null;
}

/**
 * 為整張接線圖計算共用單一母線（Shared Bus Y）正交路徑表（key 為 edge.id）：
 * - 單邊網路（對向 2 端點直連）：|x1 - x2| <= 1.5 時繪製純筆直垂直線，不誤併同側母線。
 * - 多邊同電位網路：依同側 Y 帶收斂至單一 Shared Bus Y（對向走廊匯流則共用走廊中線），
 *   保證同一條母線絕不出現一高一低雙層平行橫線，且左右側電源端點直接匯入同一母線高度。
 */
export function computeSharedBusPaths(
  edges: ReadonlyArray<SimpleWireEdge>,
  pinPoints: ReadonlyMap<string, PinAnchor>,
): Map<string, RoutedWirePath> {
  const routedMap = new Map<string, RoutedWirePath>();
  if (edges.length === 0) return routedMap;

  // 1. Union-Find 依共用端點分群為獨立電氣網路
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
    // 單條獨立邊：直接以 2 端點精簡正交走線（不併入任何母線）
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

    // 多邊同電位網路：統計網路內全部端點並依 side 與 Y 帶分群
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

    // 偵測「上下對向走廊匯流」（如 MC1_b/MC2_b/MC3_b Bottom 匯入 SR 23-24 Top）：
    // 若某條 bottomBand 正好位在某條 topBand 上方且間距在 16..140px，令兩者共用走廊中線！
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

    // 主要 Top 母線高度（取最高一條且含 >= 2 端點之 Top 帶，若僅單點則取最低 y 者）
    const primaryTopBand =
      topBands.find((b) => b.pinIds.size >= 2) ?? (topBands.length === 1 ? topBands[0]! : null);
    // 主要 Bottom 母線高度（優先含 >= 2 端點之最底排 Bottom 帶，例如 C0–C5 或 PL1–5 回線）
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

      // 情境 1：兩端皆為 Top（不論同帶或由 PLC +24V 向上接入上排開關母線）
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

      // 情境 2：兩端皆為 Bottom
      if (a.side === 'bottom' && b.side === 'bottom') {
        // 若兩端在同一條 Bottom 帶（例如 C0–C5、MC1–3 底端、PL1–5 底端），共用單一 busY！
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
        // 跨高度 Bottom ↔ Bottom（例如 AC N 上方源頭直落至底部 PL1–5 回線）：對齊最底排主母線高度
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

      // 情境 3：對向走廊匯流（Bottom ↔ Top 且兩帶成對，如 MC2_b → SR 23-24）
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

      // 情境 4：側向端點（Left / Right，如 PSU 24V 或 PLC L）匯入含 >= 2 端點之 Top / Bottom 主母線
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

      // 其餘跨區連線回落至乾淨單段正交（含對向垂直直連）
      const fallback = routeLocalTwoPin(a, b);
      if (fallback) {
        routedMap.set(e.id, fallback);
      }
    }
  }

  return routedMap;
}

/**
 * 解析 React Flow getSmoothStepPath（borderRadius: 0）所產生之 SVG 路徑為折線頂點陣列。
 * 支援 M、L、H、V、Q（取終點）指令。
 */
export function parseOrthogonalPath(svgPath: string): Point2D[] {
  const pts: Point2D[] = [];
  const cmdRegex = /([MLHVQ])\s*([^MLHVQZ]*)/gi;
  let match: RegExpExecArray | null = cmdRegex.exec(svgPath);
  let curX = 0;
  let curY = 0;

  const pushPt = (x: number, y: number): void => {
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(prev.x - x, prev.y - y) < 0.05) return;
    pts.push({ x, y });
  };

  while (match !== null) {
    const cmd = match[1]!.toUpperCase();
    const numTokens = (match[2] ?? '').match(/-?\d*\.?\d+(?:e[+-]?\d+)?/gi) ?? [];
    const nums = numTokens.map((n) => Number.parseFloat(n));

    if (cmd === 'M' || cmd === 'L') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = nums[i]!;
        curY = nums[i + 1]!;
        pushPt(curX, curY);
      }
    } else if (cmd === 'H') {
      for (const x of nums) {
        curX = x;
        pushPt(curX, curY);
      }
    } else if (cmd === 'V') {
      for (const y of nums) {
        curY = y;
        pushPt(curX, curY);
      }
    } else if (cmd === 'Q') {
      // Q cx cy x y -> 取終點 (x, y)
      for (let i = 0; i + 3 < nums.length; i += 4) {
        curX = nums[i + 2]!;
        curY = nums[i + 3]!;
        pushPt(curX, curY);
      }
    }
    match = cmdRegex.exec(svgPath);
  }

  return pts;
}

/**
 * 計算全部同電位幾何 T 字交點實心圓點。
 */
export function computeOrthogonalJunctionDots(
  edges: ReadonlyArray<OrthogonalEdgeInput>,
): JunctionComputationResult {
  if (edges.length === 0) {
    return { dots: [], pinsCoveredByBusDot: new Set() };
  }

  // 1. Union-Find 建立電氣連通網路（共享任一端點即屬同電位網路）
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
    for (const pin of [e.fromPin, e.toPin]) {
      const prev = firstEdgeByPin.get(pin);
      if (prev === undefined) {
        firstEdgeByPin.set(pin, i);
      } else {
        unite(prev, i);
      }
    }
  }

  // 依 netId 分組
  const netGroups = new Map<number, number[]>();
  for (let i = 0; i < edges.length; i += 1) {
    const root = find(i);
    const list = netGroups.get(root) ?? [];
    list.push(i);
    netGroups.set(root, list);
  }

  const allDots: GeometricJunctionDot[] = [];
  const pinsCoveredByBusDot = new Set<string>();

  for (const [rootIdx, edgeIndices] of netGroups.entries()) {
    // 單條邊不可能形成 T 字分岔
    if (edgeIndices.length < 2) continue;

    const netId = `net_${rootIdx}`;
    const hSegs: HSegment[] = [];
    const vSegs: VSegment[] = [];
    const pinPositions = new Map<string, Point2D>();

    for (const idx of edgeIndices) {
      const edge = edges[idx]!;
      const pts =
        edge.points !== undefined
          ? edge.points
          : edge.svgPath !== undefined
            ? parseOrthogonalPath(edge.svgPath)
            : [];
      if (pts.length < 2) continue;

      pinPositions.set(edge.fromPin, pts[0]!);
      pinPositions.set(edge.toPin, pts[pts.length - 1]!);

      for (let k = 0; k < pts.length - 1; k += 1) {
        const a = pts[k]!;
        const b = pts[k + 1]!;
        const dx = Math.abs(b.x - a.x);
        const dy = Math.abs(b.y - a.y);

        if (dy <= COORD_EPS && dx >= MIN_SEG_LEN) {
          hSegs.push({
            y: (a.y + b.y) / 2,
            x1: Math.min(a.x, b.x),
            x2: Math.max(a.x, b.x),
            color: edge.wireColor,
          });
        } else if (dx <= COORD_EPS && dy >= MIN_SEG_LEN) {
          vSegs.push({
            x: (a.x + b.x) / 2,
            y1: Math.min(a.y, b.y),
            y2: Math.max(a.y, b.y),
            color: edge.wireColor,
          });
        }
      }
    }

    if (hSegs.length === 0 && vSegs.length === 0) continue;

    // 2. 收集本網路所有候選交點（水平×垂直交點 ＋ 各線段端點以涵蓋共線重疊段）
    const rawCandidates: Point2D[] = [];

    for (const h of hSegs) {
      rawCandidates.push({ x: h.x1, y: h.y }, { x: h.x2, y: h.y });
      for (const v of vSegs) {
        if (
          v.x >= h.x1 - COORD_EPS &&
          v.x <= h.x2 + COORD_EPS &&
          h.y >= v.y1 - COORD_EPS &&
          h.y <= v.y2 + COORD_EPS
        ) {
          rawCandidates.push({ x: v.x, y: h.y });
        }
      }
    }
    for (const v of vSegs) {
      rawCandidates.push({ x: v.x, y: v.y1 }, { x: v.x, y: v.y2 });
    }

    // 3. 鄰近候選點聚類（±2.5px），消除浮點誤差重複點
    const clusters: Array<{ sumX: number; sumY: number; count: number; x: number; y: number }> = [];
    for (const cand of rawCandidates) {
      let merged = false;
      for (const cl of clusters) {
        if (Math.abs(cl.x - cand.x) <= CLUSTER_EPS && Math.abs(cl.y - cand.y) <= CLUSTER_EPS) {
          cl.sumX += cand.x;
          cl.sumY += cand.y;
          cl.count += 1;
          cl.x = cl.sumX / cl.count;
          cl.y = cl.sumY / cl.count;
          merged = true;
          break;
        }
      }
      if (!merged) {
        clusters.push({ sumX: cand.x, sumY: cand.y, count: 1, x: cand.x, y: cand.y });
      }
    }

    // 4. 對每個候選聚類點計算四向射線數（僅射線 ≥ 3 為真正 T 字 / 十字同網匯流點）
    const netDots: GeometricJunctionDot[] = [];
    for (const cl of clusters) {
      let hasLeft = false;
      let hasRight = false;
      let hasUp = false;
      let hasDown = false;
      let hasBlue = false;
      let hasYellow = false;

      for (const h of hSegs) {
        if (Math.abs(h.y - cl.y) > COORD_EPS) continue;
        const touchesLeft = h.x1 <= cl.x - MIN_RAY_LEN && h.x2 >= cl.x - COORD_EPS;
        const touchesRight = h.x2 >= cl.x + MIN_RAY_LEN && h.x1 <= cl.x + COORD_EPS;
        if (touchesLeft) hasLeft = true;
        if (touchesRight) hasRight = true;
        if (touchesLeft || touchesRight) {
          if (h.color === 'AC_YELLOW') hasYellow = true;
          else hasBlue = true;
        }
      }

      for (const v of vSegs) {
        if (Math.abs(v.x - cl.x) > COORD_EPS) continue;
        const touchesUp = v.y1 <= cl.y - MIN_RAY_LEN && v.y2 >= cl.y - COORD_EPS;
        const touchesDown = v.y2 >= cl.y + MIN_RAY_LEN && v.y1 <= cl.y + COORD_EPS;
        if (touchesUp) hasUp = true;
        if (touchesDown) hasDown = true;
        if (touchesUp || touchesDown) {
          if (v.color === 'AC_YELLOW') hasYellow = true;
          else hasBlue = true;
        }
      }

      const rayCount =
        (hasLeft ? 1 : 0) + (hasRight ? 1 : 0) + (hasUp ? 1 : 0) + (hasDown ? 1 : 0);

      if (rayCount >= 3) {
        const dotColor: JunctionDotColor =
          hasBlue && hasYellow ? 'MIXED' : hasYellow ? 'AC_YELLOW' : 'DC_BLUE';
        // 避免極近重複（≤ 6px）
        const alreadyNear = netDots.some(
          (d) => Math.hypot(d.x - cl.x, d.y - cl.y) <= 6,
        );
        if (!alreadyNear) {
          netDots.push({
            x: Math.round(cl.x * 10) / 10,
            y: Math.round(cl.y * 10) / 10,
            color: dotColor,
            netId,
            rayCount,
          });
        }
      }
    }

    // 5. 標記已被母線 T 字點覆蓋的端點（同電位且正交對齊於 32px 內），避免雙重圓點
    for (const [pinId, pinPt] of pinPositions.entries()) {
      for (const dot of netDots) {
        const dx = Math.abs(dot.x - pinPt.x);
        const dy = Math.abs(dot.y - pinPt.y);
        const alignedVertical = dx <= CLUSTER_EPS && dy <= PIN_COVER_DIST;
        const alignedHorizontal = dy <= CLUSTER_EPS && dx <= PIN_COVER_DIST;
        if (alignedVertical || alignedHorizontal) {
          pinsCoveredByBusDot.add(pinId);
          break;
        }
      }
    }

    allDots.push(...netDots);
  }

  return { dots: allDots, pinsCoveredByBusDot };
}
