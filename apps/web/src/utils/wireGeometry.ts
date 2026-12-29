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

/** 畫布大型硬體外殼障礙區（PLC / PSU / AC / XPS-AF / HMI Power） */
export interface ObstacleRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RoutedWiringLayout {
  paths: Map<string, RoutedWirePath>;
  junctions: JunctionComputationResult;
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

/* ============================================================================
 * Phase 4.3：關卡 1 走線引擎三大升級（避障繞行 ＋ 異電位平行分軌 ＋ 十字圓弧跨線）
 * ============================================================================ */

const OBSTACLE_CORRIDOR_PAD = 14;
const EXIT_STUB_LEN = 14;
const PARALLEL_LANE_PITCH = 9;
const PARALLEL_CLUSTER_TOL = 3;
const BRIDGE_ARC_RADIUS = 6;
const BRIDGE_CLEARANCE_PX = 8;

function pinExitPoint(anchor: PinAnchor, stub = EXIT_STUB_LEN): Point2D {
  switch (anchor.side) {
    case 'top':
      return { x: anchor.x, y: anchor.y - stub };
    case 'bottom':
      return { x: anchor.x, y: anchor.y + stub };
    case 'left':
      return { x: anchor.x - stub, y: anchor.y };
    case 'right':
      return { x: anchor.x + stub, y: anchor.y };
  }
}

/** 嚴格判定正交線段 (a -> b) 是否穿越障礙矩形內部（僅切過邊界不計為穿越） */
export function segmentIntersectsObstacle(
  a: Point2D,
  b: Point2D,
  obs: ObstacleRect,
  inset = 1,
): boolean {
  const rx1 = obs.x + inset;
  const ry1 = obs.y + inset;
  const rx2 = obs.x + obs.width - inset;
  const ry2 = obs.y + obs.height - inset;
  if (rx2 <= rx1 || ry2 <= ry1) return false;

  if (Math.abs(a.y - b.y) <= COORD_EPS) {
    const y = (a.y + b.y) / 2;
    if (y <= ry1 || y >= ry2) return false;
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x);
    return x2 > rx1 && x1 < rx2;
  }
  if (Math.abs(a.x - b.x) <= COORD_EPS) {
    const x = (a.x + b.x) / 2;
    if (x <= rx1 || x >= rx2) return false;
    const y1 = Math.min(a.y, b.y);
    const y2 = Math.max(a.y, b.y);
    return y2 > ry1 && y1 < ry2;
  }
  return false;
}

function polylineIntersectsAnyObstacle(
  pts: ReadonlyArray<Point2D>,
  obstacles: ReadonlyArray<ObstacleRect>,
): boolean {
  if (obstacles.length === 0) return false;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    for (const obs of obstacles) {
      if (segmentIntersectsObstacle(a, b, obs)) {
        return true;
      }
    }
  }
  return false;
}

function routeOrthogonalFallback(a: PinAnchor, b: PinAnchor): Point2D[] {
  const sa = pinExitPoint(a);
  const sb = pinExitPoint(b);
  const isAVert = a.side === 'top' || a.side === 'bottom';
  const isBVert = b.side === 'top' || b.side === 'bottom';

  if (isAVert && !isBVert) {
    return simplifyCollinearPoints([a, sa, { x: sb.x, y: sa.y }, sb, b]);
  }
  if (!isAVert && isBVert) {
    return simplifyCollinearPoints([a, sa, { x: sa.x, y: sb.y }, sb, b]);
  }
  if (!isAVert && !isBVert) {
    const midX = Math.round(((sa.x + sb.x) / 2) * 10) / 10;
    return simplifyCollinearPoints([a, sa, { x: midX, y: sa.y }, { x: midX, y: sb.y }, sb, b]);
  }
  const midY = Math.round(((sa.y + sb.y) / 2) * 10) / 10;
  return simplifyCollinearPoints([a, sa, { x: sa.x, y: midY }, { x: sb.x, y: midY }, sb, b]);
}

