import type { Q1PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import {
  analyzeWireColors,
  type Netlist,
  type WireColor,
  type WiringSolveResult,
} from '@laddernet/core-wiring';
import {
  Background,
  BaseEdge,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  useStore,
  ViewportPortal,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  IconAlertOctagon,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconFocusCentered,
  IconHelp,
  IconPlayerTrackNext,
  IconPlus,
  IconRefresh,
  IconSwitchHorizontal,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  PLC_COM_GROUPS,
  PLC_INPUT_ADDRESSES,
  Q1_COMPONENT_BY_ID,
  Q1_COMPONENT_CATALOG,
  type PlacedComponentState,
  type Q1ComponentId,
} from '../store/wiringCatalog.js';
import {
  computeOrthogonalJunctionDots,
  type OrthogonalEdgeInput,
} from '../utils/wireGeometry.js';
import {
  BzSymbolSvg,
  CosSymbolSvg,
  McAuxSymbolSvg,
  McCoilSymbolSvg,
  MiniContactIconSvg,
  PbSymbolSvg,
  PlSymbolSvg,
  SrContactSymbolSvg,
  ThSymbolSvg,
} from './ElectricalSymbols.js';

export type PinJunctionState = 'NONE' | 'DC_BLUE' | 'AC_YELLOW' | 'MIXED';
export type SrRemoteLink = 'EMO_IN' | 'MC_OUT';

interface BoardInteractionContextValue {
  pendingPinId: string | null;
  snappedTargetPinId: string | null;
  junctionByPin: Record<string, PinJunctionState>;
  pinsCoveredByBusDot: Set<string>;
  hoveredSrLink: SrRemoteLink | null;
  setHoveredSrLink: (link: SrRemoteLink | null) => void;
  onPinShortClick: (pinId: string) => void;
  onQuickPlaceSrRemote: (link: SrRemoteLink) => void;
}

const BoardInteractionContext = createContext<BoardInteractionContextValue>({
  pendingPinId: null,
  snappedTargetPinId: null,
  junctionByPin: {},
  pinsCoveredByBusDot: new Set(),
  hoveredSrLink: null,
  setHoveredSrLink: () => {},
  onPinShortClick: () => {},
  onQuickPlaceSrRemote: () => {},
});

interface TerminalHandleProps {
  pinId: string;
  position: Position;
  className?: string;
  style?: CSSProperties;
  compactHit?: boolean;
  isShort?: boolean;
  isActive?: boolean;
  title?: string;
}

/**
 * Phase 3.2 統一接線端點 Handle：
 * - 透過 ::before 提供 26×26px（緊湊區 22×22px）透明擴大感應熱區 + nodrag 防誤拖節點
 * - 精準區分短按（位移 < 5px 進入 Click-to-Connect 24px 磁吸預覽）與拖曳（位移 ≥ 5px 走 React Flow onConnect）
 * - 母線已畫出幾何 T 字實心圓點之端點保持俐落空心圓，避免雙重圓點雜亂（混接錯誤仍一律閃紅警示）
 */
function TerminalHandle({
  pinId,
  position,
  className = '',
  style,
  compactHit = false,
  isShort = false,
  isActive = false,
  title,
}: TerminalHandleProps) {
  const {
    pendingPinId,
    snappedTargetPinId,
    junctionByPin,
    pinsCoveredByBusDot,
    onPinShortClick,
  } = useContext(BoardInteractionContext);

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const junction = junctionByPin[pinId] ?? 'NONE';
  const isPending = pendingPinId === pinId;
  const isSnapTarget = snappedTargetPinId === pinId;

  // 若母線交點已於鄰近繪製同色幾何 T 字點，端點本身不再疊畫重複圓點（MIXED 危險警示一律保留）
  const showPinFallbackDot =
    junction === 'MIXED' || (junction !== 'NONE' && !pinsCoveredByBusDot.has(pinId));

  const junctionClass = !showPinFallbackDot
    ? ''
    : junction === 'DC_BLUE'
      ? 'is-jdot-blue'
      : junction === 'AC_YELLOW'
        ? 'is-jdot-yellow'
        : junction === 'MIXED'
          ? 'is-jdot-mixed'
          : '';

  const handlePointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (start === null) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist < 5) {
      e.stopPropagation();
      onPinShortClick(pinId);
    }
  };

  return (
    <Handle
      type="source"
      position={position}
      id={pinId}
      style={style}
      data-pin-id={pinId}
      data-junction={junction}
      title={
        title ??
        (isPending
          ? `已選起點 ${pinId}，移動至目標端點附近自動磁吸連線（Esc 取消）`
          : `點擊或拖曳端點 ${pinId} 拉線`)
      }
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onClick={(e: ReactMouseEvent) => {
        // 阻止短按泡泡觸發父節點選取或畫布取消事件（實際連線邏輯已於 onPointerUp < 5px 處理）
        e.stopPropagation();
      }}
      className={[
        'fx-handle',
        'nodrag',
        compactHit ? 'is-compact-hit' : '',
        className,
        isActive ? 'is-active' : '',
        isShort ? 'is-short' : '',
        isPending ? 'is-pending' : '',
        isSnapTarget ? 'is-snap-target' : '',
        junctionClass,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

interface OrthogonalWireEdgeData extends Record<string, unknown> {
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
function OrthogonalWireEdge({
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

const EDGE_TYPES = {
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
function WireJunctionOverlay({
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

interface PlcUnitNodeData extends Record<string, unknown> {
  xState: Record<string, boolean>;
  yState: Record<string, boolean>;
  shortNodeIds: string[];
  polarityLabel: string;
  plcAcPowered: boolean;
  allowPlcInternalDc24v: boolean;
}

interface AcSourceNodeData extends Record<string, unknown> {
  shortNodeIds: string[];
}

interface PsuUnitNodeData extends Record<string, unknown> {
  psuAcPowered: boolean;
  shortNodeIds: string[];
}

interface SrUnitNodeData extends Record<string, unknown> {
  srDcPowered: boolean;
  srPolarityReversed: boolean;
  safeReady: boolean;
  shortNodeIds: string[];
}

interface SymbolDeviceNodeData extends Record<string, unknown> {
  compId: Q1ComponentId;
  contactType?: 'NO' | 'NC';
  active: boolean;
  cosPosition: '1' | '2';
  shortNodeIds: string[];
  onToggleContactType: (id: Q1ComponentId) => void;
  onRemoveComponent: (id: Q1ComponentId) => void;
}

type WiringCanvasNode =
  | Node<PlcUnitNodeData, 'plcUnit'>
  | Node<AcSourceNodeData, 'acSource'>
  | Node<PsuUnitNodeData, 'psuUnit'>
  | Node<SrUnitNodeData, 'srUnit'>
  | Node<SymbolDeviceNodeData, 'elecSymbol'>;

function ScrewVisual({ short, ac }: { short?: boolean; ac?: boolean }) {
  return (
    <span
      className={`fx-screw ${ac ? 'is-ac' : ''} ${short ? 'is-short' : ''}`}
      aria-hidden="true"
    />
  );
}

/**
 * 盤內常駐主體 1（Phase 3.2 重製，對齊附圖二）：
 * 標題與「控制電源」合併於頂部，讓 R1/L 與 T1/N 十字螺絲及出線端點直接切齊外框底緣，
 * 黃線自端子正下方清楚直出，徹底杜絕卡片外框或文字遮擋導線！
 */
function AcSourceNode({ data }: NodeProps<Node<AcSourceNodeData, 'acSource'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const lShort = shortSet.has('pwr_ac_l');
  const nShort = shortSet.has('pwr_ac_n');

  return (
    <div className="ac-source-box is-flush-bottom">
      <div className="ac-source-head">
        <strong>AC 220V</strong>
        <span>控制電源</span>
      </div>
      <div className="ac-source-pins is-horizontal is-flush">
        <div className={`ac-source-col is-flush ${lShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">R1 / L</span>
          <ScrewVisual ac short={lShort} />
          <TerminalHandle
            pinId="pwr_ac_l"
            position={Position.Bottom}
            className="bottom is-ac-pin is-flush-edge"
            isShort={lShort}
            title="單一控制電源 AC 220V 相線 R1 / L（交流黃線）"
          />
        </div>
        <div className={`ac-source-col is-flush ${nShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">T1 / N</span>
          <ScrewVisual ac short={nShort} />
          <TerminalHandle
            pinId="pwr_ac_n"
            position={Position.Bottom}
            className="bottom is-ac-pin is-flush-edge"
            isShort={nShort}
            title="單一控制電源 AC 220V 中性線 T1 / N（交流黃線）"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 2：課本直立藍框 DC 24V POWER 電源供應器（左側由上而下 5 顆十字螺絲 L / N / G / 24V / 0V）
 */
function PsuUnitNode({ data }: NodeProps<Node<PsuUnitNodeData, 'psuUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const acLShort = shortSet.has('psu_ac_l');
  const acNShort = shortSet.has('psu_ac_n');
  const dcPosShort = shortSet.has('psu_dc_pos');
  const dcGndShort = shortSet.has('psu_dc_gnd');

  const rows: ReadonlyArray<{
    key: string;
    label: string;
    pinId?: string;
    kind: 'AC' | 'GND' | 'DC';
    short?: boolean;
    active?: boolean;
    title: string;
  }> = [
    {
      key: 'L',
      label: 'L',
      pinId: 'psu_ac_l',
      kind: 'AC',
      short: acLShort,
      title: 'DC 24V POWER 交流輸入 L（交流黃線）',
    },
    {
      key: 'N',
      label: 'N',
      pinId: 'psu_ac_n',
      kind: 'AC',
      short: acNShort,
      title: 'DC 24V POWER 交流輸入 N（交流黃線）',
    },
    {
      key: 'G',
      label: 'G',
      kind: 'GND',
      title: 'DC 24V POWER 接地端子 G',
    },
    {
      key: '24V',
      label: '24V',
      pinId: 'psu_dc_pos',
      kind: 'DC',
      short: dcPosShort,
      active: data.psuAcPowered,
      title: 'DC 24V POWER 直流正極 24V（直流藍線，接安全電驛 A1）',
    },
    {
      key: '0V',
      label: '0V',
      pinId: 'psu_dc_gnd',
      kind: 'DC',
      short: dcGndShort,
      active: data.psuAcPowered,
      title: 'DC 24V POWER 直流負極 0V（直流藍線，接安全電驛 A2）',
    },
  ];

  return (
    <div className={`psu-textbook-box ${data.psuAcPowered ? 'is-powered' : 'is-unpowered'}`}>
      <div className="psu-tb-strip">
        {rows.map((row) => (
          <div
            key={row.key}
            className={`psu-tb-row kind-${row.kind.toLowerCase()} ${row.short ? 'is-short' : ''}`}
          >
            {row.pinId !== undefined && (
              <TerminalHandle
                pinId={row.pinId}
                position={Position.Left}
                className={`left ${row.kind === 'AC' ? 'is-ac-pin' : 'is-dc-pin'}`}
                isActive={row.active}
                isShort={row.short}
                title={row.title}
              />
            )}
            <div className="psu-tb-screw-cell">
              <ScrewVisual ac={row.kind === 'AC'} short={row.short} />
            </div>
            <span className="psu-tb-lbl">{row.label}</span>
          </div>
        ))}
      </div>

      <div className="psu-tb-footer">
        <div className="psu-tb-title">
          <strong>DC 24V</strong>
          <strong>POWER</strong>
        </div>
        <span className={`psu-dc-led ${data.psuAcPowered ? 'on' : 'off'}`}>
          {data.psuAcPowered ? 'DC OK' : 'NO AC'}
        </span>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 3：課本級 Safety Relay TYPE XPS-AF（Phase 3.2 強化附圖一箭頭跨區聯動）：
 * - 底部 13/14 (↓ ↓ EMO IN) 與 23/24 (↓ ↓ MC OUT) 繪製課本實心向下箭頭，
 *   支援「雙向懸停聯動高亮」與「點擊快速擺放對應遠端接點 SR 13-14 / SR 23-24」，同時保留實機端子直接拉線！
 */
function SrUnitNode({ data }: NodeProps<Node<SrUnitNodeData, 'srUnit'>>) {
  const { hoveredSrLink, setHoveredSrLink, onQuickPlaceSrRemote } =
    useContext(BoardInteractionContext);
  const shortSet = new Set(data.shortNodeIds);
  const posShort = shortSet.has('sr_dc_pos');
  const gndShort = shortSet.has('sr_dc_gnd');

  return (
    <div
      className={`xps-unit-wrap ${data.srDcPowered && data.safeReady ? 'is-live' : ''} ${data.srPolarityReversed ? 'is-reversed' : ''}`}
    >
      <div className="xps-prewired-title">辦理單位已配妥</div>
      {/* Phase 3.3：SVG 寬度 218px 與下方本體 4 欄精確鎖定對齊，4 條線零斷隙筆直接入 S11/S12/S21/S22 螺絲中心 */}
      <svg viewBox="0 0 218 102" className="xps-prewired-svg is-flush-to-screws" aria-hidden="true">
        <rect
          x="10"
          y="3"
          width="198"
          height="75"
          rx="3"
          fill="rgba(239, 68, 68, 0.05)"
          stroke="#ef4444"
          strokeWidth="1.5"
          strokeDasharray="5 3"
        />

        {/* CH1: 20 (x=28.75 → S11) 與 21 (x=82.25 → S12) 之間 CB1 並接 EMO 左 NC */}
        <line x1="28.75" y1="102" x2="28.75" y2="21" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="28.75" y1="21" x2="82.25" y2="21" stroke="#cbd5e1" strokeWidth="1.8" />
        {/* CB1 斷路器弧 */}
        <line x1="51" y1="21" x2="51" y2="33" stroke="#cbd5e1" strokeWidth="1.8" />
        <path d="M 51 33 A 8.5 8.5 0 0 1 51 50" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <line x1="51" y1="50" x2="51" y2="62" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="51" y1="62" x2="82.25" y2="62" stroke="#cbd5e1" strokeWidth="1.8" />
        <text x="53" y="16" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          CB1
        </text>
        {/* EMO 左 NC 接點 */}
        <line x1="82.25" y1="21" x2="82.25" y2="35" stroke="#cbd5e1" strokeWidth="1.8" />
        <circle cx="82.25" cy="37" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <circle cx="82.25" cy="53" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <line x1="86.5" y1="34" x2="86.5" y2="56" stroke="#f8fafc" strokeWidth="2" />
        <line x1="82.25" y1="55" x2="82.25" y2="102" stroke="#cbd5e1" strokeWidth="1.8" />

        {/* 雙通道機械連動虛線 */}
        <line x1="87.5" y1="45" x2="192" y2="45" stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="3 2.5" />

        {/* CH2: 22 (x=135.75 → S21) 上繞經 CB2 串接 EMO 右 NC → 23 (x=189.25 → S22) */}
        <line x1="135.75" y1="102" x2="135.75" y2="11" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="135.75" y1="11" x2="189.25" y2="11" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="189.25" y1="11" x2="189.25" y2="17" stroke="#cbd5e1" strokeWidth="1.8" />
        {/* CB2 斷路器弧 */}
        <path d="M 189.25 17 A 7.5 7.5 0 0 1 189.25 32" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <text x="163" y="25" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          CB2
        </text>
        <line x1="189.25" y1="32" x2="189.25" y2="38" stroke="#cbd5e1" strokeWidth="1.8" />
        {/* EMO 右 NC 接點＋紅色蘑菇按鈕柄 */}
        <circle cx="189.25" cy="40" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <circle cx="189.25" cy="54" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <line x1="193.5" y1="37" x2="193.5" y2="57" stroke="#f8fafc" strokeWidth="2" />
        <line x1="193.5" y1="47" x2="200" y2="47" stroke="#f87171" strokeWidth="1.8" />
        <path d="M 200 42 A 5 5 0 0 1 200 52 Z" fill="#ef4444" />
        <text x="166" y="42" textAnchor="middle" fill="#fca5a5" fontSize="8.8" fontWeight="800" fontFamily="monospace">
          EMO
        </text>
        <line x1="189.25" y1="56" x2="189.25" y2="102" stroke="#cbd5e1" strokeWidth="1.8" />

        {/* 20 / 21 / 22 / 23 紅字接點編號與穿箱端子圓，精準對準 S11/S12/S21/S22 */}
        {[
          { x: 28.75, num: '20' },
          { x: 82.25, num: '21' },
          { x: 135.75, num: '22' },
          { x: 189.25, num: '23' },
        ].map((pt) => (
          <g key={pt.num}>
            <circle cx={pt.x} cy={78} r="3.1" fill="#0b1120" stroke="#f87171" strokeWidth="1.6" />
            <text x={pt.x - 13} y={74} fill="#fca5a5" fontSize="8.5" fontWeight="800" fontFamily="monospace">
              {pt.num}
            </text>
          </g>
        ))}
      </svg>

      {/* 主體藍框 Safety Relay TYPE XPS-AF */}
      <div className="xps-body-box">
        <div className="xps-top-terms">
          {(['S11', 'S12', 'S21', 'S22'] as const).map((lbl) => (
            <div key={lbl} className="xps-screw-col">
              <ScrewVisual />
              <span>{lbl}</span>
            </div>
          ))}
        </div>

        <div className="xps-mid-section">
          <div className="xps-nameplate">
            <strong>Safety Relay</strong>
            <span className="xps-type">TYPE XPS-AF</span>
            <div className="xps-leds">
              {data.srPolarityReversed ? (
                <span className="sr-mini-led is-err">A1/A2 反接</span>
              ) : (
                <span className={`sr-mini-led ${data.srDcPowered ? 'is-pwr-on' : ''}`}>PWR</span>
              )}
              <span
                className={`sr-mini-led ${data.srDcPowered && data.safeReady ? 'is-safe-on' : ''}`}
              >
                SAFE
              </span>
            </div>
          </div>

          <div className="xps-a1a2-col">
            <div className={`xps-a-cell ${posShort ? 'is-short' : ''}`}>
              <span className="xps-a-lbl is-pos">A1</span>
              <ScrewVisual short={posShort} />
              <TerminalHandle
                pinId="sr_dc_pos"
                position={Position.Right}
                className="right is-dc-pin"
                isActive={data.srDcPowered}
                isShort={posShort}
                title="XPS-AF 電源 A1 (24V+)（以藍線接外掛 DC 24V POWER 24V）"
              />
            </div>
            <div className={`xps-a-cell ${gndShort ? 'is-short' : ''}`}>
              <span className="xps-a-lbl is-gnd">A2</span>
              <ScrewVisual short={gndShort} />
              <TerminalHandle
                pinId="sr_dc_gnd"
                position={Position.Right}
                className="right is-dc-pin"
                isActive={data.srDcPowered}
                isShort={gndShort}
                title="XPS-AF 電源 A2 (0V)（以藍線接外掛 DC 24V POWER 0V）"
              />
            </div>
          </div>
        </div>

        {/* 下排實機螺絲端子：13/14、23/24 開放直接拉線（22×22px 防重疊熱區）＋ 短接 S33–S39 */}
        <div className="xps-bottom-terms">
          {(
            [
              { lbl: '13', pinId: 'xps_13', cls: 'is-dc-pin', tip: 'XPS-AF 本體 13 端子（可直接拉線，或點擊下方 EMO IN 箭頭快速擺放 SR 13-14 符號）' },
              { lbl: '14', pinId: 'xps_14', cls: 'is-dc-pin', tip: 'XPS-AF 本體 14 端子（EMO IN 常開接點）' },
              { lbl: '23', pinId: 'xps_23', cls: 'is-ac-pin', tip: 'XPS-AF 本體 23 端子（可直接拉線，或點擊下方 MC OUT 箭頭快速擺放 SR 23-24 符號）' },
              { lbl: '24', pinId: 'xps_24', cls: 'is-ac-pin', tip: 'XPS-AF 本體 24 端子（MC OUT 常開接點）' },
            ] as const
          ).map((t) => {
            const isShort = shortSet.has(t.pinId);
            return (
              <div key={t.lbl} className={`xps-bot-cell ${isShort ? 'is-short' : ''}`}>
                <span>{t.lbl}</span>
                <ScrewVisual ac={t.cls === 'is-ac-pin'} short={isShort} />
                <TerminalHandle
                  pinId={t.pinId}
                  position={Position.Bottom}
                  compactHit
                  className={`bottom ${t.cls}`}
                  isShort={isShort}
                  title={t.tip}
                />
              </div>
            );
          })}
          <div className="xps-bot-cell is-jumped" title="S33–S39 自動復歸預先短接端子">
            <span>S33</span>
            <ScrewVisual />
          </div>
          <div className="xps-bot-cell is-jumped" title="S33–S39 自動復歸預先短接端子">
            <span>S39</span>
            <ScrewVisual />
          </div>
        </div>
      </div>

      {/* 附圖一課本級外部向下實心箭頭跨區參照條：EMO IN ↔ SR 13-14 / MC OUT ↔ SR 23-24 雙向懸停聯動＋點擊快放 */}
      <div className="xps-arrow-ref-bar nodrag nopan">
        <button
          type="button"
          className={`xps-arrow-ref-btn is-emo ${hoveredSrLink === 'EMO_IN' ? 'is-linked' : ''}`}
          onMouseEnter={() => setHoveredSrLink('EMO_IN')}
          onMouseLeave={() => setHoveredSrLink(null)}
          onClick={(e) => {
            e.stopPropagation();
            onQuickPlaceSrRemote('EMO_IN');
          }}
          title="跨區參照 SR 13-14（懸停同步高亮畫布符號；點擊若未擺放則自動放置於建議位置）"
        >
          <svg viewBox="0 0 64 20" className="xps-down-arrows-svg" aria-hidden="true">
            <line x1="16" y1="0" x2="16" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="16,19 12,10 20,10" fill="currentColor" />
            <line x1="48" y1="0" x2="48" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="48,19 44,10 52,10" fill="currentColor" />
          </svg>
          <span>EMO</span>
          <span>IN</span>
        </button>

        <button
          type="button"
          className={`xps-arrow-ref-btn is-mc ${hoveredSrLink === 'MC_OUT' ? 'is-linked' : ''}`}
          onMouseEnter={() => setHoveredSrLink('MC_OUT')}
          onMouseLeave={() => setHoveredSrLink(null)}
          onClick={(e) => {
            e.stopPropagation();
            onQuickPlaceSrRemote('MC_OUT');
          }}
          title="跨區參照 SR 23-24（懸停同步高亮畫布符號；點擊若未擺放則自動放置於建議位置）"
        >
          <svg viewBox="0 0 64 20" className="xps-down-arrows-svg" aria-hidden="true">
            <line x1="16" y1="0" x2="16" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="16,19 12,10 20,10" fill="currentColor" />
            <line x1="48" y1="0" x2="48" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="48,19 44,10 52,10" fill="currentColor" />
          </svg>
          <span>MC</span>
          <span>OUT</span>
        </button>

        <div className="xps-s33-jumper-wrap" aria-hidden="true">
          <svg viewBox="0 0 72 22" className="xps-jumper-svg">
            <polyline
              points="18,0 18,14 54,14 54,0"
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.9"
              strokeLinejoin="miter"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 4：課本級三菱 FX 3G/3U MR PLC -- 第一題
 */
function PlcUnitNode({ data }: NodeProps<Node<PlcUnitNodeData, 'plcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const internalDisabled = !data.allowPlcInternalDc24v;

  return (
    <div className="fx-plc-chassis">
      <div className="fx-ac-strip">
        <div className="fx-ac-title">AC INPUT</div>
        <div className="fx-ac-terminals">
          {(
            [
              { id: 'plc_ac_l', lbl: 'L' },
              { id: 'plc_ac_g', lbl: 'G' },
              { id: 'plc_ac_n', lbl: 'N' },
            ] as const
          ).map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-ac-term ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Left}
                  compactHit
                  className="left is-ac-pin"
                  isShort={isShort}
                  title={`PLC 交流受電端 ${term.lbl}`}
                />
                <ScrewVisual ac short={isShort} />
                <span>{term.lbl}</span>
              </div>
            );
          })}
        </div>
        <div className="fx-ac-sub">AC 220V</div>
      </div>

      <div className="fx-plc-main">
        <div className="fx-rail-row fx-top-rail">
          {[
            {
              id: 'pwr_24v',
              label: '+24V',
              cls: `term-pwr-pos is-shaded-term ${internalDisabled ? 'is-disabled-internal' : ''}`,
              led: !internalDisabled && data.plcAcPowered,
              disabledBadge: internalDisabled,
              tip: internalDisabled
                ? 'PLC 內部 +24V（本題停用，請改用外掛 DC 24V POWER）'
                : 'PLC 內部隔離 +24V（與外掛 DC 24V POWER 獨立絕緣，切勿並聯）',
            },
            {
              id: 'pwr_0v',
              label: '0V',
              cls: `term-pwr-gnd is-shaded-term ${internalDisabled ? 'is-disabled-internal' : ''}`,
              led: false,
              disabledBadge: internalDisabled,
              tip: internalDisabled
                ? 'PLC 內部 0V（本題停用，請改用外掛 DC 24V POWER）'
                : 'PLC 內部隔離 0V（與外掛 DC 24V POWER 獨立絕緣，切勿並聯）',
            },
            {
              id: 'plc_ss',
              label: 'S/S',
              cls: 'term-ss is-shaded-term',
              led: false,
              disabledBadge: false,
              tip: 'PLC 輸入共用端 S/S（接內部 0V/+24V 或外掛 PSU 0V/24V，須與輸入開關同一電源域）',
            },
            ...PLC_INPUT_ADDRESSES.map((addr) => ({
              id: `plc_${addr.toLowerCase()}`,
              label: addr,
              cls: 'term-in',
              led: Boolean(data.xState[addr]),
              disabledBadge: false,
              tip: `PLC 輸入點 ${addr}（直流藍線）`,
            })),
          ].map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-term-cell is-top-cell ${term.cls} ${term.led ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Top}
                  className="top is-dc-pin"
                  isActive={term.led}
                  isShort={isShort}
                  title={term.tip}
                />
                <ScrewVisual short={isShort} />
                <span className="fx-term-lbl">{term.label}</span>
                {term.disabledBadge ? (
                  <span className="fx-internal-off-tag" title={term.tip}>
                    停用
                  </span>
                ) : (
                  <span className={`fx-led ${term.led ? 'on' : ''}`} />
                )}
              </div>
            );
          })}
        </div>

        <div className="fx-plc-body-center">
          <div className="fx-brand">
            <span className="fx-model">FX 3G/3U M R PLC -- 第一題</span>
            <span className="fx-desc">
              上排 DC 24V 輸入（藍線 · 內部 24V 與外掛 PSU 雙域隔離） ／ 下排 C0–C5 繼電器輸出 AC 220V（黃線）
            </span>
          </div>
          <div className="fx-status-strip">
            <span className={`fx-status-dot ${data.plcAcPowered ? 'on' : 'off'}`}>
              {data.plcAcPowered ? 'POWER ON' : 'NO AC PWR'}
            </span>
            <span className="fx-polarity-pill">{data.polarityLabel}</span>
          </div>
        </div>

        <div className="fx-rail-row fx-bottom-rail">
          {PLC_COM_GROUPS.map((grp) => {
            const comShort = shortSet.has(grp.comId);
            return (
              <div key={grp.comGroup} className="fx-com-group">
                <div className={`fx-term-cell is-bot-cell term-com is-shaded-term ${comShort ? 'is-short' : ''}`}>
                  <span className="fx-com-tag">{grp.label}</span>
                  <ScrewVisual ac short={comShort} />
                  <TerminalHandle
                    pinId={grp.comId}
                    position={Position.Bottom}
                    className="bottom is-ac-pin"
                    isShort={comShort}
                    title={`PLC 輸出共用端 ${grp.label}（負責 ${grp.outputs.join('、')}）`}
                  />
                </div>
                {grp.outputs.map((yAddr) => {
                  const id = `plc_${yAddr.toLowerCase()}`;
                  const isOn = Boolean(data.yState[yAddr]);
                  const isShort = shortSet.has(id);
                  return (
                    <div
                      key={id}
                      className={`fx-term-cell is-bot-cell term-out ${isOn ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
                    >
                      <span className={`fx-led out ${isOn ? 'on' : ''}`} />
                      <span className="fx-term-lbl">{yAddr}</span>
                      <ScrewVisual ac short={isShort} />
                      <TerminalHandle
                        pinId={id}
                        position={Position.Bottom}
                        className="bottom is-ac-pin"
                        isActive={isOn}
                        isShort={isShort}
                        title={`PLC 輸出點 ${yAddr}`}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Phase 3.2：全直式標準工業配線 SVG 電氣符號節點：
 * - 單擊顯示清晰虛線選取框（可直接拖移位置）
 * - 選取框右上角常駐明顯 × 刪除鈕（nodrag nopan + stopPropagation），PB/TH 左上角常駐精簡 a/b 切換鈕
 * - SR 13-14 / SR 23-24 與左側 XPS-AF 底部箭頭雙向懸停聯動發光
 */
function ElectricalSymbolNode({
  data,
  selected,
}: NodeProps<Node<SymbolDeviceNodeData, 'elecSymbol'>>) {
  const { hoveredSrLink, setHoveredSrLink } = useContext(BoardInteractionContext);
  const spec = Q1_COMPONENT_BY_ID[data.compId];
  const shortSet = new Set(data.shortNodeIds);

  const selectionOverlay = selected ? (
    <>
      <button
        type="button"
        className="elec-sel-del nodrag nopan"
        aria-label={`刪除 ${spec.shortLabel}`}
        title={`刪除 ${spec.shortLabel} 及相連導線（或按 Delete）`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          data.onRemoveComponent(spec.id);
        }}
      >
        <IconX size={11} />
      </button>
      {(spec.kind === 'PB' || spec.kind === 'TH') && (
        <button
          type="button"
          className="elec-sel-ab nodrag nopan"
          aria-label={`切換 ${spec.shortLabel} 常開常閉`}
          title="原地切換常開 (a) / 常閉 (b) 接點（保留已連導線）"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            data.onToggleContactType(spec.id);
          }}
        >
          <IconSwitchHorizontal size={9} />
          <span>{(data.contactType ?? 'NO') === 'NO' ? 'a→b' : 'b→a'}</span>
        </button>
      )}
    </>
  ) : null;

  // 1. 直式按鈕 PB1 / PB2 與直式積熱電驛 TH1–TH3
  if (spec.kind === 'PB' || spec.kind === 'TH') {
    const cType = data.contactType ?? 'NO';
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-vswitch kind-${spec.kind.toLowerCase()} ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          data.onToggleContactType(spec.id);
        }}
        title={`${spec.shortLabel}（點擊選取拖移或右上角 × 刪除；右鍵可切換 a/b 接點）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 A`}
        />
        {spec.kind === 'PB' ? (
          <PbSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : (
          <ThSymbolSvg contactType={cType} label={spec.shortLabel} tripped={!data.active} />
        )}
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 B`}
        />
      </div>
    );
  }

  // 2. 直式 COS 3 腳二段切換開關
  if (spec.kind === 'COS') {
    return (
      <div
        className={`elec-node kind-vcos ${selected ? 'is-selected' : ''}`}
        title="COS 直式二段切換開關（點擊選取拖移或右上角 × 刪除）"
      >
        {selectionOverlay}

        <TerminalHandle
          pinId="cos_com"
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has('cos_com')}
          title="COS 共用端 (COM)"
        />
        <CosSymbolSvg position={data.cosPosition} label="COS" />
        <TerminalHandle
          pinId="cos_1"
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '25%' }}
          isShort={shortSet.has('cos_1')}
          title="COS 位置 1 接點 (NC)"
        />
        <TerminalHandle
          pinId="cos_2"
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '75%' }}
          isShort={shortSet.has('cos_2')}
          title="COS 位置 2 接點 (NO)"
        />
      </div>
    );
  }

  // 2.5 直式 Safety Relay XPS-AF 遠端乾接點符號（與左側 XPS-AF EMO IN / MC OUT 箭頭雙向懸停聯動高亮）
  if (spec.kind === 'SR_CONTACT' && spec.srTerminalPair !== undefined) {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    const isOutputSide = spec.zone === 'output';
    const pinCls = isOutputSide ? 'is-ac-pin' : 'is-dc-pin';
    const myLink: SrRemoteLink = isOutputSide ? 'MC_OUT' : 'EMO_IN';
    const isSrLinked = hoveredSrLink === myLink;

    return (
      <div
        className={`elec-node kind-sr-contact ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''} ${isSrLinked ? 'is-sr-linked' : ''}`}
        onMouseEnter={() => setHoveredSrLink(myLink)}
        onMouseLeave={() => setHoveredSrLink(null)}
        title={`${spec.title}（與左側 XPS-AF 底部 ${isOutputSide ? 'MC OUT' : 'EMO IN'} 箭頭雙向聯動）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className={`top is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[0]}`}
        />
        <SrContactSymbolSvg
          topNum={spec.srTerminalPair[0]}
          bottomNum={spec.srTerminalPair[1]}
          compact={isOutputSide}
          active={data.active || isSrLinked}
        />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className={`bottom is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[1]}`}
        />
      </div>
    );
  }

  // 3. 直式 MC1-a ~ MC3-a 常開輔助接點符號
  if (spec.kind === 'MC_AUX') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-mc-aux ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.shortLabel}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-ac-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 (13)`}
        />
        <McAuxSymbolSvg label={spec.shortLabel} active={data.active} />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-ac-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 (14)`}
        />
      </div>
    );
  }

  // 4. 直式 MC 線圈 / PL 指示燈 / BZ 蜂鳴器
  const pinA = spec.pinIds[0]!;
  const pinB = spec.pinIds[1]!;
  return (
    <div
      className={`elec-node kind-load ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
      title={`${spec.shortLabel}（點擊選取拖移或右上角 × 刪除）`}
    >
      {selectionOverlay}

      <TerminalHandle
        pinId={pinA}
        position={Position.Top}
        className="top is-symbol-pin is-ac-pin"
        style={{ left: '50%' }}
        isShort={shortSet.has(pinA)}
        title={`${spec.shortLabel} 上端點`}
      />
      {spec.kind === 'MC_COIL' && (
        <McCoilSymbolSvg label={spec.shortLabel} active={data.active} />
      )}
      {spec.kind === 'PL' && (
        <PlSymbolSvg label={spec.shortLabel} active={data.active} />
      )}
      {spec.kind === 'BZ' && <BzSymbolSvg active={data.active} />}
      <TerminalHandle
        pinId={pinB}
        position={Position.Bottom}
        className="bottom is-symbol-pin is-ac-pin"
        style={{ left: '50%' }}
        isShort={shortSet.has(pinB)}
        title={`${spec.shortLabel} 下端點`}
      />
    </div>
  );
}

const NODE_TYPES = {
  plcUnit: PlcUnitNode,
  acSource: AcSourceNode,
  psuUnit: PsuUnitNode,
  srUnit: SrUnitNode,
  elecSymbol: ElectricalSymbolNode,
};

interface WiringBoardProps {
  netlist: Netlist;
  placedComponents: PlacedComponentState[];
  activeWireColor: WireColor;
  wiringResult: WiringSolveResult;
  polarityLabel: string;
  plcAcPowered: boolean;
  psuAcPowered: boolean;
  srDcPowered: boolean;
  srPolarityReversed: boolean;
  allowPlcInternalDc24v: boolean;
  plcMemory: PlcMemory | null;
  plantSnapshot: Q1PlantSnapshot;
  onSetActiveWireColor: (color: WireColor) => void;
  onPlaceComponent: (
    id: Q1ComponentId,
    pos?: { x: number; y: number },
    contactType?: 'NO' | 'NC',
  ) => void;
  onMoveComponent: (id: Q1ComponentId, pos: { x: number; y: number }) => void;
  onRemoveComponent: (id: Q1ComponentId) => void;
  onToggleContactType: (id: Q1ComponentId) => void;
  onAddWire: (from: string, to: string, wireColor?: WireColor) => void;
  onReconnectWire: (edgeId: string, newFrom: string, newTo: string) => void;
  onUpdateWireColor: (edgeId: string, wireColor: WireColor) => void;
  onRemoveWire: (edgeId: string) => void;
  onLoadGolden: () => void;
  onSkipWiringToStage2: () => void;
  onClearWires: () => void;
}

const MAGNETIC_SNAP_RADIUS_PX = 24;

function WiringBoardInner({
  netlist,
  placedComponents,
  activeWireColor,
  wiringResult,
  polarityLabel,
  plcAcPowered,
  psuAcPowered,
  srDcPowered,
  srPolarityReversed,
  allowPlcInternalDc24v,
  plcMemory,
  plantSnapshot,
  onSetActiveWireColor,
  onPlaceComponent,
  onMoveComponent,
  onRemoveComponent,
  onToggleContactType,
  onAddWire,
  onReconnectWire,
  onUpdateWireColor,
  onRemoveWire,
  onLoadGolden,
  onSkipWiringToStage2,
  onClearWires,
}: WiringBoardProps) {
  const reactFlow = useReactFlow<WiringCanvasNode, Edge>();
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);

  const [pendingPinId, setPendingPinId] = useState<string | null>(null);
  const [mouseInCanvas, setMouseInCanvas] = useState<{ x: number; y: number } | null>(null);
  const [snappedTarget, setSnappedTarget] = useState<{
    pinId: string;
    x: number;
    y: number;
  } | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<Q1ComponentId | null>(null);
  const [hoveredSrLink, setHoveredSrLink] = useState<SrRemoteLink | null>(null);
  const [pinsCoveredByBusDot, setPinsCoveredByBusDot] = useState<Set<string>>(() => new Set());
  const [trayCollapsed, setTrayCollapsed] = useState(false);
  // Phase 3.4：工具列精簡「? 操作說明」浮動提示卡（點擊外部或按 Esc 關閉）
  const [helpOpen, setHelpOpen] = useState(false);
  const helpAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!helpOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        helpAnchorRef.current &&
        !helpAnchorRef.current.contains(e.target as globalThis.Node)
      ) {
        setHelpOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHelpOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [helpOpen]);

  const handleFitView = useCallback(() => {
    void reactFlow.fitView({ padding: 0.08, duration: 260 });
  }, [reactFlow]);

  const shortNodeIds = useMemo(
    () =>
      wiringResult.shortCircuit
        ? (wiringResult.diagnostics[0]?.involvedNodeIds ?? [])
        : [],
    [wiringResult],
  );
  const shortSet = useMemo(() => new Set(shortNodeIds), [shortNodeIds]);

  const wrongColorEdgeIds = useMemo(() => {
    const diags = analyzeWireColors(netlist, { requireExplicitColor: false });
    const ids = new Set<string>();
    for (const d of diags) {
      for (const eid of d.involvedEdgeIds ?? []) ids.add(eid);
    }
    return ids;
  }, [netlist]);

  // 端點級備援交會統計（僅在無鄰近幾何 T 字母線點或混接錯誤時顯示）
  const junctionByPin = useMemo<Record<string, PinJunctionState>>(() => {
    const stats = new Map<string, { count: number; hasBlue: boolean; hasYellow: boolean }>();
    const bump = (pinId: string, color: WireColor | undefined): void => {
      const entry = stats.get(pinId) ?? { count: 0, hasBlue: false, hasYellow: false };
      entry.count += 1;
      if (color === 'AC_YELLOW') entry.hasYellow = true;
      else entry.hasBlue = true;
      stats.set(pinId, entry);
    };
    for (const edge of netlist.edges) {
      bump(edge.from, edge.wireColor);
      bump(edge.to, edge.wireColor);
    }
    const out: Record<string, PinJunctionState> = {};
    for (const [pinId, st] of stats.entries()) {
      if (st.count >= 2) {
        out[pinId] =
          st.hasBlue && st.hasYellow
            ? 'MIXED'
            : st.hasYellow
              ? 'AC_YELLOW'
              : 'DC_BLUE';
      }
    }
    return out;
  }, [netlist.edges]);

  const placedById = useMemo(() => {
    const map = new Map<Q1ComponentId, PlacedComponentState>();
    for (const c of placedComponents) map.set(c.id, c);
    return map;
  }, [placedComponents]);

  // 若已選元件被刪除，同步清除選取狀態
  useEffect(() => {
    if (selectedCompId !== null && !placedById.has(selectedCompId)) {
      setSelectedCompId(null);
    }
  }, [placedById, selectedCompId]);

  const pinToNodeIdMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set('pwr_ac_l', 'ac_power_source');
    map.set('pwr_ac_n', 'ac_power_source');
    map.set('psu_ac_l', 'psu_unit');
    map.set('psu_ac_n', 'psu_unit');
    map.set('psu_dc_pos', 'psu_unit');
    map.set('psu_dc_gnd', 'psu_unit');
    map.set('sr_dc_pos', 'sr_unit');
    map.set('sr_dc_gnd', 'sr_unit');
    map.set('xps_13', 'sr_unit');
    map.set('xps_14', 'sr_unit');
    map.set('xps_23', 'sr_unit');
    map.set('xps_24', 'sr_unit');
    map.set('plc_ac_l', 'plc_unit');
    map.set('plc_ac_n', 'plc_unit');
    map.set('plc_ac_g', 'plc_unit');
    map.set('pwr_24v', 'plc_unit');
    map.set('pwr_0v', 'plc_unit');
    map.set('plc_ss', 'plc_unit');
    for (const addr of PLC_INPUT_ADDRESSES) {
      map.set(`plc_${addr.toLowerCase()}`, 'plc_unit');
    }
    for (const grp of PLC_COM_GROUPS) {
      map.set(grp.comId, 'plc_unit');
      for (const yAddr of grp.outputs) {
        map.set(`plc_${yAddr.toLowerCase()}`, 'plc_unit');
      }
    }
    for (const comp of placedComponents) {
      const spec = Q1_COMPONENT_BY_ID[comp.id];
      for (const pin of spec.pinIds) {
        map.set(pin, `dev_${comp.id}`);
      }
    }
    return map;
  }, [placedComponents]);

  const getDeviceActive = useCallback(
    (id: Q1ComponentId): boolean => {
      const c = plantSnapshot.controls;
      const l = plantSnapshot.loads;
      switch (id) {
        case 'PB2':
          return c.pb2Pressed;
        case 'PB1':
          return c.pb1Pressed;
        case 'COS':
          return c.cosPosition === '2';
        case 'TH1':
          return !c.th1Tripped;
        case 'TH2':
          return !c.th2Tripped;
        case 'TH3':
          return !c.th3Tripped;
        case 'SR_13_14':
        case 'SR_23_24':
          return plantSnapshot.safetyRelay.safeReady;
        case 'MC1':
        case 'MC1_AUX':
          return l.MC1;
        case 'MC2':
        case 'MC2_AUX':
          return l.MC2;
        case 'MC3':
        case 'MC3_AUX':
          return l.MC3;
        case 'PL1':
          return l.PL1;
        case 'PL2':
          return l.PL2;
        case 'PL3':
          return l.PL3;
        case 'PL4':
          return l.PL4;
        case 'PL5':
          return l.PL5;
        case 'BZ':
          return l.BZ;
      }
    },
    [plantSnapshot],
  );

  // 鍵盤快捷鍵：1=藍線、2=黃線、Esc 取消、Delete/Backspace 刪除選中導線或選中現場元件（非輸入框且 preventDefault）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const activeEl = document.activeElement;
      const isTypingField =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl instanceof HTMLElement && activeEl.isContentEditable);
      if (isTypingField) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.key === '1') {
        e.preventDefault();
        onSetActiveWireColor('DC_BLUE');
      } else if (e.key === '2') {
        e.preventDefault();
        onSetActiveWireColor('AC_YELLOW');
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleFitView();
      } else if (e.key === 'Escape') {
        setPendingPinId(null);
        setSnappedTarget(null);
        setSelectedEdgeId(null);
        setSelectedCompId(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedEdgeId !== null) {
          e.preventDefault();
          onRemoveWire(selectedEdgeId);
          setSelectedEdgeId(null);
        } else if (selectedCompId !== null) {
          e.preventDefault();
          onRemoveComponent(selectedCompId);
          setSelectedCompId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onSetActiveWireColor,
    handleFitView,
    selectedEdgeId,
    selectedCompId,
    onRemoveWire,
    onRemoveComponent,
  ]);

  useEffect(() => {
    if (selectedEdgeId !== null && !netlist.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
  }, [netlist.edges, selectedEdgeId]);

  const handlePinShortClick = useCallback(
    (pinId: string) => {
      setSelectedEdgeId(null);
      setSelectedCompId(null);
      setPendingPinId((prev) => {
        if (prev === null) {
          setSnappedTarget(null);
          return pinId;
        }
        if (prev === pinId) {
          setSnappedTarget(null);
          return null;
        }
        onAddWire(prev, pinId, activeWireColor);
        setSnappedTarget(null);
        return null;
      });
    },
    [onAddWire, activeWireColor],
  );

  const handleQuickPlaceSrRemote = useCallback(
    (link: SrRemoteLink) => {
      const targetId: Q1ComponentId = link === 'EMO_IN' ? 'SR_13_14' : 'SR_23_24';
      if (!placedById.has(targetId)) {
        onPlaceComponent(targetId);
      }
      setSelectedEdgeId(null);
      setPendingPinId(null);
      setSelectedCompId(targetId);
    },
    [placedById, onPlaceComponent],
  );

  const interactionCtx = useMemo<BoardInteractionContextValue>(
    () => ({
      pendingPinId,
      snappedTargetPinId: snappedTarget?.pinId ?? null,
      junctionByPin,
      pinsCoveredByBusDot,
      hoveredSrLink,
      setHoveredSrLink,
      onPinShortClick: handlePinShortClick,
      onQuickPlaceSrRemote: handleQuickPlaceSrRemote,
    }),
    [
      pendingPinId,
      snappedTarget,
      junctionByPin,
      pinsCoveredByBusDot,
      hoveredSrLink,
      handlePinShortClick,
      handleQuickPlaceSrRemote,
    ],
  );

  const stateFingerprint = useMemo(() => {
    const xBits = PLC_INPUT_ADDRESSES.map((k) => (wiringResult.plcInputs[k] ? '1' : '0')).join('');
    const yBits = PLC_COM_GROUPS.flatMap((g) => g.outputs)
      .map((k) => (plcMemory?.Y[k] ? '1' : '0'))
      .join('');
    const compKey = placedComponents
      .map((c) => `${c.id}:${c.contactType ?? ''}:${getDeviceActive(c.id) ? '1' : '0'}`)
      .join(',');
    return `${xBits}|${yBits}|${compKey}|${polarityLabel}|${plcAcPowered ? '1' : '0'}|${psuAcPowered ? '1' : '0'}|${srDcPowered ? '1' : '0'}|${srPolarityReversed ? '1' : '0'}|${allowPlcInternalDc24v ? '1' : '0'}|${plantSnapshot.controls.cosPosition}|${plantSnapshot.safetyRelay.safeReady ? '1' : '0'}|${shortNodeIds.join(',')}|sel:${selectedCompId ?? ''}`;
  }, [
    wiringResult.plcInputs,
    plcMemory,
    placedComponents,
    getDeviceActive,
    polarityLabel,
    plcAcPowered,
    psuAcPowered,
    srDcPowered,
    srPolarityReversed,
    allowPlcInternalDc24v,
    plantSnapshot.controls.cosPosition,
    plantSnapshot.safetyRelay.safeReady,
    shortNodeIds,
    selectedCompId,
  ]);

  const buildNodes = useCallback(
    (existing?: WiringCanvasNode[]): WiringCanvasNode[] => {
      const posMap = new Map<string, { x: number; y: number }>();
      if (existing) {
        for (const n of existing) {
          posMap.set(n.id, n.position);
        }
      }

      const srNode: WiringCanvasNode = {
        id: 'sr_unit',
        type: 'srUnit',
        position: posMap.get('sr_unit') ?? { x: -415, y: 108 },
        draggable: false,
        selectable: false,
        data: {
          srDcPowered,
          srPolarityReversed,
          safeReady: plantSnapshot.safetyRelay.safeReady,
          shortNodeIds,
        },
      };

      const psuNode: WiringCanvasNode = {
        id: 'psu_unit',
        type: 'psuUnit',
        position: posMap.get('psu_unit') ?? { x: -112, y: 188 },
        draggable: false,
        selectable: false,
        data: { psuAcPowered, shortNodeIds },
      };

      const acSourceNode: WiringCanvasNode = {
        id: 'ac_power_source',
        type: 'acSource',
        position: posMap.get('ac_power_source') ?? { x: -8, y: 50 },
        draggable: false,
        selectable: false,
        data: { shortNodeIds },
      };

      const plcNode: WiringCanvasNode = {
        id: 'plc_unit',
        type: 'plcUnit',
        position: posMap.get('plc_unit') ?? { x: 130, y: 245 },
        draggable: false,
        selectable: false,
        data: {
          xState: wiringResult.plcInputs,
          yState: plcMemory?.Y ?? {},
          shortNodeIds,
          polarityLabel,
          plcAcPowered,
          allowPlcInternalDc24v,
        },
      };

      const devNodes: WiringCanvasNode[] = placedComponents.map((comp) => {
        const nodeId = `dev_${comp.id}`;
        return {
          id: nodeId,
          type: 'elecSymbol',
          position: posMap.get(nodeId) ?? comp.position,
          selected: selectedCompId === comp.id,
          data: {
            compId: comp.id,
            ...(comp.contactType !== undefined ? { contactType: comp.contactType } : {}),
            active: getDeviceActive(comp.id),
            cosPosition: plantSnapshot.controls.cosPosition,
            shortNodeIds,
            onToggleContactType,
            onRemoveComponent,
          },
        };
      });

      return [srNode, psuNode, acSourceNode, plcNode, ...devNodes];
    },
    [
      wiringResult.plcInputs,
      plcMemory,
      shortNodeIds,
      polarityLabel,
      plcAcPowered,
      psuAcPowered,
      srDcPowered,
      srPolarityReversed,
      allowPlcInternalDc24v,
      placedComponents,
      selectedCompId,
      getDeviceActive,
      plantSnapshot.controls.cosPosition,
      plantSnapshot.safetyRelay.safeReady,
      onToggleContactType,
      onRemoveComponent,
    ],
  );

  const initialNodes = useMemo<WiringCanvasNode[]>(() => buildNodes(), []);
  const [nodes, setNodes, onNodesChange] = useNodesState<WiringCanvasNode>(initialNodes);

  useEffect(() => {
    setNodes((prev) => buildNodes(prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateFingerprint]);

  const handleMidpointUpdateColor = useCallback(
    (edgeId: string, color: WireColor) => {
      onUpdateWireColor(edgeId, color);
      setSelectedEdgeId(null);
    },
    [onUpdateWireColor],
  );

  const handleMidpointRemove = useCallback(
    (edgeId: string) => {
      onRemoveWire(edgeId);
      setSelectedEdgeId(null);
    },
    [onRemoveWire],
  );

  const edges = useMemo<Edge<OrthogonalWireEdgeData, 'orthogonalWire'>[]>(() => {
    const result: Edge<OrthogonalWireEdgeData, 'orthogonalWire'>[] = [];
    for (const wire of netlist.edges) {
      const srcNode = pinToNodeIdMap.get(wire.from);
      const tgtNode = pinToNodeIdMap.get(wire.to);
      if (srcNode === undefined || tgtNode === undefined) continue;

      const isShortEdge =
        wiringResult.shortCircuit && shortSet.has(wire.from) && shortSet.has(wire.to);
      const isWrongColor = wrongColorEdgeIds.has(wire.id);
      const isSelected = selectedEdgeId === wire.id;
      const wireColor: WireColor = wire.wireColor === 'AC_YELLOW' ? 'AC_YELLOW' : 'DC_BLUE';
      const baseStroke = wireColor === 'AC_YELLOW' ? '#facc15' : '#38bdf8';

      result.push({
        id: wire.id,
        type: 'orthogonalWire',
        source: srcNode,
        sourceHandle: wire.from,
        target: tgtNode,
        targetHandle: wire.to,
        selected: isSelected,
        animated: isShortEdge,
        data: {
          wireColor,
          isShortEdge,
          isWrongColor,
          onUpdateWireColor: handleMidpointUpdateColor,
          onRemoveWire: handleMidpointRemove,
        },
        style: isShortEdge
          ? { stroke: '#ef4444', strokeWidth: 3.8 }
          : {
              stroke: baseStroke,
              strokeWidth: isSelected ? 3.8 : 2.3,
              ...(isWrongColor ? { strokeDasharray: '6 3' } : {}),
              ...(isSelected ? { filter: `drop-shadow(0 0 6px ${baseStroke})` } : {}),
            },
      });
    }
    return result;
  }, [
    netlist.edges,
    pinToNodeIdMap,
    wiringResult.shortCircuit,
    shortSet,
    wrongColorEdgeIds,
    selectedEdgeId,
    handleMidpointUpdateColor,
    handleMidpointRemove,
  ]);

  const handleConnect = (conn: Connection): void => {
    if (conn.sourceHandle && conn.targetHandle) {
      onAddWire(conn.sourceHandle, conn.targetHandle, activeWireColor);
      setPendingPinId(null);
      setSnappedTarget(null);
    }
  };

  const handleReconnect = (oldEdge: Edge, newConnection: Connection): void => {
    if (newConnection.sourceHandle && newConnection.targetHandle) {
      onReconnectWire(oldEdge.id, newConnection.sourceHandle, newConnection.targetHandle);
      setSelectedEdgeId(null);
    }
  };

  const handleNodeClick = (_evt: ReactMouseEvent, node: WiringCanvasNode): void => {
    if (pendingPinId !== null && snappedTarget !== null) {
      onAddWire(pendingPinId, snappedTarget.pinId, activeWireColor);
      setPendingPinId(null);
      setSnappedTarget(null);
      return;
    }
    if (node.id.startsWith('dev_')) {
      const compId = node.id.slice(4) as Q1ComponentId;
      setSelectedCompId(compId);
      setSelectedEdgeId(null);
    } else {
      setSelectedCompId(null);
    }
  };

  const handleEdgeClick = (_evt: ReactMouseEvent, edge: Edge): void => {
    if (pendingPinId !== null && snappedTarget !== null) {
      onAddWire(pendingPinId, snappedTarget.pinId, activeWireColor);
      setPendingPinId(null);
      setSnappedTarget(null);
      return;
    }
    setPendingPinId(null);
    setSnappedTarget(null);
    setSelectedCompId(null);
    setSelectedEdgeId((prev) => (prev === edge.id ? null : edge.id));
  };

  const handleEdgeContextMenu = (evt: ReactMouseEvent, edge: Edge): void => {
    evt.preventDefault();
    evt.stopPropagation();
    onRemoveWire(edge.id);
    if (selectedEdgeId === edge.id) {
      setSelectedEdgeId(null);
    }
  };

  const handleEdgeDoubleClick = (_evt: ReactMouseEvent, edge: Edge): void => {
    onRemoveWire(edge.id);
    setSelectedEdgeId(null);
  };

  const handlePaneClick = (): void => {
    if (pendingPinId !== null && snappedTarget !== null) {
      onAddWire(pendingPinId, snappedTarget.pinId, activeWireColor);
      setPendingPinId(null);
      setSnappedTarget(null);
      return;
    }
    setPendingPinId(null);
    setSnappedTarget(null);
    setSelectedEdgeId(null);
    setSelectedCompId(null);
  };

  const handleNodeDragStop = (
    _evt: ReactMouseEvent | MouseEvent | TouchEvent,
    node: WiringCanvasNode,
  ): void => {
    if (node.id.startsWith('dev_')) {
      const compId = node.id.slice(4) as Q1ComponentId;
      onMoveComponent(compId, node.position);
    }
  };

  const handleDragOver = (e: React.DragEvent): void => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent): void => {
    e.preventDefault();
    const rawId = e.dataTransfer.getData('application/laddernet-comp') as Q1ComponentId | '';
    if (!rawId || !(rawId in Q1_COMPONENT_BY_ID)) return;
    const rawContact = e.dataTransfer.getData('application/laddernet-contact');
    const cType = rawContact === 'NO' || rawContact === 'NC' ? rawContact : undefined;
    const flowPos = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    onPlaceComponent(rawId, { x: Math.round(flowPos.x - 26), y: Math.round(flowPos.y - 36) }, cType);
    setSelectedCompId(rawId);
  };

  const handleLoadGoldenWithFit = (): void => {
    setPendingPinId(null);
    setSnappedTarget(null);
    setSelectedEdgeId(null);
    setSelectedCompId(null);
    onLoadGolden();
    window.setTimeout(() => {
      void reactFlow.fitView({ padding: 0.08, duration: 240 });
    }, 60);
  };

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLDivElement>): void => {
    if (pendingPinId === null || canvasWrapperRef.current === null) return;
    const wrapperRect = canvasWrapperRef.current.getBoundingClientRect();
    const mx = e.clientX - wrapperRect.left;
    const my = e.clientY - wrapperRect.top;
    setMouseInCanvas({ x: mx, y: my });

    // 24px 磁吸目標端點搜尋
    const handles = canvasWrapperRef.current.querySelectorAll<HTMLElement>(
      '.fx-handle[data-pin-id]',
    );
    let best: { pinId: string; x: number; y: number; dist: number } | null = null;
    for (const el of handles) {
      const pid = el.getAttribute('data-pin-id');
      if (!pid || pid === pendingPinId) continue;
      const r = el.getBoundingClientRect();
      const hx = r.left + r.width / 2 - wrapperRect.left;
      const hy = r.top + r.height / 2 - wrapperRect.top;
      const dist = Math.hypot(hx - mx, hy - my);
      if (dist <= MAGNETIC_SNAP_RADIUS_PX && (best === null || dist < best.dist)) {
        best = { pinId: pid, x: hx, y: hy, dist };
      }
    }
    setSnappedTarget(best ? { pinId: best.pinId, x: best.x, y: best.y } : null);
  };

  const pendingOriginInCanvas = useMemo<{ x: number; y: number } | null>(() => {
    if (pendingPinId === null || canvasWrapperRef.current === null) return null;
    const wrapperRect = canvasWrapperRef.current.getBoundingClientRect();
    const el = canvasWrapperRef.current.querySelector(
      `[data-pin-id="${CSS.escape(pendingPinId)}"]`,
    );
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2 - wrapperRect.left,
      y: rect.top + rect.height / 2 - wrapperRect.top,
    };
  }, [pendingPinId, mouseInCanvas]);

  const inputTrayItems = Q1_COMPONENT_CATALOG.filter((i) => i.zone === 'input');
  const outputTrayItems = Q1_COMPONENT_CATALOG.filter((i) => i.zone === 'output');

  const activeStrokeColor = activeWireColor === 'AC_YELLOW' ? '#facc15' : '#38bdf8';
  const previewEnd = snappedTarget ?? mouseInCanvas;

  return (
    <div className="wiring-board-wrap">
      {/* 頂部操作列：交直流選線工具 ＋ 示範接線 ＋ 一鍵跳過接線（專練程式）＋ 清空 */}
      <div className="sub-toolbar">
        <div className="sub-toolbar-left">
          <div className="wire-color-picker" role="group" aria-label="交直流選線工具">
            <button
              type="button"
              className={`wire-color-btn is-dc ${activeWireColor === 'DC_BLUE' ? 'is-active' : ''}`}
              onClick={() => onSetActiveWireColor('DC_BLUE')}
              title="直流藍線 DC 24V（快捷鍵 1）"
            >
              <span className="wire-swatch blue" />
              <span>直流線 DC (藍)</span>
              <kbd>1</kbd>
            </button>
            <button
              type="button"
              className={`wire-color-btn is-ac ${activeWireColor === 'AC_YELLOW' ? 'is-active' : ''}`}
              onClick={() => onSetActiveWireColor('AC_YELLOW')}
              title="交流黃線 AC 220V（快捷鍵 2）"
            >
              <span className="wire-swatch yellow" />
              <span>交流線 AC (黃)</span>
              <kbd>2</kbd>
            </button>
          </div>

          <button type="button" className="btn-primary" onClick={handleLoadGoldenWithFit}>
            <IconRefresh size={14} /> 載入第 1 題示範接線
          </button>
          <button
            type="button"
            className="btn-skip-wiring"
            onClick={onSkipWiringToStage2}
            title="自動套用標準接線並直接進入關卡 2 練習階梯圖程式"
          >
            <IconPlayerTrackNext size={14} /> 跳過接線（專練程式）→
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleFitView}
            title="將整張電路圖自動縮放置中顯示（快捷鍵 F）"
          >
            <IconFocusCentered size={14} /> 全覽 <kbd className="inline-kbd">F</kbd>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setPendingPinId(null);
              setSnappedTarget(null);
              setSelectedEdgeId(null);
              setSelectedCompId(null);
              onClearWires();
            }}
          >
            <IconTrash size={14} /> 清空重接
          </button>
          <span className="hint-text">
            {placedComponents.length}/{Q1_COMPONENT_CATALOG.length} 元件 · {netlist.edges.length} 線
          </span>

          <div ref={helpAnchorRef} className="wiring-help-anchor">
            <button
              type="button"
              className={`btn-wiring-help ${helpOpen ? 'is-open' : ''}`}
              onClick={() => setHelpOpen((v) => !v)}
              aria-expanded={helpOpen}
              title="查看接線與快捷鍵操作說明"
            >
              <IconHelp size={15} /> 操作說明
            </button>
            {helpOpen && (
              <div className="wiring-help-popover" role="dialog" aria-label="接線盤操作說明">
                <div className="wiring-help-head">
                  <strong>接線操作速查</strong>
                  <button
                    type="button"
                    className="wiring-help-close"
                    onClick={() => setHelpOpen(false)}
                    aria-label="關閉操作說明"
                  >
                    <IconX size={15} />
                  </button>
                </div>
                <ul>
                  <li>
                    <strong>拉線</strong>：點一下起點再點終點（24px 自動磁吸），或直接按住拖曳連線。
                  </li>
                  <li>
                    <strong>切線色</strong>：按 <kbd>1</kbd> 直流藍線、按 <kbd>2</kbd> 交流黃線。
                  </li>
                  <li>
                    <strong>刪線 / 改色</strong>：右鍵導線直接秒刪；左鍵導線於中點改色或刪除。
                  </li>
                  <li>
                    <strong>元件操作</strong>：單擊元件出現虛線框可拖移、切 <code>a/b</code> 或按右上角 <code>×</code> 刪除。
                  </li>
                  <li>
                    <strong>快速全覽</strong>：按 <kbd>F</kbd> 鍵將整張電路圖自動縮放置中。
                  </li>
                </ul>
              </div>
            )}
          </div>
        </div>

        {wiringResult.diagnostics.length > 0 && (
          <div className="wiring-diag-pill">
            <IconAlertOctagon size={14} />
            {wiringResult.diagnostics[0]?.code}: {wiringResult.diagnostics[0]?.message}
          </div>
        )}
      </div>

      {/* Phase 3.3：放大版現場元件託盤（附一鍵收合／展開） */}
      <div
        className={`comp-tray is-enlarged ${trayCollapsed ? 'is-collapsed' : ''}`}
        role="region"
        aria-label="第 1 題現場電氣符號託盤"
      >
        <div className="comp-tray-topbar">
          <span className="comp-tray-topbar-title">
            現場元件庫（{placedComponents.length}/{Q1_COMPONENT_CATALOG.length} 已放置）
          </span>
          <button
            type="button"
            className="comp-tray-toggle-btn"
            onClick={() => setTrayCollapsed((v) => !v)}
            aria-expanded={!trayCollapsed}
          >
            {trayCollapsed ? (
              <>
                <IconChevronDown size={14} /> 展開元件庫
              </>
            ) : (
              <>
                <IconChevronUp size={14} /> 收合元件庫
              </>
            )}
          </button>
        </div>

        {!trayCollapsed && (
          <div className="comp-tray-body">
            <div className="comp-tray-group">
              <span className="comp-tray-label">輸入元件（自選 a / b）</span>
              <div className="comp-tray-pills">
                {inputTrayItems.map((item) => {
                  const placed = placedById.get(item.id);
                  if (item.kind === 'PB' || item.kind === 'TH') {
                    const miniKind = item.kind;
                    return (
                      <div
                        key={item.id}
                        className={`comp-pair-chip ${placed ? 'is-placed' : ''}`}
                      >
                        <span className="comp-pair-name">{item.shortLabel}</span>
                        {(['NO', 'NC'] as const).map((cType) => {
                          const isThisActive = placed?.contactType === cType;
                          return (
                            <button
                              key={cType}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('application/laddernet-comp', item.id);
                                e.dataTransfer.setData('application/laddernet-contact', cType);
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              onClick={() => onPlaceComponent(item.id, undefined, cType)}
                              className={`comp-ab-btn ${isThisActive ? 'is-selected' : ''}`}
                              title={`${item.shortLabel} ${cType === 'NO' ? '常開 a 接點' : '常閉 b 接點'}（點擊或拖曳至畫布）`}
                            >
                              <MiniContactIconSvg kind={miniKind} contactType={cType} />
                              <span>{cType === 'NO' ? 'a' : 'b'}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable={!placed}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/laddernet-comp', item.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => onPlaceComponent(item.id)}
                      disabled={placed !== undefined}
                      className={`comp-pill zone-in ${item.kind === 'SR_CONTACT' ? 'is-sr-remote-chip' : ''} ${placed ? 'is-placed' : ''}`}
                      title={
                        placed
                          ? `${item.title} 已放置於畫布`
                          : item.kind === 'SR_CONTACT'
                            ? `${item.title}（XPS-AF 遠端接點符號，可拖放或點左側 EMO IN 箭頭快速擺放）`
                            : `拖曳或點擊放置 ${item.title}`
                      }
                    >
                      {placed ? <IconCheck size={13} /> : <IconPlus size={13} />}
                      <strong>{item.shortLabel}</strong>
                      {item.kind === 'SR_CONTACT' && <small className="sr-remote-tag">XPS-AF遠端</small>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="comp-tray-group">
              <span className="comp-tray-label">輸出元件</span>
              <div className="comp-tray-pills">
                {outputTrayItems.map((item) => {
                  const placed = placedById.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable={!placed}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/laddernet-comp', item.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => onPlaceComponent(item.id)}
                      disabled={placed}
                      className={`comp-pill zone-out ${item.kind === 'MC_AUX' ? 'is-aux-chip' : ''} ${item.kind === 'SR_CONTACT' ? 'is-sr-remote-chip' : ''} ${placed ? 'is-placed' : ''}`}
                      title={
                        placed
                          ? `${item.title} 已放置於畫布`
                          : item.kind === 'SR_CONTACT'
                            ? `${item.title}（XPS-AF 遠端接點符號，可拖放或點左側 MC OUT 箭頭快速擺放）`
                            : `拖曳或點擊放置 ${item.title}`
                      }
                    >
                      {placed ? <IconCheck size={13} /> : <IconPlus size={13} />}
                      <strong>{item.shortLabel}</strong>
                      {item.kind === 'SR_CONTACT' && <small className="sr-remote-tag">XPS-AF遠端</small>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 標準電氣符號直連畫布（4 常駐主體 ＋ 幾何 T 字圓點疊層 ＋ 雙模磁吸拉線 ＋ 右鍵秒刪） */}
      <div
        className={`rf-canvas ${pendingPinId !== null ? 'is-click-wiring' : ''}`}
        ref={canvasWrapperRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onMouseMove={handleCanvasMouseMove}
      >
        {pendingPinId !== null && (
          <div className="click-wire-banner">
            <span
              className={`wire-swatch ${activeWireColor === 'AC_YELLOW' ? 'yellow' : 'blue'}`}
            />
            <span>
              {snappedTarget !== null ? (
                <>
                  已磁吸目標 <code>{snappedTarget.pinId}</code>，點擊即連線（起點 <code>{pendingPinId}</code>）
                </>
              ) : (
                <>
                  移動至目標端點附近自動磁吸連線（起點：<code>{pendingPinId}</code> · 按 <kbd>Esc</kbd> 或點空白處取消）
                </>
              )}
            </span>
          </div>
        )}

        <BoardInteractionContext.Provider value={interactionCtx}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={onNodesChange}
            onNodeClick={handleNodeClick}
            onNodeDragStop={handleNodeDragStop}
            connectionMode={ConnectionMode.Loose}
            connectionRadius={26}
            edgesReconnectable
            reconnectRadius={20}
            deleteKeyCode={null}
            connectionLineStyle={{ stroke: activeStrokeColor, strokeWidth: 2.8 }}
            onConnect={handleConnect}
            onReconnect={handleReconnect}
            onEdgeClick={handleEdgeClick}
            onEdgeContextMenu={handleEdgeContextMenu}
            onEdgeDoubleClick={handleEdgeDoubleClick}
            onPaneClick={handlePaneClick}
            fitView
            fitViewOptions={{ padding: 0.08 }}
            minZoom={0.35}
            maxZoom={1.7}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#1e293b" gap={22} />
            <Controls />
            <WireJunctionOverlay
              netlistEdges={netlist.edges}
              pinToNodeIdMap={pinToNodeIdMap}
              onCoveredPinsChange={setPinsCoveredByBusDot}
            />
          </ReactFlow>
        </BoardInteractionContext.Provider>

        {pendingOriginInCanvas !== null && previewEnd !== null && (
          <svg className="click-wire-preview-svg" aria-hidden="true">
            <line
              x1={pendingOriginInCanvas.x}
              y1={pendingOriginInCanvas.y}
              x2={previewEnd.x}
              y2={previewEnd.y}
              stroke={activeStrokeColor}
              strokeWidth={snappedTarget !== null ? '3' : '2.4'}
              strokeDasharray={snappedTarget !== null ? undefined : '6 4'}
            />
            <circle
              cx={pendingOriginInCanvas.x}
              cy={pendingOriginInCanvas.y}
              r="5"
              fill={activeStrokeColor}
            />
            {snappedTarget !== null && (
              <circle
                cx={snappedTarget.x}
                cy={snappedTarget.y}
                r="8"
                fill="none"
                stroke={activeStrokeColor}
                strokeWidth="2.4"
              />
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

export function WiringBoard(props: WiringBoardProps) {
  return (
    <ReactFlowProvider>
      <WiringBoardInner {...props} />
    </ReactFlowProvider>
  );
}
