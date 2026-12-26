import type { Q1PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type { Netlist, WiringSolveResult } from '@laddernet/core-wiring';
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
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  PLC_COM_GROUPS,
  PLC_INPUT_ADDRESSES,
  Q1_COMPONENT_BY_ID,
  Q1_COMPONENT_CATALOG,
  type PlacedComponentState,
  type Q1ComponentId,
} from '../store/wiringCatalog.js';

interface PlcUnitNodeData extends Record<string, unknown> {
  xState: Record<string, boolean>;
  yState: Record<string, boolean>;
  shortNodeIds: string[];
  polarityLabel: string;
}

interface PowerBusNodeData extends Record<string, unknown> {
  shortNodeIds: string[];
}

interface ExternalDeviceNodeData extends Record<string, unknown> {
  compId: Q1ComponentId;
  contactType?: 'NO' | 'NC';
  active: boolean;
  auxActive?: boolean;
  shortNodeIds: string[];
  onToggleContactType: (id: Q1ComponentId) => void;
  onRemoveComponent: (id: Q1ComponentId) => void;
}

type WiringCanvasNode =
  | Node<PlcUnitNodeData, 'plcUnit'>
  | Node<PowerBusNodeData, 'powerBus'>
  | Node<ExternalDeviceNodeData, 'deviceCard'>;

function ScrewVisual({ short }: { short?: boolean }) {
  return <span className={`fx-screw ${short ? 'is-short' : ''}`} aria-hidden="true" />;
}

/**
 * 中央擬真三菱 FX PLC 本體節點：
 * - 左側交流電源區：L / G / N 十字螺絲端子
 * - 上排輸入端子：24V / 0V / S/S / X0–X7 / X10–X17 / X20–X22
 * - 下排輸出端子：依真實 4 點共用端分組 COM1(Y0–Y3) ~ COM4(Y14–Y17)
 */
