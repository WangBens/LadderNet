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
  ConnectionMode,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  IconAlertOctagon,
  IconBolt,
  IconCheck,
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
  BzSymbolSvg,
  CosSymbolSvg,
  McAuxSymbolSvg,
  McCoilSymbolSvg,
  MiniContactIconSvg,
  PbSymbolSvg,
  PlSymbolSvg,
  ThSymbolSvg,
} from './ElectricalSymbols.js';

export type PinJunctionState = 'NONE' | 'DC_BLUE' | 'AC_YELLOW' | 'MIXED';

interface BoardInteractionContextValue {
  pendingPinId: string | null;
  junctionByPin: Record<string, PinJunctionState>;
  onPinClick: (pinId: string) => void;
}

const BoardInteractionContext = createContext<BoardInteractionContextValue>({
  pendingPinId: null,
  junctionByPin: {},
  onPinClick: () => {},
});

interface TerminalHandleProps {
  pinId: string;
  position: Position;
  className?: string;
  style?: CSSProperties;
  isShort?: boolean;
  isActive?: boolean;
  title?: string;
}

/**
 * 統一接線端點 Handle：
 * - 支援滑鼠拖曳拉線（ConnectionMode.Loose，不限起迄方向）
 * - 支援點擊起點 → 跟隨預覽線 → 點擊終點（Click-to-Connect）
 * - 當 ≥ 2 條導線交會於該端點時，自動渲染同色實心接點小圓點（藍點 / 黃點 / 混接閃紅點）
 */
