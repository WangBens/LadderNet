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
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { IconAlertOctagon, IconBolt, IconRefresh, IconTrash } from '@tabler/icons-react';
import { useEffect, useMemo } from 'react';

interface TerminalPinSpec {
  id: string;
  label: string;
  side: 'left' | 'right';
  badge?: string;
  active?: boolean;
}

interface HardwareBlockData extends Record<string, unknown> {
  title: string;
  subtitle: string;
  accent: 'power' | 'plc' | 'safety' | 'switch' | 'mc' | 'load';
  pins: TerminalPinSpec[];
  shortCircuitNodes: string[];
}

function HardwareBlockNode({ data }: NodeProps<Node<HardwareBlockData>>) {
  const shortSet = new Set(data.shortCircuitNodes);
  return (
    <div className={`rf-hw-node accent-${data.accent}`}>
      <div className="rf-hw-header">
        <strong>{data.title}</strong>
        <span>{data.subtitle}</span>
      </div>
      <div className="rf-hw-pins">
        {data.pins.map((pin) => {
          const isShort = shortSet.has(pin.id);
          return (
            <div
              key={pin.id}
              className={`rf-pin-row side-${pin.side} ${isShort ? 'pin-short' : ''}`}
            >
              <Handle
                type="source"
                position={pin.side === 'left' ? Position.Left : Position.Right}
                id={pin.id}
                className={`rf-pin-handle ${pin.active ? 'is-active' : ''} ${isShort ? 'is-short' : ''}`}
              />
              <span className="rf-pin-label">{pin.label}</span>
              {pin.badge !== undefined && (
                <span className={`rf-pin-badge ${pin.active ? 'on' : ''}`}>
                  {pin.badge}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const NODE_TYPES = {
  hardwareBlock: HardwareBlockNode,
};

interface WiringBoardProps {
  netlist: Netlist;
  wiringResult: WiringSolveResult;
  plcMemory: PlcMemory | null;
  plantSnapshot: Q1PlantSnapshot;
  onAddWire: (from: string, to: string) => void;
  onRemoveWire: (edgeId: string) => void;
  onLoadGolden: () => void;
  onClearWires: () => void;
}

export function WiringBoard({
  netlist,
  wiringResult,
  plcMemory,
  plantSnapshot,
  onAddWire,
  onRemoveWire,
  onLoadGolden,
  onClearWires,
}: WiringBoardProps) {
  const shortNodeIds = useMemo(() => {
    const diag = wiringResult.diagnostics.find((d) => d.code === 'SHORT_CIRCUIT');
    return diag?.involvedNodeIds ?? [];
  }, [wiringResult.diagnostics]);

  const shortSet = useMemo(() => new Set(shortNodeIds), [shortNodeIds]);

  const pinToBlockMap = useMemo(() => {
    const map = new Map<string, string>();
    const assign = (blockId: string, pins: string[]) => {
      for (const p of pins) map.set(p, blockId);
    };
    assign('blk_power', ['pwr_24v', 'pwr_0v']);
    assign('blk_plc_in', [
      'plc_ss',
      'plc_x0', 'plc_x1', 'plc_x2', 'plc_x3', 'plc_x4', 'plc_x5', 'plc_x6', 'plc_x7',
      'plc_x10', 'plc_x11', 'plc_x12', 'plc_x13',
    ]);
    assign('blk_plc_out', [
      'plc_com0', 'plc_y0', 'plc_y1', 'plc_y2',
      'plc_com1', 'plc_y3', 'plc_y4', 'plc_y5', 'plc_y6', 'plc_y7',
      'plc_y10', 'plc_y11', 'plc_y12', 'plc_y13',
    ]);
    assign('blk_sr', [
      'sr_no0_a', 'sr_no0_b', 'sr_no1_a', 'sr_no1_b',
      'sr_no2_a', 'sr_no2_b', 'sr_nc0_a', 'sr_nc0_b',
    ]);
    assign('blk_switches', [
      'pb2_no_a', 'pb2_no_b', 'pb2_nc_a', 'pb2_nc_b',
      'pb1_no_a', 'pb1_no_b', 'pb1_nc_a', 'pb1_nc_b',
      'cos_no_a', 'cos_no_b',
      'th1_nc_a', 'th1_nc_b', 'th2_nc_a', 'th2_nc_b', 'th3_nc_a', 'th3_nc_b',
    ]);
    assign('blk_mc', [
      'mc1_a', 'mc1_b', 'mc1_no0_a', 'mc1_no0_b',
      'mc2_a', 'mc2_b', 'mc2_no0_a', 'mc2_no0_b',
      'mc3_a', 'mc3_b', 'mc3_no0_a', 'mc3_no0_b',
    ]);
    assign('blk_loads', [
      'pl1_a', 'pl1_b', 'pl2_a', 'pl2_b', 'pl3_a', 'pl3_b',
      'pl4_a', 'pl4_b', 'pl5_a', 'pl5_b', 'bz_a', 'bz_b',
    ]);
    return map;
  }, []);

  // 僅擷取接線盤會顯示之離散布林指紋，避免 RUN 期間馬達轉角/工件 60fps 更新造成 React Flow 節點重建
  const pinStateKey = useMemo(() => {
    const xKeys = ['X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X10', 'X11', 'X12', 'X13'] as const;
    const yKeys = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7', 'Y10', 'Y11', 'Y12', 'Y13'] as const;
    const xBits = xKeys.map((k) => (wiringResult.plcInputs[k] ? '1' : '0')).join('');
    const yBits = yKeys.map((k) => (plcMemory?.Y[k] ? '1' : '0')).join('');
    const l = plantSnapshot.loads;
    const c = plantSnapshot.controls;
    const loadBits = [
      l.MC1, l.MC2, l.MC3, l.PL1, l.PL2, l.PL3, l.PL4, l.PL5, l.BZ,
      plantSnapshot.safetyRelay.safeReady,
      c.pb2Pressed, c.pb1Pressed, c.cosPosition === '2',
      c.th1Tripped, c.th2Tripped, c.th3Tripped,
    ]
      .map((v) => (v ? '1' : '0'))
      .join('');
    return `${xBits}|${yBits}|${loadBits}|${shortNodeIds.join(',')}`;
  }, [wiringResult.plcInputs, plcMemory, plantSnapshot, shortNodeIds]);

  const buildBlockData = (): Record<string, HardwareBlockData> => {
    const xState = wiringResult.plcInputs;
    const yState = plcMemory?.Y ?? {};
    const loads = plantSnapshot.loads;
    const srReady = plantSnapshot.safetyRelay.safeReady;

    return {
      blk_power: {
        title: 'DC 24V 控制電源',
        subtitle: 'POWER SUPPLY',
        accent: 'power',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'pwr_24v', label: 'DC 24V+', side: 'right', badge: '+24V', active: true },
          { id: 'pwr_0v', label: 'DC 0V (GND)', side: 'right', badge: '0V', active: false },
        ],
      },
      blk_sr: {
        title: '安全電驛模組 (SR)',
        subtitle: srReady ? 'K1/K2 SAFE READY' : 'CUTOFF / FAULT',
        accent: 'safety',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'sr_no0_a', label: 'SR_NO_0 (A)', side: 'right', active: srReady },
          { id: 'sr_no0_b', label: 'SR_NO_0 (B)', side: 'right', active: srReady },
          { id: 'sr_no1_a', label: 'SR_NO_1 (A)', side: 'right', active: srReady },
          { id: 'sr_no1_b', label: 'SR_NO_1 (B)', side: 'right', active: srReady },
          { id: 'sr_no2_a', label: 'SR_NO_2 (A)', side: 'right', active: srReady },
          { id: 'sr_no2_b', label: 'SR_NO_2 (B)', side: 'right', active: srReady },
          { id: 'sr_nc0_a', label: 'SR_NC_0 (A)', side: 'right', active: !srReady },
          { id: 'sr_nc0_b', label: 'SR_NC_0 (B)', side: 'right', active: !srReady },
        ],
      },
      blk_switches: {
        title: '外部操作開關與 TH-RY',
        subtitle: 'NO / NC 獨立接點',
        accent: 'switch',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'pb2_no_a', label: 'PB2 NO (A)', side: 'right', active: plantSnapshot.controls.pb2Pressed },
          { id: 'pb2_no_b', label: 'PB2 NO (B)', side: 'right', active: plantSnapshot.controls.pb2Pressed },
          { id: 'pb1_no_a', label: 'PB1 NO (A)', side: 'right', active: plantSnapshot.controls.pb1Pressed },
          { id: 'pb1_no_b', label: 'PB1 NO (B)', side: 'right', active: plantSnapshot.controls.pb1Pressed },
          { id: 'cos_no_a', label: 'COS NO (A)', side: 'right', active: plantSnapshot.controls.cosPosition === '2' },
          { id: 'cos_no_b', label: 'COS NO (B)', side: 'right', active: plantSnapshot.controls.cosPosition === '2' },
          { id: 'th1_nc_a', label: 'TH1 NC (A)', side: 'right', active: !plantSnapshot.controls.th1Tripped },
          { id: 'th1_nc_b', label: 'TH1 NC (B)', side: 'right', active: !plantSnapshot.controls.th1Tripped },
          { id: 'th2_nc_a', label: 'TH2 NC (A)', side: 'right', active: !plantSnapshot.controls.th2Tripped },
          { id: 'th2_nc_b', label: 'TH2 NC (B)', side: 'right', active: !plantSnapshot.controls.th2Tripped },
          { id: 'th3_nc_a', label: 'TH3 NC (A)', side: 'right', active: !plantSnapshot.controls.th3Tripped },
          { id: 'th3_nc_b', label: 'TH3 NC (B)', side: 'right', active: !plantSnapshot.controls.th3Tripped },
        ],
      },
      blk_plc_in: {
        title: '三菱 FX PLC 輸入端子',
        subtitle: '八進位 X0–X13 (無 X8/X9)',
        accent: 'plc',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'plc_ss', label: 'S/S (Sink/Source 共用)', side: 'left', badge: 'S/S' },
          ...(['X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X10', 'X11', 'X12', 'X13'] as const).map(
            (addr) => ({
              id: `plc_${addr.toLowerCase()}`,
              label: addr,
              side: 'left' as const,
              badge: xState[addr] ? 'ON' : 'OFF',
              active: Boolean(xState[addr]),
            }),
          ),
        ],
      },
      blk_plc_out: {
        title: '三菱 FX PLC 輸出端子',
        subtitle: '八進位 Y0–Y13 (無 Y8/Y9)',
        accent: 'plc',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'plc_com0', label: 'COM0 (Y0–Y2)', side: 'right', badge: 'COM' },
          ...(['Y0', 'Y1', 'Y2'] as const).map((addr) => ({
            id: `plc_${addr.toLowerCase()}`,
            label: addr,
            side: 'right' as const,
            badge: yState[addr] ? 'ON' : 'OFF',
            active: Boolean(yState[addr]),
          })),
          { id: 'plc_com1', label: 'COM1 (Y3–Y13)', side: 'right', badge: 'COM' },
          ...(['Y3', 'Y4', 'Y5', 'Y6', 'Y7', 'Y10', 'Y11', 'Y12', 'Y13'] as const).map(
            (addr) => ({
              id: `plc_${addr.toLowerCase()}`,
              label: addr,
              side: 'right' as const,
              badge: yState[addr] ? 'ON' : 'OFF',
              active: Boolean(yState[addr]),
            }),
          ),
        ],
      },
      blk_mc: {
        title: '電磁接觸器 MC1–MC3',
        subtitle: '線圈 + 實體常開輔助接點',
        accent: 'mc',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'mc1_a', label: 'MC1 Coil (A)', side: 'left', active: loads.MC1 },
          { id: 'mc1_b', label: 'MC1 Coil (B)', side: 'left', active: loads.MC1 },
          { id: 'mc1_no0_a', label: 'MC1 NO (A)', side: 'left', active: loads.MC1 },
          { id: 'mc1_no0_b', label: 'MC1 NO (B)', side: 'left', active: loads.MC1 },
          { id: 'mc2_a', label: 'MC2 Coil (A)', side: 'left', active: loads.MC2 },
          { id: 'mc2_b', label: 'MC2 Coil (B)', side: 'left', active: loads.MC2 },
          { id: 'mc2_no0_a', label: 'MC2 NO (A)', side: 'left', active: loads.MC2 },
          { id: 'mc2_no0_b', label: 'MC2 NO (B)', side: 'left', active: loads.MC2 },
          { id: 'mc3_a', label: 'MC3 Coil (A)', side: 'left', active: loads.MC3 },
          { id: 'mc3_b', label: 'MC3 Coil (B)', side: 'left', active: loads.MC3 },
          { id: 'mc3_no0_a', label: 'MC3 NO (A)', side: 'left', active: loads.MC3 },
          { id: 'mc3_no0_b', label: 'MC3 NO (B)', side: 'left', active: loads.MC3 },
        ],
      },
      blk_loads: {
        title: '面板指示燈與蜂鳴器',
        subtitle: 'PL1–PL5 / BZ',
        accent: 'load',
        shortCircuitNodes: shortNodeIds,
        pins: [
          { id: 'pl1_a', label: 'PL1 (A)', side: 'left', active: loads.PL1 },
          { id: 'pl1_b', label: 'PL1 (B)', side: 'left', active: loads.PL1 },
          { id: 'pl2_a', label: 'PL2 (A)', side: 'left', active: loads.PL2 },
          { id: 'pl2_b', label: 'PL2 (B)', side: 'left', active: loads.PL2 },
          { id: 'pl3_a', label: 'PL3 (A)', side: 'left', active: loads.PL3 },
          { id: 'pl3_b', label: 'PL3 (B)', side: 'left', active: loads.PL3 },
          { id: 'pl4_a', label: 'PL4 (A)', side: 'left', active: loads.PL4 },
          { id: 'pl4_b', label: 'PL4 (B)', side: 'left', active: loads.PL4 },
          { id: 'pl5_a', label: 'PL5 (A)', side: 'left', active: loads.PL5 },
          { id: 'pl5_b', label: 'PL5 (B)', side: 'left', active: loads.PL5 },
          { id: 'bz_a', label: 'BZ (A)', side: 'left', active: loads.BZ },
          { id: 'bz_b', label: 'BZ (B)', side: 'left', active: loads.BZ },
        ],
      },
    };
  };

  const initialNodes = useMemo<Array<Node<HardwareBlockData>>>(() => {
    const initialData = buildBlockData();
    const layout: Array<{ id: string; x: number; y: number }> = [
      { id: 'blk_power', x: 20, y: 20 },
      { id: 'blk_sr', x: 20, y: 155 },
      { id: 'blk_switches', x: 255, y: 20 },
      { id: 'blk_plc_in', x: 505, y: 20 },
      { id: 'blk_plc_out', x: 750, y: 20 },
      { id: 'blk_mc', x: 1005, y: 20 },
      { id: 'blk_loads', x: 1265, y: 20 },
    ];
    return layout.map((item) => ({
      id: item.id,
      type: 'hardwareBlock',
      position: { x: item.x, y: item.y },
      data: initialData[item.id]!,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<HardwareBlockData>>(initialNodes);

  // 僅當離散接點布林狀態變更時更新節點 data，保留 React Flow 內部量測尺寸與使用者拖曳位置
  useEffect(() => {
    const nextData = buildBlockData();
    setNodes((prev) =>
      prev.map((node) => {
        const updated = nextData[node.id];
        return updated !== undefined ? { ...node, data: updated } : node;
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinStateKey]);

  const edges = useMemo<Edge[]>(() => {
    const result: Edge[] = [];
    for (const wire of netlist.edges) {
      const srcBlock = pinToBlockMap.get(wire.from);
      const tgtBlock = pinToBlockMap.get(wire.to);
      if (srcBlock === undefined || tgtBlock === undefined) continue;

      const isShortEdge =
        wiringResult.shortCircuit &&
        shortSet.has(wire.from) &&
        shortSet.has(wire.to);

      const isPowerPos = wire.from === 'pwr_24v' || wire.to === 'pwr_24v';
      const isPowerGnd = wire.from === 'pwr_0v' || wire.to === 'pwr_0v';

      result.push({
        id: wire.id,
        source: srcBlock,
        sourceHandle: wire.from,
        target: tgtBlock,
        targetHandle: wire.to,
        animated: isShortEdge,
        style: isShortEdge
          ? { stroke: '#ef4444', strokeWidth: 3.5 }
          : isPowerPos
            ? { stroke: '#f59e0b', strokeWidth: 1.8 }
            : isPowerGnd
              ? { stroke: '#38bdf8', strokeWidth: 1.5, opacity: 0.75 }
              : { stroke: '#34d399', strokeWidth: 1.8 },
      });
    }
    return result;
  }, [netlist.edges, pinToBlockMap, wiringResult.shortCircuit, shortSet]);

  const handleConnect = (conn: Connection): void => {
    if (conn.sourceHandle && conn.targetHandle) {
      onAddWire(conn.sourceHandle, conn.targetHandle);
    }
  };

  const handleEdgeClick = (_evt: React.MouseEvent, edge: Edge): void => {
    onRemoveWire(edge.id);
  };

  return (
    <div className="wiring-board-wrap">
      <div className="sub-toolbar">
        <div className="sub-toolbar-left">
          <button type="button" className="btn-secondary" onClick={onLoadGolden}>
            <IconRefresh size={15} /> 載入第 1 題示範接線
          </button>
          <button type="button" className="btn-secondary" onClick={onClearWires}>
            <IconTrash size={15} /> 清空重接
          </button>
          <button
            type="button"
            className="btn-danger-outline"
            onClick={() => onAddWire('pwr_24v', 'pwr_0v')}
            title="拉一條 24V+ 直通 0V 導線測試即時短路紅線警示"
          >
            <IconBolt size={15} /> 測試短路警示
          </button>
          <span className="hint-text">
            拖曳任意端子圓點拉線；點擊導線可刪除（共 {netlist.edges.length} 條導線）
          </span>
        </div>

        {wiringResult.diagnostics.length > 0 && (
          <div className="wiring-diag-pill">
            <IconAlertOctagon size={15} />
            {wiringResult.diagnostics[0]?.code}: {wiringResult.diagnostics[0]?.message}
          </div>
        )}
      </div>

      <div className="rf-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          connectionMode={ConnectionMode.Loose}
          onConnect={handleConnect}
          onEdgeClick={handleEdgeClick}
          fitView
          minZoom={0.35}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#1e293b" gap={20} />
          <Controls />
        </ReactFlow>
      </div>
    </div>
  );
}
