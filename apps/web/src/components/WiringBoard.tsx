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
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  IconAlertOctagon,
  IconFocusCentered,
  IconHelp,
  IconPlayerTrackNext,
  IconRefresh,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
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
import { ComponentTray } from './wiring/ComponentTray.js';
import { WIRING_NODE_TYPES } from './wiring/HardwareUnitNodes.js';
import {
  WireJunctionOverlay,
  WIRING_EDGE_TYPES,
  type OrthogonalWireEdgeData,
} from './wiring/OrthogonalWireEdge.js';
import {
  BoardInteractionContext,
  type BoardInteractionContextValue,
  type PinJunctionState,
  type SrRemoteLink,
  type WiringCanvasNode,
} from './wiring/WiringContext.js';

export type { PinJunctionState, SrRemoteLink };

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

      {/* 放大版可收合現場元件託盤（已模組化至 wiring/ComponentTray.tsx） */}
      <ComponentTray
        items={Q1_COMPONENT_CATALOG}
        placedComponents={placedComponents}
        placedById={placedById}
        collapsed={trayCollapsed}
        onToggleCollapsed={() => setTrayCollapsed((v) => !v)}
        onPlaceComponent={onPlaceComponent}
      />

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
            nodeTypes={WIRING_NODE_TYPES}
            edgeTypes={WIRING_EDGE_TYPES}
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
