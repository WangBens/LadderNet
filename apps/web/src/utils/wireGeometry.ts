/**
 * Phase 3.2：純 TypeScript 正交導線幾何 T 字接點解析引擎（零 DOM 依賴，支援單元測試）
 *
 * 規則（對齊工業配線標準複線圖）：
 * 1. 先以 Union-Find 依共用端點將導線分入同一電氣網路（netId）。
 * 2. 僅比對「相同 netId」內的水平／垂直線段交點與端點（容差 ±1.5px）。
 * 3. 於交點統計同網路四向射線（上／下／左／右，最小伸出長度 2px）：
 *    - 射線數 ≥ 3（T 字分岔 ┴ ┬ ├ ┤ 或同電位四向 + 匯流）→ 繪製同色實心小圓點（藍／黃／混接紅）。
 *    - 射線數 ≤ 2（90° L 轉角或單純直線段）→ 不畫點。
 *    - 不同 netId 之間的十字交叉（無電氣連接）→ 永不比對，絕不誤畫圓點！
 */

export interface Point2D {
  x: number;
  y: number;
}

export type WireDomainColor = 'DC_BLUE' | 'AC_YELLOW';
export type JunctionDotColor = 'DC_BLUE' | 'AC_YELLOW' | 'MIXED';

export interface OrthogonalEdgeInput {
  id: string;
  fromPin: string;
  toPin: string;
  wireColor: WireDomainColor;
  /** 由 getSmoothStepPath(..., borderRadius: 0) 產出之 SVG path 字串 */
  svgPath?: string;
  /** 或直接傳入折線頂點序列（供測試與非 SVG 場景使用） */
  points?: ReadonlyArray<Point2D>;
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
  /** 已於鄰近母線（≤ 30px 正交對齊）畫出幾何 T 字點之端點，供端子元件避免重複畫雙點 */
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
