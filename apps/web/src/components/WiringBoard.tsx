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
  SrContactSymbolSvg,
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
 * - 當 ≥ 2 條導線交會於該端點（如逐點串接分岔點）時，自動渲染同色實心接點小圓點（藍點／黃點／混接閃紅點）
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
 * 盤內常駐主體 1：全盤唯一之控制電源 AC 220V (R1/L · T1/N)（以黃線正交分接供電至 PSU、PLC 與 C0–C5 / 負載回線）
 */
function AcSourceNode({ data }: NodeProps<Node<AcSourceNodeData, 'acSource'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const lShort = shortSet.has('pwr_ac_l');
  const nShort = shortSet.has('pwr_ac_n');

  return (
    <div className="ac-source-box">
      <div className="ac-source-head">AC 220V</div>
      <div className="ac-source-pins is-horizontal">
        <div className={`ac-source-col ${lShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">R1 / L</span>
          <ScrewVisual ac short={lShort} />
          <TerminalHandle
            pinId="pwr_ac_l"
            position={Position.Bottom}
            className="bottom is-ac-pin"
            isShort={lShort}
            title="單一控制電源 AC 220V 相線 R1 / L（交流黃線）"
          />
        </div>
        <div className={`ac-source-col ${nShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">T1 / N</span>
          <ScrewVisual ac short={nShort} />
          <TerminalHandle
            pinId="pwr_ac_n"
            position={Position.Bottom}
            className="bottom is-ac-pin"
            isShort={nShort}
            title="單一控制電源 AC 220V 中性線 T1 / N（交流黃線）"
          />
        </div>
      </div>
      <div className="ac-source-foot">單一控制電源</div>
    </div>
  );
}

/**
 * 盤內常駐主體 2：課本直立藍框 DC 24V POWER 電源供應器（對齊官方設備項次 21：左側由上而下 5 顆十字螺絲 L / N / G / 24V / 0V）
 * 須接入 AC L/N 受電後 DC OK 亮綠燈始產生有效 DC 24V / 0V 輸出，與 PLC 內部 +24V/0V 彼此隔離。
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
 * 盤內常駐主體 3：課本級 Safety Relay TYPE XPS-AF（對齊官方附圖）：
 * - 上方紅色虛線框「辦理單位已配妥」（內繪 CB1 並接 EMO → 20/21 → S11/S12，CB2 串接 EMO → 22/23 → S21/S22）
 * - 右側灰底螺絲端子 A1 / A2（24VDC 受電，對齊右側 DC 24V POWER 之 24V / 0V）
 * - 底部螺絲端子 13 / 14（EMO IN）、23 / 24（MC OUT，開放直接拉線）與已短接 S33 / S39
 */
function SrUnitNode({ data }: NodeProps<Node<SrUnitNodeData, 'srUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const posShort = shortSet.has('sr_dc_pos');
  const gndShort = shortSet.has('sr_dc_gnd');

  return (
    <div
      className={`xps-unit-wrap ${data.srDcPowered && data.safeReady ? 'is-live' : ''} ${data.srPolarityReversed ? 'is-reversed' : ''}`}
    >
      {/* 上方紅色虛線框：辦理單位已配妥（CB1/CB2/EMO 雙通道迴路示意） */}
      <div className="xps-prewired-title">辦理單位已配妥</div>
      <div className="xps-prewired-box">
        <svg viewBox="0 0 184 96" className="xps-prewired-svg" aria-hidden="true">
          {/* CH1: CB1 並接 EMO 左 NC → 20 / 21 */}
          <line x1="25" y1="88" x2="25" y2="24" stroke="#cbd5e1" strokeWidth="1.7" />
          <line x1="25" y1="24" x2="62" y2="24" stroke="#cbd5e1" strokeWidth="1.7" />
          {/* CB1 斷路器弧 */}
          <line x1="40" y1="24" x2="40" y2="40" stroke="#cbd5e1" strokeWidth="1.7" />
          <path d="M 40 40 A 9 9 0 0 1 40 58" fill="none" stroke="#f8fafc" strokeWidth="1.9" />
          <line x1="40" y1="58" x2="40" y2="70" stroke="#cbd5e1" strokeWidth="1.7" />
          <line x1="40" y1="70" x2="62" y2="70" stroke="#cbd5e1" strokeWidth="1.7" />
          <text x="41" y="18" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            CB1
          </text>
          {/* EMO 左 NC 接點 */}
          <line x1="62" y1="24" x2="62" y2="41" stroke="#cbd5e1" strokeWidth="1.7" />
          <circle cx="62" cy="43" r="2.6" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.5" />
          <circle cx="62" cy="59" r="2.6" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.5" />
          <line x1="66" y1="40" x2="66" y2="62" stroke="#f8fafc" strokeWidth="1.9" />
          <line x1="62" y1="61" x2="62" y2="88" stroke="#cbd5e1" strokeWidth="1.7" />

          {/* 雙通道機械連動虛線 */}
          <line x1="67" y1="51" x2="148" y2="51" stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="3 2.5" />

          {/* CH2: 22 上繞經 CB2 串接 EMO 右 NC → 23 */}
          <line x1="108" y1="88" x2="108" y2="10" stroke="#cbd5e1" strokeWidth="1.7" />
          <line x1="108" y1="10" x2="144" y2="10" stroke="#cbd5e1" strokeWidth="1.7" />
          <line x1="144" y1="10" x2="144" y2="21" stroke="#cbd5e1" strokeWidth="1.7" />
          {/* CB2 斷路器弧 */}
          <path d="M 144 21 A 8 8 0 0 1 144 37" fill="none" stroke="#f8fafc" strokeWidth="1.9" />
          <text x="157" y="24" textAnchor="start" fill="#e2e8f0" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            CB2
          </text>
          <line x1="144" y1="37" x2="144" y2="44" stroke="#cbd5e1" strokeWidth="1.7" />
          {/* EMO 右 NC 接點＋紅色蘑菇按鈕柄 */}
          <circle cx="144" cy="46" r="2.6" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.5" />
          <circle cx="144" cy="60" r="2.6" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.5" />
          <line x1="148" y1="43" x2="148" y2="63" stroke="#f8fafc" strokeWidth="1.9" />
          <line x1="148" y1="53" x2="156" y2="53" stroke="#f87171" strokeWidth="1.8" />
          <path d="M 156 48 A 5 5 0 0 1 156 58 Z" fill="#ef4444" />
          <text x="156" y="42" textAnchor="start" fill="#fca5a5" fontSize="9" fontWeight="800" fontFamily="monospace">
            EMO
          </text>
          <line x1="144" y1="62" x2="144" y2="88" stroke="#cbd5e1" strokeWidth="1.7" />

          {/* 20 / 21 / 22 / 23 紅字接點編號 */}
          {[
            { x: 25, num: '20' },
            { x: 62, num: '21' },
            { x: 108, num: '22' },
            { x: 144, num: '23' },
          ].map((pt) => (
            <g key={pt.num}>
              <circle cx={pt.x} cy={88} r="3" fill="#0b1120" stroke="#f87171" strokeWidth="1.5" />
              <text x={pt.x - 10} y={84} fill="#fca5a5" fontSize="8.5" fontWeight="800" fontFamily="monospace">
                {pt.num}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* 下方藍色外框 Safety Relay TYPE XPS-AF 主體 */}
      <div className="xps-body-box">
        {/* 上排 S11 / S12 / S21 / S22 螺絲端子（受控於上方預配迴路） */}
        <div className="xps-top-terms">
          {(['S11', 'S12', 'S21', 'S22'] as const).map((lbl) => (
            <div key={lbl} className="xps-screw-col">
              <ScrewVisual />
              <span>{lbl}</span>
            </div>
          ))}
        </div>

        {/* 中央本體：左側銘牌與 LED，右側灰底 A1 / A2 DC 24V 供電螺絲端子 */}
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

        {/* 下排實機螺絲端子：13 / 14 (EMO IN)、23 / 24 (MC OUT) 皆開放直接拉線 ＋ 已短接 S33–S39 */}
        <div className="xps-bottom-terms">
          {(
            [
              { lbl: '13', pinId: 'xps_13', cls: 'is-dc-pin', tip: 'XPS-AF 本體 13 端子（EMO IN 常開接點，可直接拉線或使用託盤 SR 13-14 遠端符號）' },
              { lbl: '14', pinId: 'xps_14', cls: 'is-dc-pin', tip: 'XPS-AF 本體 14 端子（EMO IN 常開接點）' },
              { lbl: '23', pinId: 'xps_23', cls: 'is-ac-pin', tip: 'XPS-AF 本體 23 端子（MC OUT 常開接點，可直接拉線或使用託盤 SR 23-24 遠端符號）' },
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

        {/* 底部標註 EMO IN / MC OUT 與 S33–S39 短接線 */}
        <div className="xps-bottom-captions">
          <span className="xps-cap emo">EMO IN</span>
          <span className="xps-cap mc">MC OUT</span>
          <span className="xps-cap jumper" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 4：課本級三菱 FX 3G/3U MR PLC -- 第一題：
 * - 左側 AC INPUT：L / G / N（黃線）
 * - 上排 DC INPUT（22 格 × 50px）：灰底內部隔離 +24V / 0V / S/S ＋ X0–X22（藍線）
 * - 下排 RELAY OUTPUT（22 格 × 48px）：灰底共用端 C0(Y0) · C1(Y1) · C2(Y2–Y3) · C3(Y4–Y7) · C4(Y10–Y13) · C5(Y14–Y17)
 */
function PlcUnitNode({ data }: NodeProps<Node<PlcUnitNodeData, 'plcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const internalDisabled = !data.allowPlcInternalDc24v;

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
        <div className="fx-ac-sub">AC 220V</div>
      </div>

      {/* 主機本體 */}
      <div className="fx-plc-main">
        {/* 上排 DC 24V 輸入端子列（灰底 +24V / 0V / S/S ＋ X0–X22） */}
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

        {/* PLC 中央銘牌（課本標誌：FX 3G/3U M R PLC -- 第一題） */}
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

        {/* 下排 AC 繼電器輸出端子列（課本 FX3G/3U MR 真實分組：C0 / C1 / C2 / C3 / C4 / C5） */}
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
 * Phase 2.10：全直式標準工業配線 SVG 電氣符號節點（18 顆現場元件一律上進下出垂直對齊）。
 */
function ElectricalSymbolNode({
  data,
}: NodeProps<Node<SymbolDeviceNodeData, 'elecSymbol'>>) {
  const spec = Q1_COMPONENT_BY_ID[data.compId];
  const shortSet = new Set(data.shortNodeIds);

  // 1. 直式按鈕 PB1 / PB2 與直式積熱電驛 TH1–TH3（上端點 A、下端點 B 垂直置中 50%，右鍵原地切換 a/b 保留導線）
  if (spec.kind === 'PB' || spec.kind === 'TH') {
    const cType = data.contactType ?? 'NO';
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-vswitch kind-${spec.kind.toLowerCase()} ${data.active ? 'is-live' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          data.onToggleContactType(spec.id);
        }}
        title={`${spec.shortLabel}（右鍵可原地切換常開 a / 常閉 b 接點）`}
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

  // 2. 直式 COS 3 腳二段切換開關（上端 COM 50%、下左 1[NC] 25%、下右 2[NO] 75%）
  if (spec.kind === 'COS') {
    return (
      <div className="elec-node kind-vcos" title="COS 直式二段切換開關（上 COM、下左 1、下右 2）">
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

  // 2.5 直式 Safety Relay XPS-AF 遠端乾接點符號（SR 13-14 EMO IN / SR 23-24 MC OUT）
  if (spec.kind === 'SR_CONTACT' && spec.srTerminalPair !== undefined) {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    const isOutputSide = spec.zone === 'output';
    const pinCls = isOutputSide ? 'is-ac-pin' : 'is-dc-pin';
    return (
      <div
        className={`elec-node kind-sr-contact ${data.active ? 'is-live' : ''}`}
        title={`${spec.title}（等同左側 XPS-AF 本體下方 ${spec.srTerminalPair.join('/')} 端子）`}
      >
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
          className={`top is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[0]}`}
        />
        <SrContactSymbolSvg
          topNum={spec.srTerminalPair[0]}
          bottomNum={spec.srTerminalPair[1]}
          compact={isOutputSide}
          active={data.active}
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

  // 3. 直式 MC1-a ~ MC3-a 常開輔助接點符號（上下垂直置中 50%）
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

  // 4. 直式 MC 線圈圓圈 / PL 四角光芒指示燈 / BZ 四角閃電蜂鳴器（上下垂直置中 50%）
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

  // 建立每個 WiringNode.id 對應至畫布 React Flow Node.id 的索引（4 座常駐主體 ＋ 18 顆現場元件）
  const pinToNodeIdMap = useMemo(() => {
    const map = new Map<string, string>();
    // 1. 單一控制電源 AC 220V
    map.set('pwr_ac_l', 'ac_power_source');
    map.set('pwr_ac_n', 'ac_power_source');
    // 2. 外掛直流電源供應器 PSU
    map.set('psu_ac_l', 'psu_unit');
    map.set('psu_ac_n', 'psu_unit');
    map.set('psu_dc_pos', 'psu_unit');
    map.set('psu_dc_gnd', 'psu_unit');
    // 3. 安全電驛模組 XPS-AF（常駐盤內主體：右側 A1/A2 受電 ＋ 底部 13/14、23/24 實機螺絲端子）
    map.set('sr_dc_pos', 'sr_unit');
    map.set('sr_dc_gnd', 'sr_unit');
    map.set('xps_13', 'sr_unit');
    map.set('xps_14', 'sr_unit');
    map.set('xps_23', 'sr_unit');
    map.set('xps_24', 'sr_unit');
    // 4. PLC 本體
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
    // 5. 現場元件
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
    return `${xBits}|${yBits}|${compKey}|${polarityLabel}|${plcAcPowered ? '1' : '0'}|${psuAcPowered ? '1' : '0'}|${srDcPowered ? '1' : '0'}|${srPolarityReversed ? '1' : '0'}|${allowPlcInternalDc24v ? '1' : '0'}|${plantSnapshot.controls.cosPosition}|${plantSnapshot.safetyRelay.safeReady ? '1' : '0'}|${shortNodeIds.join(',')}`;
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
  ]);

  const buildNodes = useCallback(
    (existing?: WiringCanvasNode[]): WiringCanvasNode[] => {
      const posMap = new Map<string, { x: number; y: number }>();
      if (existing) {
        for (const n of existing) {
          posMap.set(n.id, n.position);
        }
      }

      // 4 座大型固定盤內主體直接常駐畫布（精準對齊課本 XPS-AF ↔ DC 24V POWER ↔ FX 3G/3U MR PLC 空間位置）
      const srNode: WiringCanvasNode = {
        id: 'sr_unit',
        type: 'srUnit',
        position: posMap.get('sr_unit') ?? { x: -415, y: 108 },
        draggable: false,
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
        data: { psuAcPowered, shortNodeIds },
      };

      const acSourceNode: WiringCanvasNode = {
        id: 'ac_power_source',
        type: 'acSource',
        position: posMap.get('ac_power_source') ?? { x: -8, y: 42 },
        draggable: false,
        data: { shortNodeIds },
      };

      const plcNode: WiringCanvasNode = {
        id: 'plc_unit',
        type: 'plcUnit',
        position: posMap.get('plc_unit') ?? { x: 130, y: 245 },
        draggable: false,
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

      return [psuNode, acSourceNode, srNode, plcNode, ...devNodes];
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
        type: 'step',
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
    onPlaceComponent(rawId, { x: Math.round(flowPos.x - 36), y: Math.round(flowPos.y - 40) }, cType);
  };

  const handleLoadGoldenWithFit = (): void => {
    setPendingPinId(null);
    setSelectedEdgeId(null);
    onLoadGolden();
    window.setTimeout(() => {
      void reactFlow.fitView({ padding: 0.08, duration: 240 });
    }, 60);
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
            onClick={() => onAddWire('psu_dc_pos', 'psu_dc_gnd', 'DC_BLUE')}
            title="拉一條 PSU DC 24V+ 直通 0V 導線測試即時短路紅線警示"
          >
            <IconBolt size={14} /> 測試短路
          </button>
          <span className="hint-text">
            {placedComponents.length}/{Q1_COMPONENT_CATALOG.length} 現場元件 · {netlist.edges.length} 條導線（AC 220V / DC 24V POWER / XPS-AF / FX3G·3U PLC 已常駐畫布）
          </span>
        </div>

        {wiringResult.diagnostics.length > 0 && (
          <div className="wiring-diag-pill">
            <IconAlertOctagon size={14} />
            {wiringResult.diagnostics[0]?.code}: {wiringResult.diagnostics[0]?.message}
          </div>
        )}
      </div>

      {/* 無劇透全直式現場元件託盤（僅含 18 顆 X/Y 現場元件；AC/PSU/PLC/SR 常駐於畫布） */}
      <div className="comp-tray" role="region" aria-label="第 1 題現場電氣符號託盤">
        <div className="comp-tray-group">
          <span className="comp-tray-label">輸入端直式現場元件（請依符號自選 a 常開 / b 常閉）</span>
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
                        ? `${item.title}（XPS-AF 遠端接點符號，可拖放使用，亦可直接從左側 XPS-AF 本體 13/14 端子拉線）`
                        : `拖曳或點擊放置 ${item.title}`
                  }
                >
                  {placed ? <IconCheck size={11} /> : <IconPlus size={11} />}
                  <strong>{item.shortLabel}</strong>
                  {item.kind === 'SR_CONTACT' && <small className="sr-remote-tag">XPS-AF遠端</small>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="comp-tray-group">
          <span className="comp-tray-label">輸出端直式現場元件（線圈、輔助接點、指示燈與蜂鳴器）</span>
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
                        ? `${item.title}（XPS-AF 遠端接點符號，可拖放使用，亦可直接從左側 XPS-AF 本體 23/24 端子拉線）`
                        : `拖曳或點擊放置 ${item.title}`
                  }
                >
                  {placed ? <IconCheck size={11} /> : <IconPlus size={11} />}
                  <strong>{item.shortLabel}</strong>
                  {item.kind === 'SR_CONTACT' && <small className="sr-remote-tag">XPS-AF遠端</small>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 標準電氣符號直連畫布（4 常駐盤內主體 ＋ 全直式現場符號 ＋ 同色實心接點小圓點） */}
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
            fitViewOptions={{ padding: 0.08 }}
            minZoom={0.35}
            maxZoom={1.7}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#1e293b" gap={22} />
            <Controls />
          </ReactFlow>
        </BoardInteractionContext.Provider>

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
