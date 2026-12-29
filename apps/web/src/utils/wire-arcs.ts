/**
 * 關卡 1 正交導線引擎 — SVG 路徑解析、同電位四向射線幾何 T 字圓點與異電位十字圓弧跨線。
 */

import {
  CLUSTER_EPS,
  COORD_EPS,
  MIN_RAY_LEN,
  MIN_SEG_LEN,
  PIN_COVER_DIST,
  type GeometricJunctionDot,
  type JunctionComputationResult,
  type JunctionDotColor,
  type OrthogonalEdgeInput,
  type Point2D,
  type WireDomainColor,
} from './wire-bus.js';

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

const BRIDGE_ARC_RADIUS = 6;
const BRIDGE_CLEARANCE_PX = 8;

/**
 * 解析正交 SVG 路徑為折線頂點陣列（支援 M、L、H、V、Q 指令）。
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
 * 計算全部同電位幾何 T 字交點實心圓點（四向射線 ≥ 3 處畫點，異電位十字交叉零誤點）。
 */
export function computeOrthogonalJunctionDots(
  edges: ReadonlyArray<OrthogonalEdgeInput>,
): JunctionComputationResult {
  if (edges.length === 0) {
    return { dots: [], pinsCoveredByBusDot: new Set() };
  }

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

  const allDots: GeometricJunctionDot[] = [];
  const pinsCoveredByBusDot = new Set<string>();

  for (const [rootIdx, edgeIndices] of netGroups.entries()) {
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
        const alreadyNear = netDots.some((d) => Math.hypot(d.x - cl.x, d.y - cl.y) <= 6);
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

/**
 * 將純折線加上垂直穿越異電位水平線時之半圓弧跨線（6px 向右微凸，距離轉角或圓點 < 8px 自動避讓）。
 */
export function buildSvgPathWithBridgeArcs(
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

    const rawCrossYs: number[] = [];
    for (const h of allHorizSegs) {
      if (h.netId === edgeNetId) continue;
      if (vx < h.x1 + 3 || vx > h.x2 - 3) continue;
      if (h.y < minY + BRIDGE_CLEARANCE_PX || h.y > maxY - BRIDGE_CLEARANCE_PX) continue;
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
