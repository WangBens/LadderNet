import { Handle, Position, type Node } from '@xyflow/react';
import {
  createContext,
  useContext,
  useRef,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  CommWiringStatus,
  PhotoSensorMode,
  ProxSensorChannelStatus,
  ProxWiringStatus,
  ServoWiringStatus,
} from '@laddernet/core-wiring';
import type { WiringComponentId } from '../../store/wiringCatalog.js';

export type PinJunctionState = 'NONE' | 'DC_BLUE' | 'AC_YELLOW' | 'MIXED';
export type SrRemoteLink = 'EMO_IN' | 'MC_OUT';

export interface BoardInteractionContextValue {
  pendingPinId: string | null;
  snappedTargetPinId: string | null;
  highlightedPinId: string | null;
  junctionByPin: Record<string, PinJunctionState>;
  pinsCoveredByBusDot: Set<string>;
  hoveredSrLink: SrRemoteLink | null;
  setHoveredSrLink: (link: SrRemoteLink | null) => void;
  onPinShortClick: (pinId: string) => void;
  onQuickPlaceSrRemote: (link: SrRemoteLink) => void;
}

export const BoardInteractionContext = createContext<BoardInteractionContextValue>({
  pendingPinId: null,
  snappedTargetPinId: null,
  highlightedPinId: null,
  junctionByPin: {},
  pinsCoveredByBusDot: new Set(),
  hoveredSrLink: null,
  setHoveredSrLink: () => {},
  onPinShortClick: () => {},
  onQuickPlaceSrRemote: () => {},
});

export interface TerminalHandleProps {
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
 * 統一接線端點 Handle：
 * - 透過 ::before 提供 26×26px（緊湊區 22×22px）透明擴大感應熱區 + nodrag 防誤拖節點
 * - 精準區分短按（位移 < 5px 進入 Click-to-Connect 24px 磁吸預覽）與拖曳（位移 ≥ 5px 走 React Flow onConnect）
 * - 母線已畫出幾何 T 字實心圓點之端點保持俐落空心圓，避免雙重圓點雜亂（MIXED 危險警示一律保留）
 */
export function TerminalHandle({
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
    highlightedPinId,
    junctionByPin,
    pinsCoveredByBusDot,
    onPinShortClick,
  } = useContext(BoardInteractionContext);

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const junction = junctionByPin[pinId] ?? 'NONE';
  const isPending = pendingPinId === pinId;
  const isSnapTarget = snappedTargetPinId === pinId;
  const isTutorPinHighlight = highlightedPinId === pinId;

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
        isTutorPinHighlight ? 'is-tutor-pin-highlight' : '',
        junctionClass,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export function ScrewVisual({ short, ac }: { short?: boolean; ac?: boolean }) {
  return (
    <span
      className={`fx-screw ${ac ? 'is-ac' : ''} ${short ? 'is-short' : ''}`}
      aria-hidden="true"
    />
  );
}

export interface PlcUnitNodeData extends Record<string, unknown> {
  xState: Record<string, boolean>;
  yState: Record<string, boolean>;
  shortNodeIds: string[];
  polarityLabel: string;
  plcAcPowered: boolean;
  allowPlcInternalDc24v: boolean;
  plcBannerLabel: string;
  plcModel: 'FX3U_MR' | 'FX3U_32MT' | 'FX3U_32MR_COMM' | 'FX3U_32MR';
  /** Phase 8.2：FX3U_32MR 中指定呈現 DC 低壓藍端之 COM 群組（例如第 6 題 ['COM4']） */
  dcComGroups?: ReadonlyArray<string>;
  commChannel?: CommWiringStatus;
}

export interface SmcUnitNodeData extends Record<string, unknown> {
  m1State: 'STOP' | 'STARTING' | 'RUNNING';
  smcProgress: number;
  bypassClosed: boolean;
  startEnergized: boolean;
  overloadTripped: boolean;
  olContactType?: 'NO' | 'NC';
  shortNodeIds: string[];
  onToggleOlContactType?: () => void;
}

export interface InvUnitNodeData extends Record<string, unknown> {
  actualFreqHz: number;
  fwdActive: boolean;
  spsActive: boolean;
  overloadTripped: boolean;
  olContactType?: 'NO' | 'NC';
  proxChannel?: ProxWiringStatus;
  shortNodeIds: string[];
  onToggleOlContactType?: () => void;
}

export interface LoadCellModuleNodeData extends Record<string, unknown> {
  commChannel?: CommWiringStatus;
  shortNodeIds: string[];
}

export interface ThumbwheelNodeData extends Record<string, unknown> {
  commChannel?: CommWiringStatus;
  shortNodeIds: string[];
}

export interface ServoDriveNodeData extends Record<string, unknown> {
  servoChannel?: ServoWiringStatus;
  servoReady: boolean;
  servoMainPower: boolean;
  shortNodeIds: string[];
}

export interface AcSourceNodeData extends Record<string, unknown> {
  shortNodeIds: string[];
}

export interface PsuUnitNodeData extends Record<string, unknown> {
  psuAcPowered: boolean;
  shortNodeIds: string[];
}

export interface SrUnitNodeData extends Record<string, unknown> {
  srDcPowered: boolean;
  srPolarityReversed: boolean;
  safeReady: boolean;
  shortNodeIds: string[];
}

export interface HmiUnitNodeData extends Record<string, unknown> {
  hmiDcPowered: boolean;
  hmiPolarityReversed: boolean;
  shortNodeIds: string[];
}

export interface SymbolDeviceNodeData extends Record<string, unknown> {
  questionId: string;
  compId: WiringComponentId;
  contactType?: 'NO' | 'NC';
  active: boolean;
  cosPosition: '1' | '2';
  cos3Position?: '0' | '1' | '2';
  sensorMode?: PhotoSensorMode;
  sensorPolarity?: 'PNP' | 'NPN';
  proxStatus?: ProxSensorChannelStatus;
  shortNodeIds: string[];
  onToggleContactType: (id: WiringComponentId) => void;
  onRemoveComponent: (id: WiringComponentId) => void;
}

export type WiringCanvasNode =
  | Node<PlcUnitNodeData, 'plcUnit'>
  | Node<AcSourceNodeData, 'acSource'>
  | Node<PsuUnitNodeData, 'psuUnit'>
  | Node<SrUnitNodeData, 'srUnit'>
  | Node<HmiUnitNodeData, 'hmiUnit'>
  | Node<ServoDriveNodeData, 'servoDrive'>
  | Node<LoadCellModuleNodeData, 'loadCellModule'>
  | Node<ThumbwheelNodeData, 'thumbwheelModule'>
  | Node<SmcUnitNodeData, 'smcUnit'>
  | Node<InvUnitNodeData, 'invUnit'>
  | Node<SymbolDeviceNodeData, 'elecSymbol'>;
