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
  computeOrthogonalJunctionDots,
  type OrthogonalEdgeInput,
} from '../../utils/wireGeometry.js';

export interface OrthogonalWireEdgeData extends Record<string, unknown> {
  wireColor: WireColor;
  isShortEdge: boolean;
  isWrongColor: boolean;
  onUpdateWireColor: (edgeId: string, color: WireColor) => void;
  onRemoveWire: (edgeId: string) => void;
}

/**
 * Phase 3.2 自訂正交導線元件：
 * - 直角正交折線（borderRadius: 0）＋ 18px 寬透明點擊／懸停感應帶
 * - 左鍵選中導線時，於線段中點浮出緊湊微工具列（藍 DC / 黃 AC / × 刪除）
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
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 0,
  });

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
}

/**
 * Phase 3.2 真正幾何 T 字交點實心圓點疊層（ViewportPortal + pointer-events: none）：
 * 僅於相同電氣網路的水平／垂直線段交會且四向射線 ≥ 3 處繪製同色實心小圓點，
 * 不同電位十字無連接交叉處嚴格不畫點。
 */
export function WireJunctionOverlay({
  netlistEdges,
  pinToNodeIdMap,
  onCoveredPinsChange,
}: WireJunctionOverlayProps) {
  const layoutSig = useStore((s) => {
    let sig = '';
    s.nodeLookup.forEach((n, id) => {
      const p = n.internals.positionAbsolute;
      const hCount = n.internals.handleBounds?.source?.length ?? 0;
      sig += `${id}:${Math.round(p.x)},${Math.round(p.y)},${hCount};`;
    });
    return sig;
  });
  const nodeLookup = useStore((s) => s.nodeLookup);

  const computed = useMemo(() => {
    const resolveHandlePoint = (
      pinId: string,
    ): { x: number; y: number; position: Position } | null => {
      const nodeId = pinToNodeIdMap.get(pinId);
      if (!nodeId) return null;
      const internalNode = nodeLookup.get(nodeId);
      if (!internalNode) return null;
      const handles = [
        ...(internalNode.internals.handleBounds?.source ?? []),
        ...(internalNode.internals.handleBounds?.target ?? []),
      ];
      const h = handles.find((item) => item.id === pinId);
      if (!h) return null;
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
      return { x, y, position: h.position };
    };

    const inputs: OrthogonalEdgeInput[] = [];
    for (const wire of netlistEdges) {
      const src = resolveHandlePoint(wire.from);
      const tgt = resolveHandlePoint(wire.to);
      if (src === null || tgt === null) continue;
      const [svgPath] = getSmoothStepPath({
        sourceX: src.x,
        sourceY: src.y,
        sourcePosition: src.position,
        targetX: tgt.x,
        targetY: tgt.y,
        targetPosition: tgt.position,
        borderRadius: 0,
      });
      inputs.push({
        id: wire.id,
        fromPin: wire.from,
        toPin: wire.to,
        wireColor: wire.wireColor === 'AC_YELLOW' ? 'AC_YELLOW' : 'DC_BLUE',
        svgPath,
      });
    }

    return computeOrthogonalJunctionDots(inputs);
  }, [netlistEdges, pinToNodeIdMap, layoutSig, nodeLookup]);

  const prevCoveredKeyRef = useRef<string>('');
  useEffect(() => {
    const key = Array.from(computed.pinsCoveredByBusDot).sort().join(',');
    if (key !== prevCoveredKeyRef.current) {
      prevCoveredKeyRef.current = key;
      onCoveredPinsChange(computed.pinsCoveredByBusDot);
    }
  }, [computed.pinsCoveredByBusDot, onCoveredPinsChange]);

  if (computed.dots.length === 0) return null;

  return (
    <ViewportPortal>
      <svg
        className="wire-junction-overlay-svg"
        aria-hidden="true"
      >
        {computed.dots.map((dot, idx) => {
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