function uniqueSortedCoords(vals: number[]): number[] {
  const sorted = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    const r = Math.round(v * 10) / 10;
    if (out.length === 0 || Math.abs(r - out[out.length - 1]!) > 1.0) {
      out.push(r);
    }
  }
  return out;
}

/**
 * 基於大型硬體障礙區外圍走廊之確定性正交避障最短路徑（Dijkstra：曼哈頓長度 ＋ 轉彎懲罰）。
 * 保證導線自端子垂直延伸出線段後沿外圍安全走廊繞行，絕不貫穿 PLC 或電源供應器外殼內部。
 */
function routeAvoidingObstacles(
  a: PinAnchor,
  b: PinAnchor,
  obstacles: ReadonlyArray<ObstacleRect>,
): Point2D[] {
  const start = pinExitPoint(a);
  const goal = pinExitPoint(b);

  const xsRaw: number[] = [start.x, goal.x];
  const ysRaw: number[] = [start.y, goal.y];
  for (const obs of obstacles) {
    xsRaw.push(obs.x - OBSTACLE_CORRIDOR_PAD, obs.x + obs.width + OBSTACLE_CORRIDOR_PAD);
    ysRaw.push(obs.y - OBSTACLE_CORRIDOR_PAD, obs.y + obs.height + OBSTACLE_CORRIDOR_PAD);
  }
  const xs = uniqueSortedCoords(xsRaw);
  const ys = uniqueSortedCoords(ysRaw);

  const findNearestIdx = (arr: number[], target: number): number => {
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < arr.length; i += 1) {
      const d = Math.abs(arr[i]! - target);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const sxi = findNearestIdx(xs, start.x);
  const syi = findNearestIdx(ys, start.y);
  const gxi = findNearestIdx(xs, goal.x);
  const gyi = findNearestIdx(ys, goal.y);

  const cols = xs.length;
  const rows = ys.length;
  // state = ((yi * cols + xi) << 1) | dir (0 = came horizontally, 1 = came vertically)
  const totalStates = cols * rows * 2;
  const dist = new Float64Array(totalStates);
  dist.fill(Number.POSITIVE_INFINITY);
  const prevState = new Int32Array(totalStates);
  prevState.fill(-1);
  const visited = new Uint8Array(totalStates);

  const encode = (xi: number, yi: number, dir: number): number =>
    ((yi * cols + xi) << 1) | dir;

  const initDir = a.side === 'left' || a.side === 'right' ? 0 : 1;
  const s0 = encode(sxi, syi, initDir);
  const s1 = encode(sxi, syi, 1 - initDir);
  dist[s0] = 0;
  dist[s1] = 8;

  const open: number[] = [s0, s1];
  const BEND_PENALTY = 26;

  const isEdgeBlocked = (p1: Point2D, p2: Point2D): boolean => {
    for (const obs of obstacles) {
      if (segmentIntersectsObstacle(p1, p2, obs, 0.5)) return true;
    }
    return false;
  };

  let goalBestState = -1;
  let goalBestDist = Number.POSITIVE_INFINITY;

  while (open.length > 0) {
    // 取出目前最小 cost 狀態（節點總數 ≤ 300，線性掃描零額外堆積配置）
    let bestPos = 0;
    let bestCost = dist[open[0]!]!;
    for (let i = 1; i < open.length; i += 1) {
      const c = dist[open[i]!]!;
      if (c < bestCost) {
        bestCost = c;
        bestPos = i;
      }
    }
    const cur = open[bestPos]!;
    open[bestPos] = open[open.length - 1]!;
    open.pop();

    if (visited[cur]) continue;
    visited[cur] = 1;
    if (bestCost >= goalBestDist) continue;

    const dir = cur & 1;
    const cell = cur >> 1;
    const xi = cell % cols;
    const yi = Math.floor(cell / cols);

    if (xi === gxi && yi === gyi) {
      if (bestCost < goalBestDist) {
        goalBestDist = bestCost;
        goalBestState = cur;
      }
      continue;
    }

    const curPt: Point2D = { x: xs[xi]!, y: ys[yi]! };
    const neighbors: Array<{ nxi: number; nyi: number; ndir: number }> = [];
    if (xi > 0) neighbors.push({ nxi: xi - 1, nyi: yi, ndir: 0 });
    if (xi + 1 < cols) neighbors.push({ nxi: xi + 1, nyi: yi, ndir: 0 });
    if (yi > 0) neighbors.push({ nxi: xi, nyi: yi - 1, ndir: 1 });
    if (yi + 1 < rows) neighbors.push({ nxi: xi, nyi: yi + 1, ndir: 1 });

    for (const nb of neighbors) {
      const nxtPt: Point2D = { x: xs[nb.nxi]!, y: ys[nb.nyi]! };
      if (isEdgeBlocked(curPt, nxtPt)) continue;

      const stepLen = Math.abs(nxtPt.x - curPt.x) + Math.abs(nxtPt.y - curPt.y);
      const bend = nb.ndir === dir ? 0 : BEND_PENALTY;
      const candCost = bestCost + stepLen + bend;
      const nxtState = encode(nb.nxi, nb.nyi, nb.ndir);
      if (candCost < dist[nxtState]!) {
        dist[nxtState] = candCost;
        prevState[nxtState] = cur;
        open.push(nxtState);
      }
    }
  }

  if (goalBestState < 0) {
    return routeOrthogonalFallback(a, b);
  }

  const gridPts: Point2D[] = [];
  let trace = goalBestState;
  while (trace >= 0) {
    const cell = trace >> 1;
    const xi = cell % cols;
    const yi = Math.floor(cell / cols);
    gridPts.push({ x: xs[xi]!, y: ys[yi]! });
    trace = prevState[trace]!;
  }
  gridPts.reverse();

  return simplifyCollinearPoints([a, start, ...gridPts, goal, b]);
}

function buildNetIdByEdge(edges: ReadonlyArray<SimpleWireEdge>): Map<string, string> {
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

interface TrackSegRef {
  edgeId: string;
  netId: string;
  segIdx: number;
  coord: number;
  spanMin: number;
  spanMax: number;
}

function spansOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return Math.min(a2, b2) - Math.max(a1, b1) > 2.0;
}

/**
 * 異電位平行線段防重疊分軌（固定 9px 間隔，保持同電位母線完全共線、絕不推進障礙區內部）。
 */
function separateDifferentNetParallelTracks(
  polyByEdge: Map<string, Point2D[]>,
  netIdByEdge: ReadonlyMap<string, string>,
  obstacles: ReadonlyArray<ObstacleRect>,
): void {
  const applyAxisPass = (axis: 'H' | 'V'): void => {
    const segs: TrackSegRef[] = [];
    for (const [edgeId, pts] of polyByEdge.entries()) {
      const netId = netIdByEdge.get(edgeId) ?? edgeId;
      // 僅對內段（首尾端點皆非鎖死接腳）平移，確保螺絲端點不動且同電位短支線不被破壞
      for (let i = 1; i < pts.length - 2; i += 1) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        if (axis === 'H' && Math.abs(a.y - b.y) <= COORD_EPS && Math.abs(a.x - b.x) > 4) {
          segs.push({
            edgeId,
            netId,
            segIdx: i,
            coord: (a.y + b.y) / 2,
            spanMin: Math.min(a.x, b.x),
            spanMax: Math.max(a.x, b.x),
          });
        } else if (axis === 'V' && Math.abs(a.x - b.x) <= COORD_EPS && Math.abs(a.y - b.y) > 4) {
          segs.push({
            edgeId,
            netId,
            segIdx: i,
            coord: (a.x + b.x) / 2,
            spanMin: Math.min(a.y, b.y),
            spanMax: Math.max(a.y, b.y),
          });
        }
      }
    }

    if (segs.length < 2) return;
    segs.sort((a, b) => a.coord - b.coord);

    // 依座標聚類（±3px）
    const clusters: TrackSegRef[][] = [];
    for (const s of segs) {
      const last = clusters[clusters.length - 1];
      if (last && Math.abs(s.coord - last[0]!.coord) <= PARALLEL_CLUSTER_TOL) {
        last.push(s);
      } else {
        clusters.push([s]);
      }
    }

    const candidateOffsets = [
      PARALLEL_LANE_PITCH,
      -PARALLEL_LANE_PITCH,
      PARALLEL_LANE_PITCH * 2,
      -PARALLEL_LANE_PITCH * 2,
      PARALLEL_LANE_PITCH * 3,
      -PARALLEL_LANE_PITCH * 3,
    ];

    for (const cluster of clusters) {
      // 依 netId 分組並算出每個 net 的段數與跨距（多邊主母線優先佔 0 軌）
      const byNet = new Map<string, TrackSegRef[]>();
      for (const seg of cluster) {
        const list = byNet.get(seg.netId) ?? [];
        list.push(seg);
        byNet.set(seg.netId, list);
      }
      if (byNet.size < 2) continue;

      const netEntries = Array.from(byNet.entries()).sort((a, b) => {
        if (b[1].length !== a[1].length) return b[1].length - a[1].length;
        return a[0].localeCompare(b[0]);
      });

      const placedLanes: Array<{ coord: number; segs: TrackSegRef[] }> = [];
      for (const [, netSegs] of netEntries) {
        const baseCoord = netSegs[0]!.coord;
        const conflictsWithPlaced = (testCoord: number): boolean => {
          for (const pl of placedLanes) {
            if (Math.abs(pl.coord - testCoord) >= PARALLEL_LANE_PITCH - 1.5) continue;
            for (const s1 of netSegs) {
              for (const s2 of pl.segs) {
                if (spansOverlap(s1.spanMin, s1.spanMax, s2.spanMin, s2.spanMax)) {
                  return true;
                }
              }
            }
          }
          return false;
        };

        const hitsObstacle = (testCoord: number): boolean => {
          for (const s of netSegs) {
            const p1 =
              axis === 'H' ? { x: s.spanMin, y: testCoord } : { x: testCoord, y: s.spanMin };
            const p2 =
              axis === 'H' ? { x: s.spanMax, y: testCoord } : { x: testCoord, y: s.spanMax };
            for (const obs of obstacles) {
              if (segmentIntersectsObstacle(p1, p2, obs)) return true;
            }
          }
          return false;
        };

        let chosenCoord = baseCoord;
        if (conflictsWithPlaced(baseCoord)) {
          for (const off of candidateOffsets) {
            const cand = Math.round((baseCoord + off) * 10) / 10;
            if (!conflictsWithPlaced(cand) && !hitsObstacle(cand)) {
              chosenCoord = cand;
              break;
            }
          }
        }

        placedLanes.push({ coord: chosenCoord, segs: netSegs });
        if (Math.abs(chosenCoord - baseCoord) > 0.2) {
          for (const s of netSegs) {
            const pts = polyByEdge.get(s.edgeId);
            if (!pts) continue;
            const pA = pts[s.segIdx];
            const pB = pts[s.segIdx + 1];
            if (!pA || !pB) continue;
            if (axis === 'H') {
              pA.y = chosenCoord;
              pB.y = chosenCoord;
            } else {
              pA.x = chosenCoord;
              pB.x = chosenCoord;
            }
          }
        }
      }
    }
  };

  applyAxisPass('H');
  applyAxisPass('V');

  for (const [edgeId, pts] of polyByEdge.entries()) {
    polyByEdge.set(edgeId, simplifyCollinearPoints(pts));
  }
}

