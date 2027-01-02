import type { Netlist, WireColor } from '@laddernet/core-wiring';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Position,
  useStore,
  ViewportPortal,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useRef } from 'react';
import {
  routeAllOrthogonalWires,
  type ObstacleRect,
  type PinAnchor,
  type PinSide,
  type RoutedWirePath,
} from '../../utils/wireGeometry.js';

export interface OrthogonalWireEdgeData extends Record<string, unknown> {
  wireColor: WireColor;
  isShortEdge: boolean;
  isWrongColor: boolean;
  routedPath?: RoutedWirePath;
  onUpdateWireColor: (edgeId: string, color: WireColor) => void;
  onRemoveWire: (edgeId: string) => void;
}

export function positionToPinSide(pos: Position): PinSide {
  switch (pos) {
    case Position.Top:
      return 'top';
    case Position.Bottom:
      return 'bottom';
    case Position.Left:
      return 'left';
    case Position.Right:
      return 'right';
  }
}

/**
 * 依據 React Flow nodeLookup 即時解析所有已放置端點之絕對座標與出線方向。
 * 供 Shared Bus Y 計算、MST 最短路徑重組與 T 字交點疊層三處單一來源共用！
 */
export function collectLivePinAnchors(
  nodeLookup: Map<
    string,
    {
      internals: {
        positionAbsolute: { x: number; y: number };
        handleBounds?: {
          source?: Array<{
            id?: string | null;
            x: number;
            y: number;
            width: number;
            height: number;
            position: Position;
          }> | null;
          target?: Array<{
            id?: string | null;
            x: number;
            y: number;
            width: number;
            height: number;
            position: Position;
          }> | null;
        };
      };
    }
  >,
  pinToNodeIdMap: ReadonlyMap<string, string>,
): Map<string, PinAnchor> {
  const result = new Map<string, PinAnchor>();
  for (const [pinId, nodeId] of pinToNodeIdMap.entries()) {
    const internalNode = nodeLookup.get(nodeId);
    if (!internalNode) continue;
    const handles = [
      ...(internalNode.internals.handleBounds?.source ?? []),
      ...(internalNode.internals.handleBounds?.target ?? []),
    ];
    const h = handles.find((item) => item.id === pinId);
    if (!h) continue;
    const abs = internalNode.internals.positionAbsolute;
    let x = abs.x + h.x;
    let y = abs.y + h.y;
    if (h.position === Position.Top) {
      x += h.width / 2;
    } else if (h.position === Position.Bottom) {
      x += h.width / 2;
      y += h.height;
    } else if (h.position === Position.Left) {
      y += h.height / 2;
    } else if (h.position === Position.Right) {
      x += h.width;
      y += h.height / 2;
    }
    result.set(pinId, { x, y, side: positionToPinSide(h.position) });
  }
  return result;
}

/**
 * Phase 3.2 + 3.6 自訂正交導線元件：
 * - 優先採用 computeSharedBusPaths() 產出之共用單一母線正交路徑（徹底杜絕雙層平行橫線與對向微折），
 *   無預設路徑時優雅退回 getSmoothStepPath(..., borderRadius: 0)。
 * - 18px 寬透明點擊／懸停感應帶，左鍵選中浮出中點微工具列（藍 DC / 黃 AC / × 刪除）。
 */