function TerminalHandle({
  pinId,
  position,
  className = '',
  style,
  isShort = false,
  isActive = false,
  title,
}: TerminalHandleProps) {
  const { pendingPinId, junctionByPin, onPinClick } = useContext(BoardInteractionContext);
  const junction = junctionByPin[pinId] ?? 'NONE';
  const isPending = pendingPinId === pinId;

  const junctionClass =
    junction === 'DC_BLUE'
      ? 'is-jdot-blue'
      : junction === 'AC_YELLOW'
        ? 'is-jdot-yellow'
        : junction === 'MIXED'
          ? 'is-jdot-mixed'
          : '';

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
          ? `已選起點 ${pinId}，請點選另一端點完成連線（Esc 取消）`
          : `拖曳或點擊端點 ${pinId} 連線`)
      }
      onClick={(e: ReactMouseEvent) => {
        e.stopPropagation();
        onPinClick(pinId);
      }}
      className={[
        'fx-handle',
        className,
        isActive ? 'is-active' : '',
        isShort ? 'is-short' : '',
        isPending ? 'is-pending' : '',
        junctionClass,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

interface PlcUnitNodeData extends Record<string, unknown> {
  xState: Record<string, boolean>;
  yState: Record<string, boolean>;
  shortNodeIds: string[];
  polarityLabel: string;
  plcAcPowered: boolean;
}

interface AcSourceNodeData extends Record<string, unknown> {
  shortNodeIds: string[];
}

interface AcBusNodeData extends Record<string, unknown> {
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
  | Node<AcBusNodeData, 'acBus'>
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
 * 左側 AC 220V 控制電源座（L / N），以交流黃線供電至 PLC 左側 L / N 端子。
 */
function AcSourceNode({ data }: NodeProps<Node<AcSourceNodeData, 'acSource'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const lShort = shortSet.has('pwr_ac_l');
  const nShort = shortSet.has('pwr_ac_n');

  return (
    <div className="ac-source-box">
      <div className="ac-source-head">AC 220V</div>
      <div className="ac-source-pins">
        <div className={`ac-source-row ${lShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">L</span>
          <ScrewVisual ac short={lShort} />
          <TerminalHandle
            pinId="pwr_ac_l"
            position={Position.Right}
            className="right is-ac-pin"
            isShort={lShort}
            title="AC 220V 相線 L（交流黃線）"
          />
        </div>
        <div className={`ac-source-row ${nShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">N</span>
          <ScrewVisual ac short={nShort} />
          <TerminalHandle
            pinId="pwr_ac_n"
            position={Position.Right}
            className="right is-ac-pin"
            isShort={nShort}
            title="AC 220V 中性線 N（交流黃線）"
          />
        </div>
      </div>
      <div className="ac-source-foot">控制電源</div>
    </div>
  );
}

/**
 * 中央擬真三菱 FX PLC 本體節點：
 * - 左側開放真實交流受電端：L / G / N（可直連左側 AC 220V 電源座）
 * - 上排直流輸入端子：24V / 0V / S/S / X0–X22
 * - 下排繼電器輸出端子：4 點共用端 COM1(Y0–Y3) ~ COM4(Y14–Y17)
 */
function PlcUnitNode({ data }: NodeProps<Node<PlcUnitNodeData, 'plcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);

  return (
    <div className="fx-plc-chassis">
      {/* 左側開放接線之交流受電端 L / G / N */}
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
        <div className="fx-ac-sub">100–240V</div>
      </div>

      {/* 主機本體 */}
      <div className="fx-plc-main">
        {/* 上排 DC 24V 輸入端子列 */}
        <div className="fx-rail-row fx-top-rail">
          {[
            { id: 'pwr_24v', label: '24V', cls: 'term-pwr-pos', led: data.plcAcPowered },
            { id: 'pwr_0v', label: '0V', cls: 'term-pwr-gnd', led: false },
            { id: 'plc_ss', label: 'S/S', cls: 'term-ss', led: false },
            ...PLC_INPUT_ADDRESSES.map((addr) => ({
              id: `plc_${addr.toLowerCase()}`,
              label: addr,
              cls: 'term-in',
              led: Boolean(data.xState[addr]),
            })),
          ].map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-term-cell ${term.cls} ${term.led ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Top}
                  className="top is-dc-pin"
                  isActive={term.led}
                  isShort={isShort}
                  title={`PLC DC 端子 ${term.label}`}
                />
                <ScrewVisual short={isShort} />
                <span className="fx-term-lbl">{term.label}</span>
                <span className={`fx-led ${term.led ? 'on' : ''}`} />
              </div>
            );
          })}
        </div>

        {/* PLC 中央銘牌與狀態列 */}
        <div className="fx-plc-body-center">
          <div className="fx-brand">
            <span className="fx-model">MELSEC FX SERIES</span>
            <span className="fx-desc">01300 外部接線端子台 · 上排 DC 24V（藍線） / 左側與下排 AC 220V（黃線）</span>
          </div>
          <div className="fx-status-strip">
            <span className={`fx-status-dot ${data.plcAcPowered ? 'on' : 'off'}`}>
              {data.plcAcPowered ? 'POWER ON' : 'NO AC PWR'}
            </span>
            <span className="fx-polarity-pill">{data.polarityLabel}</span>
          </div>
        </div>

        {/* 下排 AC 繼電器輸出端子列（真實 4 點共用端 COM1~COM4 分組） */}
        <div className="fx-rail-row fx-bottom-rail">
          {PLC_COM_GROUPS.map((grp) => {
            const comShort = shortSet.has(grp.comId);
            return (
              <div key={grp.comGroup} className="fx-com-group">
                <div className={`fx-term-cell term-com ${comShort ? 'is-short' : ''}`}>
                  <span className="fx-com-tag">{grp.label}</span>
                  <ScrewVisual ac short={comShort} />
                  <TerminalHandle
                    pinId={grp.comId}
                    position={Position.Bottom}
                    className="bottom is-ac-pin"
                    isShort={comShort}
                    title={`PLC 輸出共用端 ${grp.label}（交流黃線）`}
                  />
                </div>
                {grp.outputs.map((yAddr) => {
                  const id = `plc_${yAddr.toLowerCase()}`;
                  const isOn = Boolean(data.yState[yAddr]);
                  const isShort = shortSet.has(id);
                  return (
                    <div
                      key={id}
                      className={`fx-term-cell term-out ${isOn ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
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
                        title={`PLC 輸出點 ${yAddr}（交流黃線）`}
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
 * 下方 AC 220V 輸出電源匯流排（L 供電匯流排 / N 負載回線，與左側 AC 220V 電源座同電位）。
 */
function AcBusNode({ data }: NodeProps<Node<AcBusNodeData, 'acBus'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const lShort = shortSet.has('pwr_ac_l_bot');
  const nShort = shortSet.has('pwr_ac_n_bot');

  return (
    <div className="fx-power-bus is-ac-bus">
      <div className={`fx-bus-term ac-l ${lShort ? 'is-short' : ''}`}>
        <TerminalHandle
          pinId="pwr_ac_l_bot"
          position={Position.Top}
          className="top is-ac-pin"
          isShort={lShort}
          title="AC 220V 相線 L 輸出匯流排（交流黃線）"
        />
        <ScrewVisual ac short={lShort} />
        <span>AC 220V L（COM 供電匯流排 · 黃線）</span>
      </div>
      <div className="fx-bus-mid">AC 220V 控制迴路輸出匯流排（與左側 AC 電源座同電位）</div>
      <div className={`fx-bus-term ac-n ${nShort ? 'is-short' : ''}`}>
        <TerminalHandle
          pinId="pwr_ac_n_bot"
          position={Position.Top}
          className="top is-ac-pin"
          isShort={nShort}
          title="AC 220V 中性線 N 負載回線（交流黃線）"
        />
        <ScrewVisual ac short={nShort} />
        <span>AC 220V N（負載公共回線 · 黃線）</span>
      </div>
    </div>
  );
}

/**
 * Phase 2.9：無黑底卡片、純標準工業配線 SVG 電氣符號節點，端點直接掛於符號引線末端。
 */
function ElectricalSymbolNode({
  data,
}: NodeProps<Node<SymbolDeviceNodeData, 'elecSymbol'>>) {
  const spec = Q1_COMPONENT_BY_ID[data.compId];
  const shortSet = new Set(data.shortNodeIds);

  // 1. 按鈕開關 PB1 / PB2（左右端點，右鍵或懸停鈕可原地切換 a/b 保留導線）
  if (spec.kind === 'PB' || spec.kind === 'TH') {
    const cType = data.contactType ?? 'NO';
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-${spec.kind.toLowerCase()} ${data.active ? 'is-live' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          data.onToggleContactType(spec.id);
        }}
        title={`${spec.shortLabel}（右鍵可原地切換 a / b 接點）`}
      >
        <div className="elec-hover-tools nodrag nopan">
          <button
            type="button"
            className="elec-micro-tool"
            onClick={() => data.onToggleContactType(spec.id)}
            title="切換常開 (a) / 常閉 (b) 接點（保留已連導線）"
          >
            <IconSwitchHorizontal size={10} /> {cType === 'NO' ? 'a→b' : 'b→a'}
          </button>
          <button
            type="button"
            className="elec-micro-tool is-del"
            onClick={() => data.onRemoveComponent(spec.id)}
            title="從畫布移除此元件"
          >
            <IconX size={10} />
          </button>
        </div>

        <TerminalHandle
          pinId={pinA}
          position={Position.Left}
          className="left is-symbol-pin"
          style={{ top: '57.7%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 端點 A`}
        />
        {spec.kind === 'PB' ? (
          <PbSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : (
          <ThSymbolSvg contactType={cType} label={spec.shortLabel} tripped={!data.active} />
        )}
        <TerminalHandle
          pinId={pinB}
          position={Position.Right}
          className="right is-symbol-pin"
          style={{ top: '57.7%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 端點 B`}
        />
      </div>
    );
  }

  // 2. COS 3 腳二段切換開關（左上 1[NC]、右上 2[NO]、底 COM）
  if (spec.kind === 'COS') {
    return (
      <div className="elec-node kind-cos" title="COS 二段切換開關（下 COM、左上 1、右上 2）">
        <div className="elec-hover-tools nodrag nopan">
          <button
            type="button"
            className="elec-micro-tool is-del"
            onClick={() => data.onRemoveComponent('COS')}
            title="從畫布移除 COS"
          >
            <IconX size={10} />
          </button>
        </div>

        <TerminalHandle
          pinId="cos_1"
          position={Position.Left}
          className="left is-symbol-pin"
          style={{ top: '21.6%' }}
          isShort={shortSet.has('cos_1')}
          title="COS 位置 1 接點 (NC)"
        />
        <TerminalHandle
          pinId="cos_2"
          position={Position.Right}
          className="right is-symbol-pin"
          style={{ top: '21.6%' }}
          isShort={shortSet.has('cos_2')}
          title="COS 位置 2 接點 (NO)"
        />
        <CosSymbolSvg position={data.cosPosition} label="COS" />
        <TerminalHandle
          pinId="cos_com"
          position={Position.Bottom}
          className="bottom is-symbol-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has('cos_com')}
          title="COS 共用端 (COM)"
        />
      </div>
    );
  }

  // 3. 安全電驛 SR（精簡 CAD 虛線模組框，3 組電氣完全隔離之乾接點符號：a1 / a2 / b1，無劇透）
  if (spec.kind === 'SR') {
    const contactRows: ReadonlyArray<{
      code: string;
      type: 'NO' | 'NC';
      pinA: string;
      pinB: string;
    }> = [
      { code: 'a1', type: 'NO', pinA: 'sr_no0_a', pinB: 'sr_no0_b' },
      { code: 'a2', type: 'NO', pinA: 'sr_no1_a', pinB: 'sr_no1_b' },
      { code: 'b1', type: 'NC', pinA: 'sr_nc0_a', pinB: 'sr_nc0_b' },
    ];

    return (
      <div className={`elec-node kind-sr ${data.active ? 'is-live' : ''}`}>
        <div className="elec-hover-tools nodrag nopan">
          <button
            type="button"
            className="elec-micro-tool is-del"
            onClick={() => data.onRemoveComponent('SR')}
            title="從畫布移除 SR 安全電驛"
          >
            <IconX size={10} />
          </button>
        </div>

        <div className="elec-sr-header">
          <strong>SR</strong>
          <span>安全電驛</span>
        </div>

        <div className="elec-sr-contacts">
          {contactRows.map((row) => (
            <div key={row.code} className="elec-sr-row">
              <TerminalHandle
                pinId={row.pinA}
                position={Position.Left}
                className="left is-symbol-pin"
                isShort={shortSet.has(row.pinA)}
                title={`SR 乾接點 ${row.code} (${row.type}) 端點 A`}
              />
              <span className="elec-sr-code">{row.code}</span>
              <svg viewBox="0 0 64 22" className="elec-sr-mini-svg" aria-hidden="true">
                <line x1="0" y1="12" x2="14" y2="12" stroke="#e2e8f0" strokeWidth="1.9" />
                <line x1="50" y1="12" x2="64" y2="12" stroke="#e2e8f0" strokeWidth="1.9" />
                {row.type === 'NO' ? (
                  <line x1="18" y1="11" x2="46" y2="3" stroke="#e2e8f0" strokeWidth="2.1" strokeLinecap="round" />
                ) : (
                  <>
                    <line x1="18" y1="12" x2="49" y2="16" stroke="#e2e8f0" strokeWidth="2.1" strokeLinecap="round" />
                    <line x1="47" y1="12" x2="47" y2="19" stroke="#e2e8f0" strokeWidth="1.8" />
                  </>
                )}
                <circle cx="16" cy="12" r="3" fill="#0b1120" stroke="#e2e8f0" strokeWidth="1.8" />
                <circle cx="48" cy="12" r="3" fill="#0b1120" stroke="#e2e8f0" strokeWidth="1.8" />
              </svg>
              <TerminalHandle
                pinId={row.pinB}
                position={Position.Right}
                className="right is-symbol-pin"
                isShort={shortSet.has(row.pinB)}
                title={`SR 乾接點 ${row.code} (${row.type}) 端點 B`}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 4. 獨立 MC1-a ~ MC3-a 常開輔助接點符號（上下引線端點）
  if (spec.kind === 'MC_AUX') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div className={`elec-node kind-mc-aux ${data.active ? 'is-live' : ''}`}>
        <div className="elec-hover-tools nodrag nopan">
          <button
            type="button"
            className="elec-micro-tool is-del"
            onClick={() => data.onRemoveComponent(spec.id)}
            title={`移除 ${spec.shortLabel}`}
          >
            <IconX size={10} />
          </button>
        </div>

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-ac-pin"
          style={{ left: '35.1%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 (13)`}
        />
        <McAuxSymbolSvg label={spec.shortLabel} active={data.active} />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-ac-pin"
          style={{ left: '35.1%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 (14)`}
        />
      </div>
    );
  }

  // 5. MC 線圈圓圈 / PL 四角光芒指示燈 / BZ 蜂鳴器（上下端點直連）
  const pinA = spec.pinIds[0]!;
  const pinB = spec.pinIds[1]!;
  return (
    <div className={`elec-node kind-load ${data.active ? 'is-live' : ''}`}>
      <div className="elec-hover-tools nodrag nopan">
        <button
          type="button"
          className="elec-micro-tool is-del"
          onClick={() => data.onRemoveComponent(spec.id)}
          title={`移除 ${spec.shortLabel}`}
        >
          <IconX size={10} />
        </button>
      </div>

      <TerminalHandle
        pinId={pinA}
        position={Position.Top}
        className="top is-symbol-pin is-ac-pin"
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
        isShort={shortSet.has(pinB)}
        title={`${spec.shortLabel} 下端點`}
      />
    </div>
  );
}

const NODE_TYPES = {
  plcUnit: PlcUnitNode,
  acSource: AcSourceNode,
  acBus: AcBusNode,
  elecSymbol: ElectricalSymbolNode,
};

interface WiringBoardProps {
  netlist: Netlist;
  placedComponents: PlacedComponentState[];
  activeWireColor: WireColor;
  wiringResult: WiringSolveResult;
  polarityLabel: string;
  plcAcPowered: boolean;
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
  onUpdateWireColor: (edgeId: string, wireColor: WireColor) => void;
  onRemoveWire: (edgeId: string) => void;
  onLoadGolden: () => void;
  onClearWires: () => void;
}

function WiringBoardInner({
  netlist,
  placedComponents,
  activeWireColor,
  wiringResult,
  polarityLabel,
  plcAcPowered,
  plcMemory,
  plantSnapshot,
  onSetActiveWireColor,
  onPlaceComponent,
  onMoveComponent,
  onRemoveComponent,
  onToggleContactType,
  onAddWire,
  onUpdateWireColor,
  onRemoveWire,
  onLoadGolden,
  onClearWires,
}: WiringBoardProps) {
  const reactFlow = useReactFlow<WiringCanvasNode, Edge>();
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);

  const [pendingPinId, setPendingPinId] = useState<string | null>(null);
  const [mouseInCanvas, setMouseInCanvas] = useState<{ x: number; y: number } | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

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

  // 統計各端點連線數與線色：≥ 2 條導線交會處渲染同色實心小圓點（混接閃紅點）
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

  // 建立每個 WiringNode.id 對應至畫布 React Flow Node.id 的索引
  const pinToNodeIdMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set('pwr_ac_l', 'ac_power_source');
    map.set('pwr_ac_n', 'ac_power_source');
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
    map.set('pwr_ac_l_bot', 'ac_power_bus');
    map.set('pwr_ac_n_bot', 'ac_power_bus');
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
        case 'SR':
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

  // 鍵盤快捷鍵：1=直流藍線、2=交流黃線（嚴格防文字輸入框誤觸）、Esc 取消選取、Del 刪選中導線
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
      } else if (e.key === 'Escape') {
        setPendingPinId(null);
        setSelectedEdgeId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedEdgeId !== null) {
        e.preventDefault();
        onRemoveWire(selectedEdgeId);
        setSelectedEdgeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSetActiveWireColor, selectedEdgeId, onRemoveWire]);

  // 若選中之導線已被刪除則清空選取
  useEffect(() => {
    if (selectedEdgeId !== null && !netlist.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
  }, [netlist.edges, selectedEdgeId]);

  const handlePinClick = useCallback(
    (pinId: string) => {
      setSelectedEdgeId(null);
      setPendingPinId((prev) => {
        if (prev === null) return pinId;
        if (prev === pinId) return null;
        onAddWire(prev, pinId, activeWireColor);
        return null;
      });
    },
    [onAddWire, activeWireColor],
  );

  const interactionCtx = useMemo<BoardInteractionContextValue>(
    () => ({
      pendingPinId,
      junctionByPin,
      onPinClick: handlePinClick,
    }),
    [pendingPinId, junctionByPin, handlePinClick],
  );

  const stateFingerprint = useMemo(() => {
    const xBits = PLC_INPUT_ADDRESSES.map((k) => (wiringResult.plcInputs[k] ? '1' : '0')).join('');
    const yBits = PLC_COM_GROUPS.flatMap((g) => g.outputs)
      .map((k) => (plcMemory?.Y[k] ? '1' : '0'))
      .join('');
    const compKey = placedComponents
      .map((c) => `${c.id}:${c.contactType ?? ''}:${getDeviceActive(c.id) ? '1' : '0'}`)
      .join(',');
    return `${xBits}|${yBits}|${compKey}|${polarityLabel}|${plcAcPowered ? '1' : '0'}|${plantSnapshot.controls.cosPosition}|${shortNodeIds.join(',')}`;
  }, [
    wiringResult.plcInputs,
    plcMemory,
    placedComponents,
    getDeviceActive,
    polarityLabel,
    plcAcPowered,
    plantSnapshot.controls.cosPosition,
    shortNodeIds,
  ]);

  const buildNodes = useCallback(
    (existing?: WiringCanvasNode[]): WiringCanvasNode[] => {
      const posMap = new Map<string, { x: number; y: number }>();
      if (existing) {
        for (const n of existing) {
          posMap.set(n.id, n.position);
        }
      }

      const acSourceNode: WiringCanvasNode = {
        id: 'ac_power_source',
        type: 'acSource',
        position: posMap.get('ac_power_source') ?? { x: -75, y: 228 },
        draggable: false,
        data: { shortNodeIds },
      };

      const plcNode: WiringCanvasNode = {
        id: 'plc_unit',
        type: 'plcUnit',
        position: posMap.get('plc_unit') ?? { x: 85, y: 205 },
        draggable: false,
        data: {
          xState: wiringResult.plcInputs,
          yState: plcMemory?.Y ?? {},
          shortNodeIds,
          polarityLabel,
          plcAcPowered,
        },
      };

      const acBusNode: WiringCanvasNode = {
        id: 'ac_power_bus',
        type: 'acBus',
        position: posMap.get('ac_power_bus') ?? { x: 110, y: 650 },
        draggable: false,
        data: { shortNodeIds },
      };

      const devNodes: WiringCanvasNode[] = placedComponents.map((comp) => {
        const nodeId = `dev_${comp.id}`;
        return {
          id: nodeId,
          type: 'elecSymbol',
          position: posMap.get(nodeId) ?? comp.position,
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

      return [acSourceNode, plcNode, acBusNode, ...devNodes];
    },
    [
      wiringResult.plcInputs,
      plcMemory,
      shortNodeIds,
      polarityLabel,
      plcAcPowered,
      placedComponents,
      getDeviceActive,
      plantSnapshot.controls.cosPosition,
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

  const edges = useMemo<Edge[]>(() => {
    const result: Edge[] = [];
    for (const wire of netlist.edges) {
      const srcNode = pinToNodeIdMap.get(wire.from);
      const tgtNode = pinToNodeIdMap.get(wire.to);
      if (srcNode === undefined || tgtNode === undefined) continue;

      const isShortEdge =
        wiringResult.shortCircuit && shortSet.has(wire.from) && shortSet.has(wire.to);
      const isWrongColor = wrongColorEdgeIds.has(wire.id);
      const isSelected = selectedEdgeId === wire.id;
      const baseStroke = wire.wireColor === 'AC_YELLOW' ? '#facc15' : '#38bdf8';

      result.push({
        id: wire.id,
        type: 'smoothstep',
        source: srcNode,
        sourceHandle: wire.from,
        target: tgtNode,
        targetHandle: wire.to,
        animated: isShortEdge,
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
  ]);

  const handleConnect = (conn: Connection): void => {
    if (conn.sourceHandle && conn.targetHandle) {
      onAddWire(conn.sourceHandle, conn.targetHandle, activeWireColor);
      setPendingPinId(null);
    }
  };

  const handleEdgeClick = (_evt: ReactMouseEvent, edge: Edge): void => {
    setPendingPinId(null);
    setSelectedEdgeId((prev) => (prev === edge.id ? null : edge.id));
  };

  const handleEdgeDoubleClick = (_evt: ReactMouseEvent, edge: Edge): void => {
    onRemoveWire(edge.id);
    setSelectedEdgeId(null);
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
    onPlaceComponent(rawId, { x: Math.round(flowPos.x - 42), y: Math.round(flowPos.y - 28) }, cType);
  };

  const handleLoadGoldenWithFit = (): void => {
    setPendingPinId(null);
    setSelectedEdgeId(null);
    onLoadGolden();
    window.setTimeout(() => {
      void reactFlow.fitView({ padding: 0.08, duration: 240 });
    }, 60);
  };

  // Click-to-Connect 即時跟隨虛線起點座標（相對於 .rf-canvas）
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

  const selectedWire = useMemo(
    () => (selectedEdgeId ? netlist.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [selectedEdgeId, netlist.edges],
  );

  const inputTrayItems = Q1_COMPONENT_CATALOG.filter((i) => i.zone === 'input');
  const outputTrayItems = Q1_COMPONENT_CATALOG.filter((i) => i.zone === 'output');

  const activeStrokeColor = activeWireColor === 'AC_YELLOW' ? '#facc15' : '#38bdf8';

  return (
    <div className="wiring-board-wrap">
      {/* 頂部操作列：交直流選線工具 ＋ 示範接線 ＋ 清空 */}
      <div className="sub-toolbar">
        <div className="sub-toolbar-left">
          {/* 顯眼交直流線色選擇器（快捷鍵 1 / 2） */}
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
            className="btn-secondary"
            onClick={() => {
              setPendingPinId(null);
              setSelectedEdgeId(null);
              onClearWires();
            }}
          >
            <IconTrash size={14} /> 清空重接
          </button>
          <button
            type="button"
            className="btn-danger-outline"
            onClick={() => onAddWire('pwr_24v', 'pwr_0v', 'DC_BLUE')}
            title="拉一條 DC 24V+ 直通 0V 導線測試即時短路紅線警示"
          >
            <IconBolt size={14} /> 測試短路
          </button>
          <span className="hint-text">
            {placedComponents.length}/{Q1_COMPONENT_CATALOG.length} 符號 · {netlist.edges.length} 條導線（拖曳或點擊雙端連線，點導線可改色／刪除）
          </span>
        </div>

        {wiringResult.diagnostics.length > 0 && (
          <div className="wiring-diag-pill">
            <IconAlertOctagon size={14} />
            {wiringResult.diagnostics[0]?.code}: {wiringResult.diagnostics[0]?.message}
          </div>
        )}
      </div>

      {/* 無劇透電氣符號元件託盤（PB/TH 並排提供 a 常開與 b 常閉符號，由考生自行判斷） */}
      <div className="comp-tray" role="region" aria-label="第 1 題標準電氣符號託盤">
        <div className="comp-tray-group">
          <span className="comp-tray-label">輸入開關與安全電驛（請依符號自選 a 常開 / b 常閉）</span>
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
                  className={`comp-pill zone-in ${placed ? 'is-placed' : ''}`}
                  title={placed ? `${item.title} 已放置於畫布` : `拖曳或點擊放置 ${item.title}`}
                >
                  {placed ? <IconCheck size={11} /> : <IconPlus size={11} />}
                  <strong>{item.shortLabel}</strong>
                </button>
              );
            })}
          </div>
        </div>

        <div className="comp-tray-group">
          <span className="comp-tray-label">輸出線圈、輔助接點與警報符號</span>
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
                  className={`comp-pill zone-out ${item.kind === 'MC_AUX' ? 'is-aux-chip' : ''} ${placed ? 'is-placed' : ''}`}
                  title={placed ? `${item.title} 已放置於畫布` : `拖曳或點擊放置 ${item.title}`}
                >
                  {placed ? <IconCheck size={11} /> : <IconPlus size={11} />}
                  <strong>{item.shortLabel}</strong>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 標準電氣符號直連畫布（React Flow ConnectionMode.Loose ＋ Click-to-Connect 預覽線 ＋ 同色實心接點小圓點） */}
      <div
        className={`rf-canvas ${pendingPinId !== null ? 'is-click-wiring' : ''}`}
        ref={canvasWrapperRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onMouseMove={(e) => {
          if (pendingPinId === null || canvasWrapperRef.current === null) return;
          const rect = canvasWrapperRef.current.getBoundingClientRect();
          setMouseInCanvas({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        }}
      >
        {/* 選中導線浮動快捷工具列（改藍線 / 改黃線 / 刪除） */}
        {selectedWire !== null && (
          <div className="wire-selected-bar" role="toolbar" aria-label="已選導線操作列">
            <span className="wire-sel-label">
              已選導線（{selectedWire.wireColor === 'AC_YELLOW' ? 'AC 黃線' : 'DC 藍線'}）
            </span>
            <button
              type="button"
              className={`wire-sel-btn is-dc ${selectedWire.wireColor !== 'AC_YELLOW' ? 'is-cur' : ''}`}
              onClick={() => {
                onUpdateWireColor(selectedWire.id, 'DC_BLUE');
                setSelectedEdgeId(null);
              }}
            >
              <span className="wire-swatch blue" /> 轉藍線 (DC)
            </button>
            <button
              type="button"
              className={`wire-sel-btn is-ac ${selectedWire.wireColor === 'AC_YELLOW' ? 'is-cur' : ''}`}
              onClick={() => {
                onUpdateWireColor(selectedWire.id, 'AC_YELLOW');
                setSelectedEdgeId(null);
              }}
            >
              <span className="wire-swatch yellow" /> 轉黃線 (AC)
            </button>
            <button
              type="button"
              className="wire-sel-btn is-del"
              onClick={() => {
                onRemoveWire(selectedWire.id);
                setSelectedEdgeId(null);
              }}
            >
              <IconTrash size={12} /> 刪除
            </button>
            <button
              type="button"
              className="wire-sel-close"
              onClick={() => setSelectedEdgeId(null)}
              title="取消選取 (Esc)"
            >
              <IconX size={12} />
            </button>
          </div>
        )}

        {/* Click-to-Connect 進行中提示條 */}
        {pendingPinId !== null && (
          <div className="click-wire-banner">
            <span
              className={`wire-swatch ${activeWireColor === 'AC_YELLOW' ? 'yellow' : 'blue'}`}
            />
            <span>
              點擊目標端點完成連線（起點：<code>{pendingPinId}</code> · 按 <kbd>Esc</kbd> 或點空白處取消）
            </span>
          </div>
        )}

        <BoardInteractionContext.Provider value={interactionCtx}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onNodeDragStop={handleNodeDragStop}
            connectionMode={ConnectionMode.Loose}
            connectionLineStyle={{ stroke: activeStrokeColor, strokeWidth: 2.6 }}
            onConnect={handleConnect}
            onEdgeClick={handleEdgeClick}
            onEdgeDoubleClick={handleEdgeDoubleClick}
            onPaneClick={() => {
              setPendingPinId(null);
              setSelectedEdgeId(null);
            }}
            fitView
            fitViewOptions={{ padding: 0.1 }}
            minZoom={0.35}
            maxZoom={1.7}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#1e293b" gap={22} />
            <Controls />
          </ReactFlow>
        </BoardInteractionContext.Provider>

        {/* Click-to-Connect 跟隨滑鼠預覽虛線層 */}
        {pendingOriginInCanvas !== null && mouseInCanvas !== null && (
          <svg className="click-wire-preview-svg" aria-hidden="true">
            <line
              x1={pendingOriginInCanvas.x}
              y1={pendingOriginInCanvas.y}
              x2={mouseInCanvas.x}
              y2={mouseInCanvas.y}
              stroke={activeStrokeColor}
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
            <circle
              cx={pendingOriginInCanvas.x}
              cy={pendingOriginInCanvas.y}
              r="5"
              fill={activeStrokeColor}
            />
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