/**
 * 將純折線加上垂直穿越異電位水平線時之半圓弧跨線（圖 7 上半）：
 * - 圓弧統一向右微凸（下行 `A r r 0 0 1`、上行 `A r r 0 0 0`），半徑預設 6px；
 * - 邊界防呆 #2：距離轉角或同電位 T 字實心圓點 < 8px 時自動略過，相鄰交叉過近時自動縮小半徑防擠壓。
 */
function buildSvgPathWithBridgeArcs(
  pts: ReadonlyArray<Point2D>,
  edgeNetId: string,
  allHorizSegs: ReadonlyArray<{ netId: string; y: number; x1: number; x2: number }>,
  junctionDots: ReadonlyArray<GeometricJunctionDot>,
): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0]!.x} ${pts[0]!.y}`;

  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const isVertical =
      Math.abs(a.x - b.x) <= COORD_EPS && Math.abs(b.y - a.y) > BRIDGE_CLEARANCE_PX * 2;

    if (!isVertical) {
      d += ` L ${b.x} ${b.y}`;
      continue;
    }

    const vx = (a.x + b.x) / 2;
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);

    // 收集此垂直線段所有嚴格異電位十字交叉之 Y 座標
    const rawCrossYs: number[] = [];
    for (const h of allHorizSegs) {
      if (h.netId === edgeNetId) continue;
      if (vx < h.x1 + 3 || vx > h.x2 - 3) continue;
      if (h.y < minY + BRIDGE_CLEARANCE_PX || h.y > maxY - BRIDGE_CLEARANCE_PX) continue;
      // 避開鄰近任何 T 字實心圓點（< 8px 略過圓弧避免撞疊）
      const nearDot = junctionDots.some(
        (dot) => Math.hypot(dot.x - vx, dot.y - h.y) < BRIDGE_CLEARANCE_PX,
      );
      if (nearDot) continue;
      rawCrossYs.push(Math.round(h.y * 10) / 10);
    }

    if (rawCrossYs.length === 0) {
      d += ` L ${b.x} ${b.y}`;
      continue;
    }

    // 去重並按行進方向排序
    const goingDown = b.y > a.y;
    rawCrossYs.sort((u, v) => (goingDown ? u - v : v - u));
    const crossYs: number[] = [];
    for (const cy of rawCrossYs) {
      if (crossYs.length === 0 || Math.abs(cy - crossYs[crossYs.length - 1]!) > 2.0) {
        crossYs.push(cy);
      }
    }

    for (let k = 0; k < crossYs.length; k += 1) {
      const cy = crossYs[k]!;
      const distStart = Math.abs(cy - a.y);
      const distEnd = Math.abs(b.y - cy);
      const distPrev = k > 0 ? Math.abs(cy - crossYs[k - 1]!) / 2 - 1 : Number.POSITIVE_INFINITY;
      const distNext =
        k + 1 < crossYs.length
          ? Math.abs(crossYs[k + 1]! - cy) / 2 - 1
          : Number.POSITIVE_INFINITY;
      const safeR = Math.min(
        BRIDGE_ARC_RADIUS,
        distStart - 2,
        distEnd - 2,
        distPrev,
        distNext,
      );
      if (safeR < 3) continue;
      const r = Math.round(safeR * 10) / 10;
      if (goingDown) {
        const yBefore = Math.round((cy - r) * 10) / 10;
        const yAfter = Math.round((cy + r) * 10) / 10;
        d += ` L ${vx} ${yBefore} A ${r} ${r} 0 0 1 ${vx} ${yAfter}`;
      } else {
        const yBefore = Math.round((cy + r) * 10) / 10;
        const yAfter = Math.round((cy - r) * 10) / 10;
        d += ` L ${vx} ${yBefore} A ${r} ${r} 0 0 0 ${vx} ${yAfter}`;
      }
    }
    d += ` L ${b.x} ${b.y}`;
  }

  return d;
}

/**
 * Phase 4.3 關卡 1 統一正交走線管線：
 * 1. 共用單一母線（Shared Bus Y）＋ 2 端點直連；
 * 2. 障礙物避障重繞（繞開 PLC / PSU / AC / XPS-AF / HMI 外殼，保持端子出線留白）；
 * 3. 異電位平行線段 9px 自動分軌（同電位維持共線）；
 * 4. 計算同電位幾何 T 字實心圓點，並為異電位十字交叉垂直線繪製 6px 半圓弧跨線。
 */
export function routeAllOrthogonalWires(
  edges: ReadonlyArray<SimpleWireEdge>,
  pinPoints: ReadonlyMap<string, PinAnchor>,
  obstacles: ReadonlyArray<ObstacleRect> = [],
): RoutedWiringLayout {
  const paths = new Map<string, RoutedWirePath>();
  if (edges.length === 0) {
    return {
      paths,
      junctions: { dots: [], pinsCoveredByBusDot: new Set() },
    };
  }

  // Stage 1：Shared Bus Y 基礎路徑 ＋ 補齊其餘 2 端點側向正交折線
  const baseShared = computeSharedBusPaths(edges, pinPoints);
  const polyByEdge = new Map<string, Point2D[]>();

  for (const e of edges) {
    const a = pinPoints.get(e.from);
    const b = pinPoints.get(e.to);
    if (!a || !b) continue;

    const existing = baseShared.get(e.id);
    let pts: Point2D[] =
      existing !== undefined
        ? existing.points.map((p) => ({ ...p }))
        : routeOrthogonalFallback(a, b);

    // Stage A：若折線貫穿任一硬體外殼內部，改採外圍走廊正交避障最短路徑
    if (obstacles.length > 0 && polylineIntersectsAnyObstacle(pts, obstacles)) {
      pts = routeAvoidingObstacles(a, b, obstacles);
    }

    polyByEdge.set(e.id, pts);
  }

  // Stage B：異電位平行線段 9px 自動分軌防重疊
  const netIdByEdge = buildNetIdByEdge(edges);
  separateDifferentNetParallelTracks(polyByEdge, netIdByEdge, obstacles);

  // Stage C1：以乾淨純折線計算同電位幾何 T 字實心圓點（零受圓弧干擾）
  const junctionInputs: OrthogonalEdgeInput[] = [];
  const allHorizSegs: Array<{ netId: string; y: number; x1: number; x2: number }> = [];

  for (const e of edges) {
    const pts = polyByEdge.get(e.id);
    if (!pts || pts.length < 2) continue;
    const netId = netIdByEdge.get(e.id) ?? e.id;
    junctionInputs.push({
      id: e.id,
      fromPin: e.from,
      toPin: e.to,
      wireColor: e.wireColor === 'AC_YELLOW' ? 'AC_YELLOW' : 'DC_BLUE',
      points: pts,
    });
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p1 = pts[i]!;
      const p2 = pts[i + 1]!;
      if (Math.abs(p1.y - p2.y) <= COORD_EPS && Math.abs(p1.x - p2.x) >= MIN_SEG_LEN) {
        allHorizSegs.push({
          netId,
          y: (p1.y + p2.y) / 2,
          x1: Math.min(p1.x, p2.x),
          x2: Math.max(p1.x, p2.x),
        });
      }
    }
  }

  const junctions = computeOrthogonalJunctionDots(junctionInputs);

  // Stage C2：為垂直穿越異電位水平線之線段繪製 6px 圓弧跨線，保留精準中點標籤座標
  for (const e of edges) {
    const pts = polyByEdge.get(e.id);
    if (!pts || pts.length < 2) continue;
    const netId = netIdByEdge.get(e.id) ?? e.id;
    const svgPath = buildSvgPathWithBridgeArcs(
      pts,
      netId,
      allHorizSegs,
      junctions.dots,
    );
    const mid = computePathMidpoint(pts);
    paths.set(e.id, {
      svgPath,
      points: pts,
      labelX: mid.x,
      labelY: mid.y,
    });
  }

  return { paths, junctions };
}
