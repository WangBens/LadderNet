/**
 * 關卡 1 純 TypeScript 正交導線引擎統一外觀層（Facade）：
 * 拆分委派至 wire-bus.ts（MST / Shared Bus）、wire-avoidance.ts（避障 / 平行分軌）與 wire-arcs.ts（T 字圓點 / 圓弧跨線），
 * 對外 100% 維持既有匯出契約零破壞。
 */

import {
  buildSvgPathWithBridgeArcs,
  computeOrthogonalJunctionDots,
  parseOrthogonalPath,
} from './wire-arcs.js';
import {
  polylineIntersectsAnyObstacle,
  routeAvoidingObstacles,
  routeOrthogonalFallback,
  segmentIntersectsObstacle,
  separateDifferentNetParallelTracks,
} from './wire-avoidance.js';
import {
  arePinsInSameNet,
  buildNetIdByEdge,
  computePathMidpoint,
  computeSharedBusPaths,
  COORD_EPS,
  MIN_SEG_LEN,
  rebalanceSameColorNetMst,
  type GeometricJunctionDot,
  type JunctionComputationResult,
  type JunctionDotColor,
  type ObstacleRect,
  type OrthogonalEdgeInput,
  type PinAnchor,
  type PinSide,
  type Point2D,
  type RoutedWirePath,
  type RoutedWiringLayout,
  type SimpleWireEdge,
  type WireDomainColor,
} from './wire-bus.js';

export {
  arePinsInSameNet,
  computeOrthogonalJunctionDots,
  computeSharedBusPaths,
  parseOrthogonalPath,
  rebalanceSameColorNetMst,
  segmentIntersectsObstacle,
  type GeometricJunctionDot,
  type JunctionComputationResult,
  type JunctionDotColor,
  type ObstacleRect,
  type OrthogonalEdgeInput,
  type PinAnchor,
  type PinSide,
  type Point2D,
  type RoutedWirePath,
  type RoutedWiringLayout,
  type SimpleWireEdge,
  type WireDomainColor,
};

/**
 * 關卡 1 統一正交走線管線：
 * 1. 共用單一母線（Shared Bus Y）＋ 2 端點直連；
 * 2. 障礙物避障重繞（繞開硬體外殼，保持端子出線留白）；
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

    if (obstacles.length > 0 && polylineIntersectsAnyObstacle(pts, obstacles)) {
      pts = routeAvoidingObstacles(a, b, obstacles);
    }

    polyByEdge.set(e.id, pts);
  }

  const netIdByEdge = buildNetIdByEdge(edges);
  separateDifferentNetParallelTracks(polyByEdge, netIdByEdge, obstacles);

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