export function OrthogonalWireEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  selected,
  data,
}: EdgeProps<Edge<OrthogonalWireEdgeData, 'orthogonalWire'>>) {
  let edgePath: string;
  let labelX: number;
  let labelY: number;

  if (data?.routedPath !== undefined) {
    edgePath = data.routedPath.svgPath;
    labelX = data.routedPath.labelX;
    labelY = data.routedPath.labelY;
  } else {
    const [p, lx, ly] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 0,
    });
    edgePath = p;
    labelX = lx;
    labelY = ly;
  }

  const wireColor = data?.wireColor ?? 'DC_BLUE';

  return (
    <>
      <BaseEdge id={id} path={edgePath} style={style} interactionWidth={18} />
      {selected && data !== undefined && (
        <EdgeLabelRenderer>
          <div
            className="wire-midpoint-toolbar nodrag nopan"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            role="toolbar"
            aria-label="導線快速操作"
          >
            <button
              type="button"
              className={`wire-mid-btn is-dc ${wireColor === 'DC_BLUE' ? 'is-cur' : ''}`}
              title="切換為直流藍線 (DC)"
              onClick={(e) => {
                e.stopPropagation();
                data.onUpdateWireColor(id, 'DC_BLUE');
              }}
            >
              <span className="wire-swatch blue" /> 藍
            </button>
            <button
              type="button"
              className={`wire-mid-btn is-ac ${wireColor === 'AC_YELLOW' ? 'is-cur' : ''}`}
              title="切換為交流黃線 (AC)"
              onClick={(e) => {
                e.stopPropagation();
                data.onUpdateWireColor(id, 'AC_YELLOW');
              }}
            >
              <span className="wire-swatch yellow" /> 黃
            </button>
            <button
              type="button"
              className="wire-mid-btn is-del"
              title="刪除此導線（或對導線按右鍵直接秒刪）"
              onClick={(e) => {
                e.stopPropagation();
                data.onRemoveWire(id);
              }}
            >
              <IconX size={11} /> 刪
            </button>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const WIRING_EDGE_TYPES = {
  orthogonalWire: OrthogonalWireEdge,
};

interface WireJunctionOverlayProps {
  netlistEdges: Netlist['edges'];
  pinToNodeIdMap: Map<string, string>;
  onCoveredPinsChange: (pins: Set<string>) => void;
  onRoutedPathsChange: (paths: Map<string, RoutedWirePath>) => void;
  snapGuideX: number | null;
  snapGuideYRange: [number, number] | null;
}

/** 畫布上須列為導線繞行障礙區之大型硬體外殼節點 ID */
const HARDWARE_OBSTACLE_NODE_IDS = new Set([
  'plc_unit',
  'psu_unit',
  'ac_power_source',
  'sr_unit',
  'hmi_unit',
  'servo_drive',
  'loadcell_module',
  'dsw_module',
  'smc_unit',
  'inv_unit',
]);

/**
 * 邊界防呆 #2：自 React Flow nodeLookup 即時擷取常駐硬體外殼矩形，
 * 內縮 4px 排除最外緣螺絲端子列，確保既有課本示範接線進出端點工整不繞遠路。
 */
function collectObstacleRects(
  nodeLookup: Map<
    string,
    {
      internals: {
        positionAbsolute: { x: number; y: number };
      };
      measured?: { width?: number; height?: number };
    }
  >,
): ObstacleRect[] {
  const rects: ObstacleRect[] = [];
  for (const id of HARDWARE_OBSTACLE_NODE_IDS) {
    const n = nodeLookup.get(id);
    if (!n) continue;
    const w = n.measured?.width ?? 0;
    const h = n.measured?.height ?? 0;
    if (w < 24 || h < 24) continue;
    const pos = n.internals.positionAbsolute;
    rects.push({
      id,
      x: pos.x + 4,
      y: pos.y + 4,
      width: Math.max(16, w - 8),
      height: Math.max(16, h - 8),
    });
  }
  return rects;
}

/**
 * Phase 3.2 + 3.6 + 4.3 避障分軌圓弧同步器 ＋ 幾何 T 字交點實心圓點疊層 ＋ 垂直微磁吸導引線：
 * - 與 OrthogonalWireEdge 共用完全同一份 routeAllOrthogonalWires() 結果（避障 → 異電位 9px 分軌 → 十字 6px 圓弧跨線）。
 * - pointer-events: none，絕不干擾底層導線或端子互動。
 */
export function WireJunctionOverlay({
  netlistEdges,
  pinToNodeIdMap,
  onCoveredPinsChange,
  onRoutedPathsChange,
  snapGuideX,
  snapGuideYRange,
}: WireJunctionOverlayProps) {
  const layoutSig = useStore((s) => {
    let sig = '';
    s.nodeLookup.forEach((n, id) => {
      const p = n.internals.positionAbsolute;
      const w = Math.round(n.measured?.width ?? 0);
      const h = Math.round(n.measured?.height ?? 0);
      const hCount = n.internals.handleBounds?.source?.length ?? 0;
      sig += `${id}:${Math.round(p.x * 2)},${Math.round(p.y * 2)},${w}x${h},${hCount};`;
    });
    return sig;
  });
  const nodeLookup = useStore((s) => s.nodeLookup);

  const computed = useMemo(() => {
    const pinAnchors = collectLivePinAnchors(nodeLookup, pinToNodeIdMap);
    const obstacles = collectObstacleRects(nodeLookup);
    const layout = routeAllOrthogonalWires(netlistEdges, pinAnchors, obstacles);
    return {
      sharedPaths: layout.paths,
      junctions: layout.junctions,
    };
  }, [netlistEdges, pinToNodeIdMap, layoutSig, nodeLookup]);

  const prevCoveredKeyRef = useRef<string>('');
  useEffect(() => {
    const key = Array.from(computed.junctions.pinsCoveredByBusDot).sort().join(',');
    if (key !== prevCoveredKeyRef.current) {
      prevCoveredKeyRef.current = key;
      onCoveredPinsChange(computed.junctions.pinsCoveredByBusDot);
    }
  }, [computed.junctions.pinsCoveredByBusDot, onCoveredPinsChange]);

  const prevRoutedSigRef = useRef<string>('');
  useEffect(() => {
    let sig = '';
    computed.sharedPaths.forEach((v, k) => {
      sig += `${k}=${v.svgPath};`;
    });
    if (sig !== prevRoutedSigRef.current) {
      prevRoutedSigRef.current = sig;
      onRoutedPathsChange(computed.sharedPaths);
    }
  }, [computed.sharedPaths, onRoutedPathsChange]);

  const hasDots = computed.junctions.dots.length > 0;
  const hasSnapGuide = snapGuideX !== null && snapGuideYRange !== null;
  if (!hasDots && !hasSnapGuide) return null;

  return (
    <ViewportPortal>
      <svg className="wire-junction-overlay-svg" aria-hidden="true">
        {hasSnapGuide && (
          <line
            x1={snapGuideX}
            y1={snapGuideYRange[0]}
            x2={snapGuideX}
            y2={snapGuideYRange[1]}
            stroke="#38bdf8"
            strokeWidth={1.3}
            strokeDasharray="4 4"
            opacity={0.78}
          />
        )}
        {computed.junctions.dots.map((dot, idx) => {
          const fill =
            dot.color === 'MIXED'
              ? '#ef4444'
              : dot.color === 'AC_YELLOW'
                ? '#facc15'
                : '#38bdf8';
          return (
            <circle
              key={`${dot.netId}_${idx}_${dot.x}_${dot.y}`}
              cx={dot.x}
              cy={dot.y}
              r={dot.color === 'MIXED' ? 5.2 : 4.2}
              fill={fill}
              stroke="#090e1a"
              strokeWidth={1.3}
              className={dot.color === 'MIXED' ? 'jdot-svg-mixed' : 'jdot-svg-solid'}
            />
          );
        })}
      </svg>
    </ViewportPortal>
  );
}