function PlcUnitNode({ data }: NodeProps<Node<PlcUnitNodeData, 'plcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);

  return (
    <div className="fx-plc-chassis">
      {/* 左側交流受電端 L / G / N */}
      <div className="fx-ac-strip">
        <div className="fx-ac-title">AC INPUT</div>
        <div className="fx-ac-terminals">
          {(['L', 'G', 'N'] as const).map((lbl) => (
            <div key={lbl} className="fx-ac-term">
              <ScrewVisual />
              <span>{lbl}</span>
            </div>
          ))}
        </div>
        <div className="fx-ac-sub">100–240V</div>
      </div>

      {/* 主機本體（上排輸入端子 ＋ 中央銘牌指示燈 ＋ 下排 4 點 COM 輸出端子） */}
      <div className="fx-plc-main">
        {/* 上排輸入端子列 */}
        <div className="fx-rail-row fx-top-rail">
          {[
            { id: 'pwr_24v', label: '24V', cls: 'term-pwr-pos', led: true },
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
                <Handle
                  type="source"
                  position={Position.Top}
                  id={term.id}
                  className={`fx-handle top ${term.led ? 'is-active' : ''} ${isShort ? 'is-short' : ''}`}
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
            <span className="fx-desc">01300 外部接線端子台 · X0–X22 / Y0–Y17（八進位）</span>
          </div>
          <div className="fx-status-strip">
            <span className="fx-status-dot on">POWER</span>
            <span className="fx-polarity-pill">{data.polarityLabel}</span>
          </div>
        </div>

        {/* 下排輸出端子列（真實 4 點共用端 COM1~COM4 分組） */}
        <div className="fx-rail-row fx-bottom-rail">
          {PLC_COM_GROUPS.map((grp) => {
            const comShort = shortSet.has(grp.comId);
            return (
              <div key={grp.comGroup} className="fx-com-group">
                <div className={`fx-term-cell term-com ${comShort ? 'is-short' : ''}`}>
                  <span className="fx-com-tag">{grp.label}</span>
                  <ScrewVisual short={comShort} />
                  <Handle
                    type="source"
                    position={Position.Bottom}
                    id={grp.comId}
                    className={`fx-handle bottom ${comShort ? 'is-short' : ''}`}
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
                      <ScrewVisual short={isShort} />
                      <Handle
                        type="source"
                        position={Position.Bottom}
                        id={id}
                        className={`fx-handle bottom ${isOn ? 'is-active' : ''} ${isShort ? 'is-short' : ''}`}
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
 * 下方輸出電源匯流排（DC 24V+ / DC 0V）：與 PLC 內建 24V/0V 同電位，供下方 COM1–COM4 與負載回線正交走線。
 */
function PowerBusNode({ data }: NodeProps<Node<PowerBusNodeData, 'powerBus'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const posShort = shortSet.has('pwr_24v_bot');
  const gndShort = shortSet.has('pwr_0v_bot');

  return (
    <div className="fx-power-bus">
      <div className={`fx-bus-term pos ${posShort ? 'is-short' : ''}`}>
        <Handle
          type="source"
          position={Position.Top}
          id="pwr_24v_bot"
          className={`fx-handle top is-active ${posShort ? 'is-short' : ''}`}
        />
        <ScrewVisual short={posShort} />
        <span>DC 24V+（輸出 COM 供電匯流排）</span>
      </div>
      <div className="fx-bus-mid">外部控制迴路電源匯流排（與 PLC 上方 24V/0V 同電位）</div>
      <div className={`fx-bus-term gnd ${gndShort ? 'is-short' : ''}`}>
        <Handle
          type="source"
          position={Position.Top}
          id="pwr_0v_bot"
          className={`fx-handle top ${gndShort ? 'is-short' : ''}`}
        />
        <ScrewVisual short={gndShort} />
        <span>DC 0V（負載公共回線 GND）</span>
      </div>
    </div>
  );
}

/**
 * 可拖曳之第 1 題外部器具卡片：
 * - 開關類（PB1/PB2/COS/TH1~3）：內建原地 NO/NC 切換鈕（保留 pin ID 與既有導線）
 * - 安全電驛 SR：雙輸出接點分區（NO0/NC0 狀態回授、NO1 馬達切斷）
 * - 電磁接觸器 MC1~3：明確區分「線圈端子 A1/A2」與「常開輔助接點 NO 13/14」
 * - 指示燈與蜂鳴器（PL1~5/BZ）：顯示燈色與 A/B 端子
 */
function ExternalDeviceNode({ data }: NodeProps<Node<ExternalDeviceNodeData, 'deviceCard'>>) {
  const spec = Q1_COMPONENT_BY_ID[data.compId];
  const shortSet = new Set(data.shortNodeIds);

  if (spec.kind === 'SWITCH') {
    const cType = data.contactType ?? spec.defaultContactType ?? 'NO';
    const pinA = `${spec.id.toLowerCase()}_sw_a`;
    const pinB = `${spec.id.toLowerCase()}_sw_b`;
    return (
      <div className={`dev-card kind-switch ${data.active ? 'is-live' : ''}`}>
        <div className="dev-card-head">
          <div className="dev-card-title">
            <strong>{spec.id}</strong>
            <span>{spec.title.replace(`${spec.id} `, '')}</span>
          </div>
          <button
            type="button"
            className="dev-remove-btn nodrag nopan"
            title="從畫布移除此元件（同時移除相關導線）"
            onClick={() => data.onRemoveComponent(spec.id)}
          >
            <IconX size={11} />
          </button>
        </div>

        <div className="dev-switch-body">
          <span className="dev-sym-preview">{cType === 'NO' ? '─┤ ├─' : '─┤/├─'}</span>
          <button
            type="button"
            className={`dev-contact-toggle nodrag nopan ${cType === 'NC' ? 'is-nc' : 'is-no'}`}
            title="原地切換 NO / NC 接點型態（保留已連導線）"
            onClick={() => data.onToggleContactType(spec.id)}
          >
            {cType === 'NO' ? 'NO (a接點)' : 'NC (b接點)'}
          </button>
        </div>

        <div className="dev-pin-footer">
          <div className={`dev-pin-slot ${shortSet.has(pinA) ? 'is-short' : ''}`}>
            <span>A</span>
            <ScrewVisual short={shortSet.has(pinA)} />
            <Handle
              type="source"
              position={Position.Bottom}
              id={pinA}
              className={`fx-handle bottom ${shortSet.has(pinA) ? 'is-short' : ''}`}
            />
          </div>
          <div className={`dev-pin-slot ${shortSet.has(pinB) ? 'is-short' : ''}`}>
            <span>B</span>
            <ScrewVisual short={shortSet.has(pinB)} />
            <Handle
              type="source"
              position={Position.Bottom}
              id={pinB}
              className={`fx-handle bottom ${shortSet.has(pinB) ? 'is-short' : ''}`}
            />
          </div>
        </div>
      </div>
    );
  }

  if (spec.kind === 'SR') {
    return (
      <div className={`dev-card kind-sr ${data.active ? 'is-live' : ''}`}>
        <div className="dev-card-head">
          <div className="dev-card-title">
            <strong>SR 安全電驛</strong>
            <span>{data.active ? 'SAFE READY' : 'CUTOFF'}</span>
          </div>
          <button
            type="button"
            className="dev-remove-btn nodrag nopan"
            title="從畫布移除安全電驛"
            onClick={() => data.onRemoveComponent('SR')}
          >
            <IconX size={11} />
          </button>
        </div>

        <div className="dev-sr-section">
          <div className="dev-sr-sec-title">狀態回授接點（進 PLC X）</div>
          <div className="dev-sr-pin-grid">
            {[
              { id: 'sr_no0_a', lbl: 'NO0-A' },
              { id: 'sr_no0_b', lbl: 'NO0-B' },
              { id: 'sr_nc0_a', lbl: 'NC0-A' },
              { id: 'sr_nc0_b', lbl: 'NC0-B' },
            ].map((p) => (
              <div key={p.id} className="dev-sr-pin">
                <Handle
                  type="source"
                  position={Position.Right}
                  id={p.id}
                  className={`fx-handle right ${shortSet.has(p.id) ? 'is-short' : ''}`}
                />
                <span>{p.lbl}</span>
                <ScrewVisual short={shortSet.has(p.id)} />
              </div>
            ))}
          </div>
        </div>

        <div className="dev-sr-section is-cutoff">
          <div className="dev-sr-sec-title">馬達切斷接點（串 COM1）</div>
          <div className="dev-sr-pin-grid">
            {[
              { id: 'sr_no1_a', lbl: 'NO1-A' },
              { id: 'sr_no1_b', lbl: 'NO1-B' },
            ].map((p) => (
              <div key={p.id} className="dev-sr-pin">
                <Handle
                  type="source"
                  position={Position.Right}
                  id={p.id}
                  className={`fx-handle right ${shortSet.has(p.id) ? 'is-short' : ''}`}
                />
                <span>{p.lbl}</span>
                <ScrewVisual short={shortSet.has(p.id)} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (spec.kind === 'MC') {
    const p = spec.id.toLowerCase();
    const coilA = `${p}_a`;
    const coilB = `${p}_b`;
    const auxA = `${p}_no0_a`;
    const auxB = `${p}_no0_b`;

    // 邊界防呆 #3：清楚分區標示「線圈端子（A1/A2）」與「常開輔助接點（NO 13/14）」
    return (
      <div className={`dev-card kind-mc ${data.active ? 'is-live' : ''}`}>
        <div className="dev-card-head">
          <div className="dev-card-title">
            <strong>{spec.id}</strong>
            <span>{spec.subtitle}</span>
          </div>
          <button
            type="button"
            className="dev-remove-btn nodrag nopan"
            title={`從畫布移除 ${spec.id}`}
            onClick={() => data.onRemoveComponent(spec.id)}
          >
            <IconX size={11} />
          </button>
        </div>

        <div className="dev-mc-split">
          <div className="dev-mc-zone coil">
            <div className="dev-mc-zone-lbl">線圈 Coil</div>
            <div className="dev-mc-pins-vert">
              <div className="dev-pin-top-slot">
                <Handle
                  type="source"
                  position={Position.Top}
                  id={coilA}
                  className={`fx-handle top ${shortSet.has(coilA) ? 'is-short' : ''}`}
                />
                <ScrewVisual short={shortSet.has(coilA)} />
                <span>A1</span>
              </div>
              <div className="dev-pin-bot-slot">
                <span>A2</span>
                <ScrewVisual short={shortSet.has(coilB)} />
                <Handle
                  type="source"
                  position={Position.Bottom}
                  id={coilB}
                  className={`fx-handle bottom ${shortSet.has(coilB) ? 'is-short' : ''}`}
                />
              </div>
            </div>
          </div>

          <div className="dev-mc-zone aux">
            <div className="dev-mc-zone-lbl">輔點 NO</div>
            <div className="dev-mc-pins-vert">
              <div className="dev-pin-top-slot">
                <Handle
                  type="source"
                  position={Position.Top}
                  id={auxA}
                  className={`fx-handle top ${shortSet.has(auxA) ? 'is-short' : ''}`}
                />
                <ScrewVisual short={shortSet.has(auxA)} />
                <span>13</span>
              </div>
              <div className="dev-pin-bot-slot">
                <span>14</span>
                <ScrewVisual short={shortSet.has(auxB)} />
                <Handle
                  type="source"
                  position={Position.Bottom}
                  id={auxB}
                  className={`fx-handle bottom ${shortSet.has(auxB) ? 'is-short' : ''}`}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // LOAD（PL1–PL5 / BZ）
  const p = spec.id.toLowerCase();
  const pinA = `${p}_a`;
  const pinB = `${p}_b`;
  return (
    <div className={`dev-card kind-load color-${spec.lampColor ?? 'green'} ${data.active ? 'is-live' : ''}`}>
      <div className="dev-pin-top-slot">
        <Handle
          type="source"
          position={Position.Top}
          id={pinA}
          className={`fx-handle top ${shortSet.has(pinA) ? 'is-short' : ''}`}
        />
        <ScrewVisual short={shortSet.has(pinA)} />
        <span>A</span>
      </div>

      <div className="dev-load-body">
        <span className={`dev-lamp-dot color-${spec.lampColor ?? 'green'} ${data.active ? 'on' : ''}`} />
        <strong>{spec.id}</strong>
        <button
          type="button"
          className="dev-remove-btn nodrag nopan"
          title={`從畫布移除 ${spec.id}`}
          onClick={() => data.onRemoveComponent(spec.id)}
        >
          <IconX size={10} />
        </button>
      </div>

      <div className="dev-pin-bot-slot">
        <span>B</span>
        <ScrewVisual short={shortSet.has(pinB)} />
        <Handle
          type="source"
          position={Position.Bottom}
          id={pinB}
          className={`fx-handle bottom ${shortSet.has(pinB) ? 'is-short' : ''}`}
        />
      </div>
    </div>
  );
}

const NODE_TYPES = {
  plcUnit: PlcUnitNode,
  powerBus: PowerBusNode,
  deviceCard: ExternalDeviceNode,
};

interface WiringBoardProps {
  netlist: Netlist;
  placedComponents: PlacedComponentState[];
  wiringResult: WiringSolveResult;
  polarityLabel: string;
  plcMemory: PlcMemory | null;
  plantSnapshot: Q1PlantSnapshot;
  onPlaceComponent: (id: Q1ComponentId, pos?: { x: number; y: number }) => void;
  onMoveComponent: (id: Q1ComponentId, pos: { x: number; y: number }) => void;
  onRemoveComponent: (id: Q1ComponentId) => void;
  onToggleContactType: (id: Q1ComponentId) => void;
  onAddWire: (from: string, to: string) => void;
  onRemoveWire: (edgeId: string) => void;
  onLoadGolden: () => void;
  onClearWires: () => void;
}

function WiringBoardInner({
  netlist,
  placedComponents,
  wiringResult,
  polarityLabel,
  plcMemory,
  plantSnapshot,
  onPlaceComponent,
  onMoveComponent,
  onRemoveComponent,
  onToggleContactType,
  onAddWire,
  onRemoveWire,
  onLoadGolden,
  onClearWires,
}: WiringBoardProps) {
  const reactFlow = useReactFlow();
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);

  const shortNodeIds = useMemo(() => {
    const diag = wiringResult.diagnostics.find((d) => d.code === 'SHORT_CIRCUIT');
    return diag?.involvedNodeIds ?? [];
  }, [wiringResult.diagnostics]);

  const shortSet = useMemo(() => new Set(shortNodeIds), [shortNodeIds]);

  const placedIdSet = useMemo(
    () => new Set(placedComponents.map((c) => c.id)),
    [placedComponents],
  );

  // 反查每支 pin 屬於哪張 React Flow 節點
  const pinToNodeIdMap = useMemo(() => {
    const map = new Map<string, string>();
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
    map.set('pwr_24v_bot', 'pwr_bus_bot');
    map.set('pwr_0v_bot', 'pwr_bus_bot');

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
          return l.MC1;
        case 'MC2':
          return l.MC2;
        case 'MC3':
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

  // 離散指紋鍵：僅於節點增減、接點切換、短路線或離散 I/O 狀態改變時同步 React Flow nodes，杜絕 ResizeObserver 迴圈
  const stateFingerprint = useMemo(() => {
    const xBits = PLC_INPUT_ADDRESSES.map((k) => (wiringResult.plcInputs[k] ? '1' : '0')).join('');
    const yBits = PLC_COM_GROUPS.flatMap((g) => g.outputs)
      .map((k) => (plcMemory?.Y[k] ? '1' : '0'))
      .join('');
    const compKey = placedComponents
      .map((c) => `${c.id}:${c.contactType ?? ''}:${getDeviceActive(c.id) ? '1' : '0'}`)
      .join(',');
    return `${xBits}|${yBits}|${compKey}|${polarityLabel}|${shortNodeIds.join(',')}`;
  }, [
    wiringResult.plcInputs,
    plcMemory,
    placedComponents,
    getDeviceActive,
    polarityLabel,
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

      const plcNode: WiringCanvasNode = {
        id: 'plc_unit',
        type: 'plcUnit',
        position: posMap.get('plc_unit') ?? { x: 60, y: 225 },
        draggable: false,
        data: {
          xState: wiringResult.plcInputs,
          yState: plcMemory?.Y ?? {},
          shortNodeIds,
          polarityLabel,
        },
      };

      const powerBusNode: WiringCanvasNode = {
        id: 'pwr_bus_bot',
        type: 'powerBus',
        position: posMap.get('pwr_bus_bot') ?? { x: 110, y: 690 },
        draggable: false,
        data: {
          shortNodeIds,
        },
      };

      const devNodes: WiringCanvasNode[] = placedComponents.map((comp) => {
        const nodeId = `dev_${comp.id}`;
        return {
          id: nodeId,
          type: 'deviceCard',
          position: posMap.get(nodeId) ?? comp.position,
          data: {
            compId: comp.id,
            ...(comp.contactType !== undefined ? { contactType: comp.contactType } : {}),
            active: getDeviceActive(comp.id),
            shortNodeIds,
            onToggleContactType,
            onRemoveComponent,
          },
        };
      });

      return [plcNode, powerBusNode, ...devNodes];
    },
    [
      wiringResult.plcInputs,
      plcMemory,
      shortNodeIds,
      polarityLabel,
      placedComponents,
      getDeviceActive,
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

      const isPowerPos =
        wire.from === 'pwr_24v' ||
        wire.to === 'pwr_24v' ||
        wire.from === 'pwr_24v_bot' ||
        wire.to === 'pwr_24v_bot';
      const isPowerGnd =
        wire.from === 'pwr_0v' ||
        wire.to === 'pwr_0v' ||
        wire.from === 'pwr_0v_bot' ||
        wire.to === 'pwr_0v_bot';

      result.push({
        id: wire.id,
        type: 'smoothstep',
        source: srcNode,
        sourceHandle: wire.from,
        target: tgtNode,
        targetHandle: wire.to,
        animated: isShortEdge,
        style: isShortEdge
          ? { stroke: '#ef4444', strokeWidth: 3.5 }
          : isPowerPos
            ? { stroke: '#f59e0b', strokeWidth: 2 }
            : isPowerGnd
              ? { stroke: '#38bdf8', strokeWidth: 1.7, opacity: 0.85 }
              : { stroke: '#34d399', strokeWidth: 2 },
      });
    }
    return result;
  }, [netlist.edges, pinToNodeIdMap, wiringResult.shortCircuit, shortSet]);

  const handleConnect = (conn: Connection): void => {
    if (conn.sourceHandle && conn.targetHandle) {
      onAddWire(conn.sourceHandle, conn.targetHandle);
    }
  };

  const handleEdgeClick = (_evt: React.MouseEvent, edge: Edge): void => {
    onRemoveWire(edge.id);
  };

  const handleNodeDragStop = (
    _evt: React.MouseEvent | MouseEvent | TouchEvent,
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
    const flowPos = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    onPlaceComponent(rawId, { x: Math.round(flowPos.x - 60), y: Math.round(flowPos.y - 35) });
  };

  const handleLoadGoldenWithFit = (): void => {
    onLoadGolden();
    window.setTimeout(() => {
      void reactFlow.fitView({ padding: 0.1, duration: 240 });
    }, 60);
  };

  const inputTrayItems = Q1_COMPONENT_CATALOG.filter((i) => i.zone === 'input');
  const outputTrayItems = Q1_COMPONENT_CATALOG.filter((i) => i.zone === 'output');

  return (
    <div className="wiring-board-wrap">
      {/* 頂部操作列 */}
      <div className="sub-toolbar">
        <div className="sub-toolbar-left">
          <button type="button" className="btn-primary" onClick={handleLoadGoldenWithFit}>
            <IconRefresh size={14} /> 載入第 1 題示範接線
          </button>
          <button type="button" className="btn-secondary" onClick={onClearWires}>
            <IconTrash size={14} /> 清空重接
          </button>
          <button
            type="button"
            className="btn-danger-outline"
            onClick={() => onAddWire('pwr_24v', 'pwr_0v')}
            title="拉一條 24V+ 直通 0V 導線測試即時短路紅線警示"
          >
            <IconBolt size={14} /> 測試短路警示
          </button>
          <span className="hint-text">
            已放置 {placedComponents.length}/{Q1_COMPONENT_CATALOG.length} 器具 · {netlist.edges.length} 條導線（拖曳螺絲端子拉線，點擊導線可刪除）
          </span>
        </div>

        {wiringResult.diagnostics.length > 0 && (
          <div className="wiring-diag-pill">
            <IconAlertOctagon size={14} />
            {wiringResult.diagnostics[0]?.code}: {wiringResult.diagnostics[0]?.message}
          </div>
        )}
      </div>

      {/* 第 1 題元件託盤（支援拖曳至畫布或點擊自動放置） */}
      <div className="comp-tray" role="region" aria-label="第 1 題外部元件託盤">
        <div className="comp-tray-group">
          <span className="comp-tray-label">輸入器具（拖曳或點擊放至上方）</span>
          <div className="comp-tray-pills">
            {inputTrayItems.map((item) => {
              const placed = placedIdSet.has(item.id);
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
          <span className="comp-tray-label">輸出負載與接觸器（拖曳或點擊放至下方）</span>
          <div className="comp-tray-pills">
            {outputTrayItems.map((item) => {
              const placed = placedIdSet.has(item.id);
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
                  className={`comp-pill zone-out ${placed ? 'is-placed' : ''}`}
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

      {/* 真實 PLC 外部接線圖畫布 */}
      <div
        className="rf-canvas"
        ref={canvasWrapperRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          onNodeDragStop={handleNodeDragStop}
          connectionMode={ConnectionMode.Loose}
          onConnect={handleConnect}
          onEdgeClick={handleEdgeClick}
          fitView
          fitViewOptions={{ padding: 0.12 }}
          minZoom={0.35}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#1e293b" gap={22} />
          <Controls />
        </ReactFlow>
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
