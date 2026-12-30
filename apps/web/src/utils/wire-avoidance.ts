/**
 * 關卡 1 正交導線引擎 — 硬體外殼避障最短路徑與異電位平行分軌防重疊。
 */

import {
  COORD_EPS,
  simplifyCollinearPoints,
  type ObstacleRect,
  type PinAnchor,
  type Point2D,
} from './wire-bus.js';

const OBSTACLE_CORRIDOR_PAD = 20;
const EXIT_STUB_LEN = 18;
const PARALLEL_LANE_PITCH = 14;
const PARALLEL_CLUSTER_TOL = 4;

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

export function polylineIntersectsAnyObstacle(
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

export function routeOrthogonalFallback(a: PinAnchor, b: PinAnchor): Point2D[] {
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
 */
export function routeAvoidingObstacles(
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
export function separateDifferentNetParallelTracks(
  polyByEdge: Map<string, Point2D[]>,
  netIdByEdge: ReadonlyMap<string, string>,
  obstacles: ReadonlyArray<ObstacleRect>,
): void {
  const applyAxisPass = (axis: 'H' | 'V'): void => {
    const segs: TrackSegRef[] = [];
    for (const [edgeId, pts] of polyByEdge.entries()) {
      const netId = netIdByEdge.get(edgeId) ?? edgeId;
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
