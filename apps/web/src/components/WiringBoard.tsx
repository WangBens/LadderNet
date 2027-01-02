import type {
  Q1PlantSnapshot,
  Q2PlantSnapshot,
  Q3PlantSnapshot,
  Q4PlantSnapshot,
  Q5PlantSnapshot,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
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
  useStoreApi,
  type Connection,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  IconAlertOctagon,
  IconFocusCentered,
  IconHelp,
  IconInfoCircle,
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
import { getQuestionUi } from '../questions/registry.js';
import type { AddWireResult } from '../store/useWorkspaceStore.js';
import {
  FX3U_32MR_COM_GROUPS,
  FX3U_MR_COMM_COM_GROUPS,
  FX3U_MT_COM_GROUPS,
  FX3U_MT_INPUT_ADDRESSES,
  PLC_COM_GROUPS,
  PLC_INPUT_ADDRESSES,
  type PlacedComponentState,
  type WiringComponentId,
} from '../store/wiringCatalog.js';
import type { Point2D, RoutedWirePath } from '../utils/wireGeometry.js';
import { translateFailCode } from '../utils/graderPresentation.js';
import { ConfirmModal } from './ConfirmModal.js';
import { ComponentTray } from './wiring/ComponentTray.js';
import { WIRING_NODE_TYPES } from './wiring/HardwareUnitNodes.js';
import {
  collectLivePinAnchors,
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
  questionId: string;
  netlist: Netlist;
  placedComponents: PlacedComponentState[];
  activeWireColor: WireColor;
  wiringResult: WiringSolveResult;
  polarityLabel: string;
  plcAcPowered: boolean;
  psuAcPowered: boolean;
  srDcPowered: boolean;
  srPolarityReversed: boolean;
  hmiDcPowered: boolean;
  hmiPolarityReversed: boolean;
  allowPlcInternalDc24v: boolean;
  plcMemory: PlcMemory | null;
  plantSnapshot:
    | Q1PlantSnapshot
    | Q2PlantSnapshot
    | Q3PlantSnapshot
    | Q4PlantSnapshot
    | Q5PlantSnapshot
    | Q6PlantSnapshot;
  q6PlcInputType?: 'PNP' | 'NPN';
  onSetQ6PlcInputType?: (mode: 'PNP' | 'NPN', options?: { loadGolden?: boolean }) => void;
  onToggleUnitContactType?: (componentId: string) => void;
  onSetActiveWireColor: (color: WireColor) => void;
  onPlaceComponent: (
    id: WiringComponentId,
    pos?: { x: number; y: number },
    contactType?: 'NO' | 'NC',
  ) => void;
  onMoveComponent: (id: WiringComponentId, pos: { x: number; y: number }) => void;
  onRemoveComponent: (id: WiringComponentId) => void;
  onToggleContactType: (id: WiringComponentId) => void;
  onAddWire: (
    from: string,
    to: string,
    wireColor?: WireColor,
    pinCoords?: ReadonlyMap<string, Point2D>,
  ) => AddWireResult;
  onReconnectWire: (edgeId: string, newFrom: string, newTo: string) => void;
  onUpdateWireColor: (edgeId: string, wireColor: WireColor) => void;
  onRemoveWire: (edgeId: string) => void;
  onLoadGolden: () => void;
  onSkipWiringToStage2: () => void;
  onClearWires: () => void;
  /** Phase M1：AI 助教 JUMP_WIRING 2.5 秒捲動與發光高亮目標 */
  tutorHighlight?: { nodeId: string; pinId?: string; nonce: number } | null;
}

const MAGNETIC_SNAP_RADIUS_PX = 24;
const VERTICAL_ALIGN_SNAP_PX = 10;

/** 實質已發生之硬體接線錯誤碼（僅此集合允許於頂部顯示紅色錯誤膠囊；MISSING_* 屬待辦不亮紅） */
const SUBSTANTIVE_WIRING_ERROR_CODES = new Set([
  'SHORT_CIRCUIT',
  'AC_SHORT_CIRCUIT',
  'AC_DC_MIXED',
  'DC_SOURCE_CONFLICT',
  'POLARITY_MISMATCH',
  'WIRE_COLOR_MISMATCH',
  'MPG_X5_CONFLICT',
  'RS485_SHORT_CIRCUIT',
  'RS485_POLARITY_REVERSED',
  'LOADCELL_POLARITY_REVERSED',
  'PROX_POWER_REVERSED',
  'PROX_POLARITY_MISMATCH',
  'INVALID_ADDRESS',
]);

type WiringConfirmKind =
  | 'CLEAR'
  | 'LOAD_GOLDEN'
  | 'SKIP_TO_STAGE2'
  | 'SWITCH_Q6_POLARITY';

type AnyWiringPlantSnapshot =
  | Q1PlantSnapshot
  | Q2PlantSnapshot
  | Q3PlantSnapshot
  | Q4PlantSnapshot
  | Q5PlantSnapshot
  | Q6PlantSnapshot;

function isQ1Snapshot(
  snap: AnyWiringPlantSnapshot,
): snap is Q1PlantSnapshot {
  return 'safetyRelay' in snap;
}

function isQ3Snapshot(
  snap: AnyWiringPlantSnapshot,
): snap is Q3PlantSnapshot {
  return 'slide' in snap;
}

function isQ6Snapshot(
  snap: AnyWiringPlantSnapshot,
): snap is Q6PlantSnapshot {
  return 'smcProgress' in snap;
}

function isQ4Snapshot(
  snap: AnyWiringPlantSnapshot,
): snap is Q4PlantSnapshot {
  return 'weightKg' in snap;
}

function isQ5Snapshot(
  snap: AnyWiringPlantSnapshot,
): snap is Q5PlantSnapshot {
  return 'door' in snap;
}

function WiringBoardInner({
  questionId,
  netlist,
  placedComponents,
  activeWireColor,
  wiringResult,
  polarityLabel,
  plcAcPowered,
  psuAcPowered,
  srDcPowered,
  srPolarityReversed,
  hmiDcPowered,
  hmiPolarityReversed,
  allowPlcInternalDc24v,
  plcMemory,
  plantSnapshot,
  q6PlcInputType = 'PNP',
  onSetQ6PlcInputType,
  onToggleUnitContactType,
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
  tutorHighlight = null,
}: WiringBoardProps) {
  const questionUi = useMemo(() => getQuestionUi(questionId), [questionId]);
  const catalogItems = questionUi.wiringCatalog.items;
  const catalogById = questionUi.wiringCatalog.byId;

  const reactFlow = useReactFlow<WiringCanvasNode, Edge>();
  const storeApi = useStoreApi();
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);

  const [pendingPinId, setPendingPinId] = useState<string | null>(null);
  const [mouseInCanvas, setMouseInCanvas] = useState<{ x: number; y: number } | null>(null);
  const [snappedTarget, setSnappedTarget] = useState<{
    pinId: string;
    x: number;
    y: number;
  } | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<WiringComponentId | null>(null);
  const [hoveredSrLink, setHoveredSrLink] = useState<SrRemoteLink | null>(null);
  const [pinsCoveredByBusDot, setPinsCoveredByBusDot] = useState<Set<string>>(() => new Set());
  const [routedPaths, setRoutedPaths] = useState<Map<string, RoutedWirePath>>(() => new Map());
  const [snapGuide, setSnapGuide] = useState<{ x: number; yRange: [number, number] } | null>(null);
  const [wireToast, setWireToast] = useState<string | null>(null);
  const wireToastTimerRef = useRef<number | null>(null);
  const [confirmKind, setConfirmKind] = useState<WiringConfirmKind | null>(null);
  const [pendingQ6Polarity, setPendingQ6Polarity] = useState<'PNP' | 'NPN' | null>(null);
  const [trayCollapsed, setTrayCollapsed] = useState(false);
  // Phase 3.4：工具列精簡「? 操作說明」浮動提示卡（點擊外部或按 Esc 關閉）
  const [helpOpen, setHelpOpen] = useState(false);
  const helpAnchorRef = useRef<HTMLDivElement | null>(null);

  const showWireToast = useCallback((msg: string) => {
    setWireToast(msg);
    if (wireToastTimerRef.current !== null) {
      window.clearTimeout(wireToastTimerRef.current);
    }
    wireToastTimerRef.current = window.setTimeout(() => {
      setWireToast(null);
      wireToastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (wireToastTimerRef.current !== null) {
        window.clearTimeout(wireToastTimerRef.current);
      }
    };
  }, []);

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
    const map = new Map<WiringComponentId, PlacedComponentState>();
    for (const c of placedComponents) map.set(c.id, c);
    return map;
  }, [placedComponents]);

  // 若已選元件被刪除，同步清除選取狀態
  useEffect(() => {
    if (selectedCompId !== null && !placedById.has(selectedCompId)) {
      setSelectedCompId(null);
    }
  }, [placedById, selectedCompId]);

  const plcModel = questionUi.plcModel ?? 'FX3U_MR';
  const hasExternalPsu = questionUi.hasExternalPsu ?? true;
  const hasHmiPowerUnit = questionUi.hasHmiPowerUnit ?? questionUi.hasHmi;
  const hasServoDrive = questionUi.hasServoDrive ?? false;
  const hasLoadCellModule = questionUi.hasLoadCellModule ?? false;
  const hasThumbwheelModule = questionUi.hasThumbwheelModule ?? false;
  const hasSmcStarter = questionUi.hasSmcStarter ?? false;
  const hasInverter = questionUi.hasInverter ?? false;
  const supportsPlcInputTypeSwitch = questionUi.supportsPlcInputTypeSwitch ?? false;
  const questionNoLabel =
    questionId === 'q6'
      ? '第 6 題'
      : questionId === 'q5'
        ? '第 5 題'
        : questionId === 'q4'
          ? '第 4 題'
          : questionId === 'q3'
            ? '第 3 題'
            : questionId === 'q2'
              ? '第 2 題'
              : '第 1 題';

  const pinToNodeIdMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set('pwr_ac_l', 'ac_power_source');
    map.set('pwr_ac_n', 'ac_power_source');
    if (hasExternalPsu) {
      map.set('psu_ac_l', 'psu_unit');
      map.set('psu_ac_n', 'psu_unit');
      map.set('psu_dc_pos', 'psu_unit');
      map.set('psu_dc_gnd', 'psu_unit');
    }
    if (questionUi.hasSafetyRelay) {
      map.set('sr_dc_pos', 'sr_unit');
      map.set('sr_dc_gnd', 'sr_unit');
      map.set('xps_13', 'sr_unit');
      map.set('xps_14', 'sr_unit');
      map.set('xps_23', 'sr_unit');
      map.set('xps_24', 'sr_unit');
    }
    if (hasHmiPowerUnit) {
      map.set('hmi_dc_pos', 'hmi_unit');
      map.set('hmi_dc_gnd', 'hmi_unit');
      map.set('hmi_dc_g', 'hmi_unit');
    }
    if (hasServoDrive) {
      map.set('sv_opc', 'servo_drive');
      map.set('sv_sg', 'servo_drive');
      map.set('sv_pp', 'servo_drive');
      map.set('sv_np', 'servo_drive');
      map.set('sv_son', 'servo_drive');
      map.set('sv_rdy', 'servo_drive');
    }
    if (hasLoadCellModule) {
      map.set('lc_24v', 'loadcell_module');
      map.set('lc_0v', 'loadcell_module');
      map.set('lc_dp', 'loadcell_module');
      map.set('lc_dn', 'loadcell_module');
      map.set('lc_sg', 'loadcell_module');
    }
    if (hasThumbwheelModule) {
      map.set('dsw_b1', 'dsw_module');
      map.set('dsw_b2', 'dsw_module');
      map.set('dsw_b4', 'dsw_module');
      map.set('dsw_b8', 'dsw_module');
      map.set('dsw_d0', 'dsw_module');
      map.set('dsw_d1', 'dsw_module');
      map.set('dsw_d2', 'dsw_module');
      map.set('dsw_d3', 'dsw_module');
    }
    if (hasSmcStarter) {
      map.set('smc_bypass_a', 'smc_unit');
      map.set('smc_bypass_b', 'smc_unit');
      map.set('smc_ol_a', 'smc_unit');
      map.set('smc_ol_b', 'smc_unit');
      map.set('smc_start_a', 'smc_unit');
      map.set('smc_start_b', 'smc_unit');
    }
    if (hasInverter) {
      map.set('inv_ol_a', 'inv_unit');
      map.set('inv_ol_b', 'inv_unit');
      map.set('inv_com', 'inv_unit');
      map.set('inv_fwd', 'inv_unit');
      map.set('inv_sps', 'inv_unit');
    }
    map.set('plc_ac_l', 'plc_unit');
    map.set('plc_ac_n', 'plc_unit');
    map.set('plc_ac_g', 'plc_unit');
    map.set('plc_ss', 'plc_unit');
    if (plcModel === 'FX3U_32MT') {
      for (const addr of FX3U_MT_INPUT_ADDRESSES) {
        map.set(`plc_${addr.toLowerCase()}`, 'plc_unit');
      }
      for (const grp of FX3U_MT_COM_GROUPS) {
        map.set(grp.comId, 'plc_unit');
        for (const yAddr of grp.outputs) {
          map.set(`plc_${yAddr.toLowerCase()}`, 'plc_unit');
        }
      }
    } else if (plcModel === 'FX3U_32MR_COMM') {
      map.set('pwr_24v', 'plc_unit');
      map.set('pwr_0v', 'plc_unit');
      map.set('plc_dp', 'plc_unit');
      map.set('plc_dn', 'plc_unit');
      map.set('plc_sg', 'plc_unit');
      for (const addr of FX3U_MT_INPUT_ADDRESSES) {
        map.set(`plc_${addr.toLowerCase()}`, 'plc_unit');
      }
      for (const grp of FX3U_MR_COMM_COM_GROUPS) {
        map.set(grp.comId, 'plc_unit');
        for (const yAddr of grp.outputs) {
          map.set(`plc_${yAddr.toLowerCase()}`, 'plc_unit');
        }
      }
    } else if (plcModel === 'FX3U_32MR') {
      map.set('pwr_24v', 'plc_unit');
      map.set('pwr_0v', 'plc_unit');
      for (const addr of FX3U_MT_INPUT_ADDRESSES) {
        map.set(`plc_${addr.toLowerCase()}`, 'plc_unit');
      }
      for (const grp of FX3U_32MR_COM_GROUPS) {
        map.set(grp.comId, 'plc_unit');
        for (const yAddr of grp.outputs) {
          map.set(`plc_${yAddr.toLowerCase()}`, 'plc_unit');
        }
      }
    } else {
      map.set('pwr_24v', 'plc_unit');
      map.set('pwr_0v', 'plc_unit');
      for (const addr of PLC_INPUT_ADDRESSES) {
        map.set(`plc_${addr.toLowerCase()}`, 'plc_unit');
      }
      for (const grp of PLC_COM_GROUPS) {
        map.set(grp.comId, 'plc_unit');
        for (const yAddr of grp.outputs) {
          map.set(`plc_${yAddr.toLowerCase()}`, 'plc_unit');
        }
      }
    }
    for (const comp of placedComponents) {
      const spec = catalogById[comp.id];
      if (!spec) continue;
      for (const pin of spec.pinIds) {
        map.set(pin, `dev_${comp.id}`);
      }
    }
    return map;
  }, [
    placedComponents,
    questionUi.hasSafetyRelay,
    hasExternalPsu,
    hasHmiPowerUnit,
    hasServoDrive,
    hasLoadCellModule,
    hasThumbwheelModule,
    hasSmcStarter,
    hasInverter,
    plcModel,
    catalogById,
  ]);

  const getDeviceActive = useCallback(
    (id: WiringComponentId): boolean => {
      if (isQ6Snapshot(plantSnapshot)) {
        const c = plantSnapshot.controls;
        const l = plantSnapshot.loads;
        switch (id) {
          case 'COS':
            return c.cosPosition !== '0';
          case 'PB1':
            return c.pb1Pressed;
          case 'PB2':
            return c.pb2Pressed;
          case 'PB3':
            return c.pb3Pressed;
          case 'PB4':
            return c.pb4Pressed;
          case 'PB5':
            return c.pb5Pressed;
          case 'PB6':
            return c.pb6EmsLatched;
          case 'PXS1':
            return plantSnapshot.pxsActive.PXS1;
          case 'PXS2':
            return plantSnapshot.pxsActive.PXS2;
          case 'PXS3':
            return plantSnapshot.pxsActive.PXS3;
          case 'PXS4':
            return plantSnapshot.pxsActive.PXS4;
          case 'PXS5':
            return plantSnapshot.pxsActive.PXS5;
          case 'PXS6':
            return plantSnapshot.pxsActive.PXS6;
          case 'BZ':
            return l.BZ;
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
          case 'PL6':
            return l.PL6;
          case 'MC1':
            return l.MC1;
          case 'MC2':
            return l.MC2;
          default:
            return false;
        }
      }
      if (isQ5Snapshot(plantSnapshot)) {
        const c = plantSnapshot.controls;
        const l = plantSnapshot.loads;
        const mc1On = l.MC1 || c.forceMc1Closed;
        const mc2On = l.MC2 || c.forceMc2Closed;
        switch (id) {
          case 'COS':
            return c.cosPosition === '2';
          case 'PB1':
            return c.pb1Pressed;
          case 'PB2':
            return c.pb2Pressed;
          case 'PB3':
            return c.pb3Pressed;
          case 'LS1':
            return plantSnapshot.ls1Active;
          case 'LS2':
            return plantSnapshot.ls2Active;
          case 'PH':
            return c.personPresent;
          case 'TH':
            return !c.thTripped;
          case 'CB1':
            return c.cb1On;
          case 'CB2':
            return c.cb2On;
          case 'MC1':
          case 'MC1_FB':
          case 'MC1_NO2':
          case 'MC1_NC2':
          case 'MC1_IL':
            return mc1On;
          case 'MC2':
          case 'MC2_FB':
          case 'MC2_NO2':
          case 'MC2_NC2':
          case 'MC2_IL':
            return mc2On;
          case 'PL1':
            return l.PL1;
          case 'PL2':
            return l.PL2;
          case 'PL3':
            return l.PL3;
          case 'PL4':
            return l.PL4;
          case 'BZ':
            return l.BZ;
          default:
            return false;
        }
      }
      if (isQ1Snapshot(plantSnapshot)) {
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
          default:
            return false;
        }
      }
      if (isQ3Snapshot(plantSnapshot)) {
        const c = plantSnapshot.controls;
        const s = plantSnapshot.slide;
        const l = plantSnapshot.loads;
        switch (id) {
          case 'DOG':
            return s.dogActive;
          case 'LSL':
            return s.lslActive;
          case 'LSR':
            return s.lsrActive;
          case 'MPG':
            return wiringResult.servoChannel?.mpgPowered ?? false;
          case 'EMS':
            return c.emsLatched;
          case 'MC1':
            return l.MC1;
          default:
            return false;
        }
      }
      if (isQ4Snapshot(plantSnapshot)) {
        const c = plantSnapshot.controls;
        const l = plantSnapshot.loads;
        switch (id) {
          case 'LT1':
            return c.lt1Full;
          case 'LT2':
            return c.lt2Full;
          case 'LT3':
            return c.lt3Full;
          case 'COS5':
            return plantSnapshot.gateClosed;
          case 'PB1':
            return c.pb1Pressed;
          case 'PB2':
            return c.pb2Pressed;
          case 'PB3':
            return c.pb3Pressed;
          case 'PB4':
            return c.pb4EmsLatched;
          case 'TH':
            return !c.thTripped;
          case 'BZ':
            return l.BZ;
          case 'PL1':
            return l.PL1;
          case 'PL2':
            return l.PL2;
          case 'PL3':
            return l.PL3;
          case 'MC1':
            return l.MC1;
          case 'MC2':
            return l.MC2;
          default:
            return false;
        }
      }
      const c = plantSnapshot.controls;
      const l = plantSnapshot.loads;
      switch (id) {
        case 'LS1D':
          return plantSnapshot.ls1dLow;
        case 'LS1U':
          return plantSnapshot.ls1uNotFull;
        case 'COS2':
          return c.cos2Position === '2';
        case 'EMS':
          return c.emsLatched;
        case 'TH1':
          return !c.th1Tripped;
        case 'TH2':
          return !c.th2Tripped;
        case 'CB1':
          return c.cb1On;
        case 'CB2':
          return c.cb2On;
        case 'MC1':
        case 'MC1_AUX':
          return l.MC1 || c.forceMc1Closed;
        case 'MC2':
        case 'MC2_AUX':
          return l.MC2 || c.forceMc2Closed;
        case 'BZ':
          return l.BZ;
        default:
          return false;
      }
    },
    [plantSnapshot, wiringResult.servoChannel?.mpgPowered],
  );

  // 鍵盤快捷鍵：1=藍線、2=黃線、Esc 取消、Delete/Backspace 刪除選中導線或選中現場元件（確認視窗開啟時自動隔離）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (document.body.dataset.confirmModalOpen === 'true') return;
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

  const tryAddWire = useCallback(
    (from: string, to: string, wireColor?: WireColor) => {
      const anchors = collectLivePinAnchors(storeApi.getState().nodeLookup, pinToNodeIdMap);
      const pinCoords = new Map<string, Point2D>();
      anchors.forEach((pt, pid) => {
        pinCoords.set(pid, { x: pt.x, y: pt.y });
      });
      const res = onAddWire(from, to, wireColor, pinCoords);
      if (!res.ok && res.reason === 'ALREADY_CONNECTED') {
        showWireToast('這兩個端點已連通於同一電位，無須重複接線');
      }
    },
    [storeApi, pinToNodeIdMap, onAddWire, showWireToast],
  );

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
        tryAddWire(prev, pinId, activeWireColor);
        setSnappedTarget(null);
        return null;
      });
    },
    [tryAddWire, activeWireColor],
  );

  const handleQuickPlaceSrRemote = useCallback(
    (link: SrRemoteLink) => {
      const targetId: WiringComponentId = link === 'EMO_IN' ? 'SR_13_14' : 'SR_23_24';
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
      highlightedPinId: tutorHighlight?.pinId ?? null,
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
      tutorHighlight,
      junctionByPin,
      pinsCoveredByBusDot,
      hoveredSrLink,
      handlePinShortClick,
      handleQuickPlaceSrRemote,
    ],
  );

  const cosPosForCanvas: '1' | '2' = isQ6Snapshot(plantSnapshot)
    ? plantSnapshot.controls.cosPosition === '2'
      ? '2'
      : '1'
    : isQ5Snapshot(plantSnapshot)
      ? plantSnapshot.controls.cosPosition
      : isQ1Snapshot(plantSnapshot)
        ? plantSnapshot.controls.cosPosition
        : isQ3Snapshot(plantSnapshot) || isQ4Snapshot(plantSnapshot)
          ? '1'
          : plantSnapshot.controls.cos2Position;
  const safeReadyForCanvas = isQ1Snapshot(plantSnapshot)
    ? plantSnapshot.safetyRelay.safeReady
    : false;
  const q3Cos1Pos = isQ3Snapshot(plantSnapshot) ? plantSnapshot.controls.cos1Position : '0';
  const q3Cos2Pos = isQ3Snapshot(plantSnapshot) ? plantSnapshot.controls.cos2Position : '0';
  const q4Cos4Pos = isQ4Snapshot(plantSnapshot) ? plantSnapshot.controls.cos4Position : '1';
  const q6CosPos = isQ6Snapshot(plantSnapshot) ? plantSnapshot.controls.cosPosition : '0';
  const q6SmcOlType: 'NO' | 'NC' = useMemo(() => {
    const n = netlist.nodes.find((item) => item.id === 'smc_ol_a');
    return n?.contactType === 'NO' ? 'NO' : 'NC';
  }, [netlist.nodes]);
  const q6InvOlType: 'NO' | 'NC' = useMemo(() => {
    const n = netlist.nodes.find((item) => item.id === 'inv_ol_a');
    return n?.contactType === 'NO' ? 'NO' : 'NC';
  }, [netlist.nodes]);
  const q6ProxNodePolarities = useMemo(() => {
    const map = new Map<string, 'PNP' | 'NPN'>();
    for (const n of netlist.nodes) {
      if (n.type === 'PROX_OUT' && n.componentId !== undefined && n.sensorPolarity !== undefined) {
        map.set(n.componentId, n.sensorPolarity);
      }
    }
    return map;
  }, [netlist.nodes]);
  const q3ServoReady = isQ3Snapshot(plantSnapshot) ? plantSnapshot.slide.servoReady : false;
  const q3ServoMainPower = isQ3Snapshot(plantSnapshot) ? plantSnapshot.slide.servoMainPower : false;
  const servoSig = wiringResult.servoChannel
    ? `${wiringResult.servoChannel.opcPowered ? 1 : 0}${wiringResult.servoChannel.sgGrounded ? 1 : 0}${wiringResult.servoChannel.sonEnergized ? 1 : 0}${wiringResult.servoChannel.pulseAxis ?? 0}${wiringResult.servoChannel.mpgPowered ? 1 : 0}${Object.entries(wiringResult.servoChannel.sensorModes).map(([k, v]) => `${k}:${v}`).join(';')}`
    : '';
  const commSig = wiringResult.commChannel
    ? `${wiringResult.commChannel.modulePowered ? 1 : 0}${wiringResult.commChannel.modulePolarityReversed ? 1 : 0}${wiringResult.commChannel.rs485Connected ? 1 : 0}${wiringResult.commChannel.rs485SgConnected ? 1 : 0}${wiringResult.commChannel.polarityReversed ? 1 : 0}${wiringResult.commChannel.rs485Shorted ? 1 : 0}${wiringResult.commChannel.dswWired ? 1 : 0}${wiringResult.commChannel.dswDataStartX ?? ''}${wiringResult.commChannel.dswStrobeStartY ?? ''}`
    : '';
  const proxSig = wiringResult.proxChannel
    ? `${wiringResult.proxChannel.invComConnected ? 1 : 0}${wiringResult.proxChannel.invFwdWired ? 1 : 0}${wiringResult.proxChannel.invSpsWired ? 1 : 0}|${Object.values(wiringResult.proxChannel.sensors).map((s) => `${s.componentId}:${s.polarity}:${s.powerState}:${s.polarityMatchesSs ? 1 : 0}`).join(';')}`
    : '';

  const stateFingerprint = useMemo(() => {
    const xBits = PLC_INPUT_ADDRESSES.map((k) => (wiringResult.plcInputs[k] ? '1' : '0')).join('');
    const yBits = PLC_COM_GROUPS.flatMap((g) => g.outputs)
      .map((k) => (plcMemory?.Y[k] ? '1' : '0'))
      .join('');
    const compKey = placedComponents
      .map((c) => `${c.id}:${c.contactType ?? ''}:${getDeviceActive(c.id) ? '1' : '0'}`)
      .join(',');
    const q6UnitKey = isQ6Snapshot(plantSnapshot)
      ? `${plantSnapshot.m1State}:${Math.round(plantSnapshot.smcProgress * 100)}:${plantSnapshot.invActualFreqHz}:${plantSnapshot.controls.smcOverload ? 1 : 0}:${plantSnapshot.controls.invOverload ? 1 : 0}:${q6SmcOlType}:${q6InvOlType}:${q6PlcInputType}:${q6CosPos}`
      : '';
    const tutorHlSig = tutorHighlight
      ? `${tutorHighlight.nodeId}:${tutorHighlight.pinId ?? ''}:${tutorHighlight.nonce}`
      : '';
    return `${questionId}|${xBits}|${yBits}|${compKey}|${polarityLabel}|${plcAcPowered ? '1' : '0'}|${psuAcPowered ? '1' : '0'}|${srDcPowered ? '1' : '0'}|${srPolarityReversed ? '1' : '0'}|${hmiDcPowered ? '1' : '0'}|${hmiPolarityReversed ? '1' : '0'}|${allowPlcInternalDc24v ? '1' : '0'}|${cosPosForCanvas}|${q3Cos1Pos}|${q3Cos2Pos}|${q4Cos4Pos}|${q3ServoReady ? '1' : '0'}|${servoSig}|${commSig}|${proxSig}|${q6UnitKey}|${safeReadyForCanvas ? '1' : '0'}|${shortNodeIds.join(',')}|sel:${selectedCompId ?? ''}|thl:${tutorHlSig}`;
  }, [
    questionId,
    wiringResult.plcInputs,
    plcMemory,
    placedComponents,
    getDeviceActive,
    polarityLabel,
    plcAcPowered,
    psuAcPowered,
    srDcPowered,
    srPolarityReversed,
    hmiDcPowered,
    hmiPolarityReversed,
    allowPlcInternalDc24v,
    cosPosForCanvas,
    q3Cos1Pos,
    q3Cos2Pos,
    q4Cos4Pos,
    q6CosPos,
    q6SmcOlType,
    q6InvOlType,
    q6PlcInputType,
    q3ServoReady,
    servoSig,
    commSig,
    proxSig,
    plantSnapshot,
    safeReadyForCanvas,
    shortNodeIds,
    selectedCompId,
    tutorHighlight,
  ]);

  const buildNodes = useCallback(
    (existing?: WiringCanvasNode[]): WiringCanvasNode[] => {
      const posMap = new Map<string, { x: number; y: number }>();
      if (existing) {
        for (const n of existing) {
          posMap.set(n.id, n.position);
        }
      }

      const fixedNodes: WiringCanvasNode[] = [];

      if (questionUi.hasSafetyRelay) {
        fixedNodes.push({
          id: 'sr_unit',
          type: 'srUnit',
          position: posMap.get('sr_unit') ?? { x: -415, y: 108 },
          draggable: false,
          selectable: false,
          data: {
            srDcPowered,
            srPolarityReversed,
            safeReady: safeReadyForCanvas,
            shortNodeIds,
          },
        });
      }

      if (hasExternalPsu) {
        fixedNodes.push({
          id: 'psu_unit',
          type: 'psuUnit',
          position: hasServoDrive || hasLoadCellModule ? { x: -182, y: 186 } : { x: -112, y: 188 },
          draggable: false,
          selectable: false,
          data: { psuAcPowered, shortNodeIds },
        });
      }

      if (hasHmiPowerUnit) {
        fixedNodes.push({
          id: 'hmi_unit',
          type: 'hmiUnit',
          position: hasServoDrive || hasLoadCellModule ? { x: -190, y: 562 } : { x: -122, y: 506 },
          draggable: false,
          selectable: false,
          data: {
            hmiDcPowered,
            hmiPolarityReversed,
            shortNodeIds,
          },
        });
      }

      if (hasServoDrive) {
        fixedNodes.push({
          id: 'servo_drive',
          type: 'servoDrive',
          position: { x: 245, y: 552 },
          draggable: false,
          selectable: false,
          data: {
            servoChannel: wiringResult.servoChannel,
            servoReady: q3ServoReady,
            servoMainPower: q3ServoMainPower,
            shortNodeIds,
          },
        });
      }

      if (hasLoadCellModule) {
        fixedNodes.push({
          id: 'loadcell_module',
          type: 'loadCellModule',
          position: { x: 1368, y: 245 },
          draggable: false,
          selectable: false,
          data: {
            commChannel: wiringResult.commChannel,
            shortNodeIds,
          },
        });
      }

      if (hasThumbwheelModule) {
        fixedNodes.push({
          id: 'dsw_module',
          type: 'thumbwheelModule',
          position: { x: 954, y: 18 },
          draggable: false,
          selectable: false,
          data: {
            commChannel: wiringResult.commChannel,
            shortNodeIds,
          },
        });
      }

      if (hasSmcStarter) {
        const q6Snap = isQ6Snapshot(plantSnapshot) ? plantSnapshot : null;
        fixedNodes.push({
          id: 'smc_unit',
          type: 'smcUnit',
          position: { x: 1260, y: 112 },
          draggable: false,
          selectable: false,
          data: {
            m1State: q6Snap?.m1State ?? 'STOP',
            smcProgress: q6Snap?.smcProgress ?? 0,
            bypassClosed: q6Snap?.smcBypassClosed ?? false,
            startEnergized: q6Snap?.loads.SMC_START ?? false,
            overloadTripped: q6Snap?.controls.smcOverload ?? false,
            olContactType: q6SmcOlType,
            shortNodeIds,
            onToggleOlContactType: onToggleUnitContactType
              ? () => onToggleUnitContactType('SMC_OL')
              : undefined,
          },
        });
      }

      if (hasInverter) {
        const q6Snap = isQ6Snapshot(plantSnapshot) ? plantSnapshot : null;
        fixedNodes.push({
          id: 'inv_unit',
          type: 'invUnit',
          position: { x: 1260, y: 374 },
          draggable: false,
          selectable: false,
          data: {
            actualFreqHz: q6Snap?.invActualFreqHz ?? 0,
            fwdActive: q6Snap?.loads.INV_FWD ?? false,
            spsActive: q6Snap?.loads.INV_SPS ?? false,
            overloadTripped: q6Snap?.controls.invOverload ?? false,
            olContactType: q6InvOlType,
            proxChannel: wiringResult.proxChannel,
            shortNodeIds,
            onToggleOlContactType: onToggleUnitContactType
              ? () => onToggleUnitContactType('INV_OL')
              : undefined,
          },
        });
      }

      fixedNodes.push({
        id: 'ac_power_source',
        type: 'acSource',
        position: hasServoDrive || hasLoadCellModule ? { x: -36, y: 26 } : { x: -8, y: 50 },
        draggable: false,
        selectable: false,
        data: { shortNodeIds },
      });

      fixedNodes.push({
        id: 'plc_unit',
        type: 'plcUnit',
        position: hasServoDrive || hasLoadCellModule ? { x: 130, y: 255 } : { x: 130, y: 245 },
        draggable: false,
        selectable: false,
        data: {
          xState: wiringResult.plcInputs,
          yState: plcMemory?.Y ?? {},
          shortNodeIds,
          polarityLabel,
          plcAcPowered,
          allowPlcInternalDc24v,
          plcBannerLabel: questionUi.plcBannerLabel,
          plcModel,
          dcComGroups: questionUi.dcComGroups,
          commChannel: wiringResult.commChannel,
        },
      });

      const devNodes: WiringCanvasNode[] = placedComponents.map((comp) => {
        const nodeId = `dev_${comp.id}`;
        const spec = catalogById[comp.id];
        const sensorMode =
          spec?.kind === 'PHOTO_SENSOR'
            ? wiringResult.servoChannel?.sensorModes[spec.physicalComponentId]
            : undefined;
        const proxStatus =
          spec?.kind === 'PROX_3WIRE'
            ? wiringResult.proxChannel?.sensors[spec.physicalComponentId]
            : undefined;
        const sensorPolarity =
          spec?.kind === 'PROX_3WIRE'
            ? (q6ProxNodePolarities.get(spec.physicalComponentId) ?? q6PlcInputType)
            : undefined;
        const cos3Position =
          comp.id === 'COS1'
            ? q3Cos1Pos
            : comp.id === 'COS2'
              ? q3Cos2Pos
              : comp.id === 'COS4'
                ? q4Cos4Pos
                : questionId === 'q6' && comp.id === 'COS'
                  ? q6CosPos
                  : undefined;
        return {
          id: nodeId,
          type: 'elecSymbol',
          position: posMap.get(nodeId) ?? comp.position,
          selected: selectedCompId === comp.id,
          data: {
            questionId,
            compId: comp.id,
            ...(comp.contactType !== undefined ? { contactType: comp.contactType } : {}),
            active: getDeviceActive(comp.id),
            cosPosition: cosPosForCanvas,
            ...(cos3Position !== undefined ? { cos3Position } : {}),
            ...(sensorMode !== undefined ? { sensorMode } : {}),
            ...(sensorPolarity !== undefined ? { sensorPolarity } : {}),
            ...(proxStatus !== undefined ? { proxStatus } : {}),
            shortNodeIds,
            onToggleContactType,
            onRemoveComponent,
          },
        };
      });

      const allNodes = [...fixedNodes, ...devNodes];
      const targetRfNodeId =
        tutorHighlight !== null
          ? tutorHighlight.nodeId ||
            (tutorHighlight.pinId ? pinToNodeIdMap.get(tutorHighlight.pinId) : undefined)
          : undefined;
      if (!targetRfNodeId) return allNodes;
      return allNodes.map((n) =>
        n.id === targetRfNodeId
          ? { ...n, className: `${n.className ? `${n.className} ` : ''}is-tutor-highlight` }
          : n,
      );
    },
    [
      questionId,
      questionUi.hasSafetyRelay,
      questionUi.dcComGroups,
      hasExternalPsu,
      hasHmiPowerUnit,
      hasServoDrive,
      hasLoadCellModule,
      hasThumbwheelModule,
      hasSmcStarter,
      hasInverter,
      plcModel,
      questionUi.plcBannerLabel,
      wiringResult.plcInputs,
      wiringResult.servoChannel,
      wiringResult.commChannel,
      wiringResult.proxChannel,
      plcMemory,
      plantSnapshot,
      shortNodeIds,
      polarityLabel,
      plcAcPowered,
      psuAcPowered,
      srDcPowered,
      srPolarityReversed,
      hmiDcPowered,
      hmiPolarityReversed,
      allowPlcInternalDc24v,
      placedComponents,
      selectedCompId,
      getDeviceActive,
      cosPosForCanvas,
      q3Cos1Pos,
      q3Cos2Pos,
      q4Cos4Pos,
      q6CosPos,
      q6SmcOlType,
      q6InvOlType,
      q6PlcInputType,
      q6ProxNodePolarities,
      q3ServoReady,
      q3ServoMainPower,
      safeReadyForCanvas,
      catalogById,
      onToggleContactType,
      onToggleUnitContactType,
      onRemoveComponent,
      tutorHighlight,
      pinToNodeIdMap,
    ],
  );

  const initialNodes = useMemo<WiringCanvasNode[]>(() => buildNodes(), []);
  const [nodes, setNodes, onNodesChange] = useNodesState<WiringCanvasNode>(initialNodes);

  useEffect(() => {
    setNodes((prev) => buildNodes(prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateFingerprint]);

  // Phase M1：AI 助教觸發 JUMP_WIRING 時嚴格依 nonce 僅執行一次平滑置中捲動
  const lastTutorWiringNonceRef = useRef<number | null>(null);
  const tutorWiringNodeId = tutorHighlight?.nodeId ?? null;
  const tutorWiringPinId = tutorHighlight?.pinId ?? null;
  const tutorWiringNonce = tutorHighlight?.nonce ?? null;
  useEffect(() => {
    if (tutorWiringNonce === null) return;
    if (lastTutorWiringNonceRef.current === tutorWiringNonce) return;
    lastTutorWiringNonceRef.current = tutorWiringNonce;
    const targetNodeId =
      tutorWiringNodeId ||
      (tutorWiringPinId ? pinToNodeIdMap.get(tutorWiringPinId) : undefined);
    if (!targetNodeId) return;
    const timer = window.setTimeout(() => {
      void reactFlow.fitView({
        nodes: [{ id: targetNodeId }],
        padding: 0.55,
        maxZoom: 1.15,
        duration: 300,
      });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [tutorWiringNodeId, tutorWiringPinId, tutorWiringNonce, pinToNodeIdMap, reactFlow]);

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
          routedPath: routedPaths.get(wire.id),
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
    routedPaths,
    handleMidpointUpdateColor,
    handleMidpointRemove,
  ]);

  const handleConnect = (conn: Connection): void => {
    if (conn.sourceHandle && conn.targetHandle) {
      tryAddWire(conn.sourceHandle, conn.targetHandle, activeWireColor);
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
      tryAddWire(pendingPinId, snappedTarget.pinId, activeWireColor);
      setPendingPinId(null);
      setSnappedTarget(null);
      return;
    }
    if (node.id.startsWith('dev_')) {
      const compId = node.id.slice(4);
      setSelectedCompId(compId);
      setSelectedEdgeId(null);
    } else {
      setSelectedCompId(null);
    }
  };

  const handleEdgeClick = (_evt: ReactMouseEvent, edge: Edge): void => {
    if (pendingPinId !== null && snappedTarget !== null) {
      tryAddWire(pendingPinId, snappedTarget.pinId, activeWireColor);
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
      tryAddWire(pendingPinId, snappedTarget.pinId, activeWireColor);
      setPendingPinId(null);
      setSnappedTarget(null);
      return;
    }
    setPendingPinId(null);
    setSnappedTarget(null);
    setSelectedEdgeId(null);
    setSelectedCompId(null);
  };

  const computeVerticalSnapForNode = useCallback(
    (
      node: WiringCanvasNode,
    ): { snappedX: number; guideX: number; yRange: [number, number] } | null => {
      if (!node.id.startsWith('dev_')) return null;
      const nodeLookup = storeApi.getState().nodeLookup;
      const draggedInternal = nodeLookup.get(node.id);
      if (!draggedInternal) return null;

      const draggedHandles = [
        ...(draggedInternal.internals.handleBounds?.source ?? []),
        ...(draggedInternal.internals.handleBounds?.target ?? []),
      ];
      const draggedOffsetsX: number[] = [];
      for (const h of draggedHandles) {
        const ox = h.x + h.width / 2;
        if (!draggedOffsetsX.some((v) => Math.abs(v - ox) < 0.5)) {
          draggedOffsetsX.push(ox);
        }
      }
      if (draggedOffsetsX.length === 0) return null;

      // 收集 PLC 端子與其他現場元件之 X 座標作為垂直對齊基準
      const targets: Array<{ x: number; y: number }> = [];
      const plcInternal = nodeLookup.get('plc_unit');
      if (plcInternal) {
        const abs = plcInternal.internals.positionAbsolute;
        for (const h of [
          ...(plcInternal.internals.handleBounds?.source ?? []),
          ...(plcInternal.internals.handleBounds?.target ?? []),
        ]) {
          if (h.position === 'top' || h.position === 'bottom') {
            targets.push({ x: abs.x + h.x + h.width / 2, y: abs.y + h.y });
          }
        }
      }
      nodeLookup.forEach((other, otherId) => {
        if (otherId === node.id || !otherId.startsWith('dev_')) return;
        const abs = other.internals.positionAbsolute;
        for (const h of [
          ...(other.internals.handleBounds?.source ?? []),
          ...(other.internals.handleBounds?.target ?? []),
        ]) {
          targets.push({ x: abs.x + h.x + h.width / 2, y: abs.y + h.y });
        }
      });

      let best: {
        dist: number;
        snappedX: number;
        guideX: number;
        targetY: number;
      } | null = null;
      for (const ox of draggedOffsetsX) {
        const curPinX = node.position.x + ox;
        for (const t of targets) {
          const dist = Math.abs(curPinX - t.x);
          if (dist <= VERTICAL_ALIGN_SNAP_PX && (best === null || dist < best.dist)) {
            best = {
              dist,
              snappedX: Math.round((t.x - ox) * 10) / 10,
              guideX: Math.round(t.x * 10) / 10,
              targetY: t.y,
            };
          }
        }
      }
      if (best === null) return null;
      return {
        snappedX: best.snappedX,
        guideX: best.guideX,
        yRange: [
          Math.min(node.position.y - 24, best.targetY - 20),
          Math.max(node.position.y + 94, best.targetY + 20),
        ],
      };
    },
    [storeApi],
  );

  const handleNodeDrag = (
    _evt: ReactMouseEvent | MouseEvent | TouchEvent,
    node: WiringCanvasNode,
  ): void => {
    const snap = computeVerticalSnapForNode(node);
    if (snap !== null) {
      setSnapGuide({ x: snap.guideX, yRange: snap.yRange });
      if (Math.abs(node.position.x - snap.snappedX) > 0.1) {
        setNodes((prev) =>
          prev.map((n) =>
            n.id === node.id
              ? { ...n, position: { x: snap.snappedX, y: node.position.y } }
              : n,
          ),
        );
      }
    } else {
      setSnapGuide(null);
    }
  };

  const handleNodeDragStop = (
    _evt: ReactMouseEvent | MouseEvent | TouchEvent,
    node: WiringCanvasNode,
  ): void => {
    setSnapGuide(null);
    if (node.id.startsWith('dev_')) {
      const compId = node.id.slice(4);
      const snap = computeVerticalSnapForNode(node);
      const finalPos =
        snap !== null
          ? { x: Math.round(snap.snappedX), y: Math.round(node.position.y) }
          : { x: Math.round(node.position.x), y: Math.round(node.position.y) };
      if (snap !== null) {
        setNodes((prev) =>
          prev.map((n) => (n.id === node.id ? { ...n, position: finalPos } : n)),
        );
      }
      onMoveComponent(compId, finalPos);
    }
  };

  const handleDragOver = (e: React.DragEvent): void => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent): void => {
    e.preventDefault();
    const rawId = e.dataTransfer.getData('application/laddernet-comp');
    if (!rawId || !(rawId in catalogById)) return;
    const rawContact = e.dataTransfer.getData('application/laddernet-contact');
    const cType = rawContact === 'NO' || rawContact === 'NC' ? rawContact : undefined;
    const flowPos = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    onPlaceComponent(rawId, { x: Math.round(flowPos.x - 26), y: Math.round(flowPos.y - 36) }, cType);
    setSelectedCompId(rawId);
  };

  const hasCanvasWork = placedComponents.length > 0 || netlist.edges.length > 0;

  const executeLoadGoldenWithFit = (): void => {
    setPendingPinId(null);
    setSnappedTarget(null);
    setSelectedEdgeId(null);
    setSelectedCompId(null);
    onLoadGolden();
    window.setTimeout(() => {
      void reactFlow.fitView({ padding: 0.08, duration: 240 });
    }, 60);
  };

  const handleLoadGoldenClick = (): void => {
    if (hasCanvasWork) {
      setConfirmKind('LOAD_GOLDEN');
    } else {
      executeLoadGoldenWithFit();
    }
  };

  const handleSkipWiringClick = (): void => {
    if (hasCanvasWork) {
      setConfirmKind('SKIP_TO_STAGE2');
    } else {
      onSkipWiringToStage2();
    }
  };

  const handleClearClick = (): void => {
    if (!hasCanvasWork) return;
    setConfirmKind('CLEAR');
  };

  const handleRequestPolaritySwitch = (target: 'PNP' | 'NPN'): void => {
    if (target === q6PlcInputType || onSetQ6PlcInputType === undefined) return;
    if (!hasCanvasWork) {
      onSetQ6PlcInputType(target, { loadGolden: false });
      return;
    }
    setPendingQ6Polarity(target);
    setConfirmKind('SWITCH_Q6_POLARITY');
  };

  const handleConfirmAction = useCallback(() => {
    const kind = confirmKind;
    setConfirmKind(null);
    if (kind === 'CLEAR') {
      setPendingPinId(null);
      setSnappedTarget(null);
      setSelectedEdgeId(null);
      setSelectedCompId(null);
      onClearWires();
    } else if (kind === 'LOAD_GOLDEN') {
      executeLoadGoldenWithFit();
    } else if (kind === 'SKIP_TO_STAGE2') {
      onSkipWiringToStage2();
    } else if (kind === 'SWITCH_Q6_POLARITY' && pendingQ6Polarity !== null) {
      const target = pendingQ6Polarity;
      setPendingQ6Polarity(null);
      setPendingPinId(null);
      setSnappedTarget(null);
      setSelectedEdgeId(null);
      setSelectedCompId(null);
      onSetQ6PlcInputType?.(target, { loadGolden: true });
      window.setTimeout(() => {
        reactFlow.fitView({ padding: 0.08, duration: 240 });
      }, 60);
    }
  }, [
    confirmKind,
    pendingQ6Polarity,
    onClearWires,
    onSkipWiringToStage2,
    onSetQ6PlcInputType,
    reactFlow,
  ]);

  const handleSecondaryConfirmAction = useCallback(() => {
    if (confirmKind !== 'SWITCH_Q6_POLARITY' || pendingQ6Polarity === null) return;
    const target = pendingQ6Polarity;
    setConfirmKind(null);
    setPendingQ6Polarity(null);
    onSetQ6PlcInputType?.(target, { loadGolden: false });
  }, [confirmKind, pendingQ6Polarity, onSetQ6PlcInputType]);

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

          {supportsPlcInputTypeSwitch && (
            <div
              className="q6-polarity-switcher"
              role="group"
              aria-label="第 6 題 PLC 輸入極性模式切換"
            >
              <span className="q6-pol-lbl">PLC 輸入型式</span>
              <button
                type="button"
                className={`q6-pol-btn is-pnp ${q6PlcInputType === 'PNP' ? 'is-active' : ''}`}
                onClick={() => handleRequestPolaritySwitch('PNP')}
                title="PNP 源型模式（PXS1–6 為 PNP、PLC S/S 接 0V、外部開關共用 +24V）"
              >
                PNP (源型·S/S→0V)
              </button>
              <button
                type="button"
                className={`q6-pol-btn is-npn ${q6PlcInputType === 'NPN' ? 'is-active' : ''}`}
                onClick={() => handleRequestPolaritySwitch('NPN')}
                title="NPN 漏型模式（PXS1–6 為 NPN、PLC S/S 接 +24V、外部開關共用 0V）"
              >
                NPN (漏型·S/S→+24V)
              </button>
            </div>
          )}

          <button type="button" className="btn-primary" onClick={handleLoadGoldenClick}>
            <IconRefresh size={14} /> 載入{questionNoLabel}示範接線
          </button>
          <button
            type="button"
            className="btn-skip-wiring"
            onClick={handleSkipWiringClick}
            title={
              questionUi.hasHmi
                ? '自動套用標準接線並直接進入關卡 2 繪製 7 吋 HMI'
                : '自動套用標準接線並直接進入關卡 2 練習階梯圖程式'
            }
          >
            <IconPlayerTrackNext size={14} /> 套用示範並前進 →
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
            onClick={handleClearClick}
            disabled={!hasCanvasWork}
            title="清空畫布上所有元件與導線（將跳出確認視窗）"
          >
            <IconTrash size={14} /> 清空重接
          </button>
          <span className="hint-text">
            {placedComponents.length}/{catalogItems.length} 元件 · {netlist.edges.length} 線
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

        {(() => {
          if (wiringResult.diagnostics.length === 0) return null;
          const substantive = wiringResult.diagnostics.find((d) =>
            SUBSTANTIVE_WIRING_ERROR_CODES.has(d.code),
          );
          if (substantive !== undefined) {
            return (
              <div className="wiring-diag-pill is-error" role="alert">
                <IconAlertOctagon size={14} />
                {translateFailCode(substantive.code)}：{substantive.message}
              </div>
            );
          }
          // 空白畫布尚未開始接線時不顯示頂部警示條；已有導線時以冷靜中性藍灰提示缺電待辦
          if (netlist.edges.length === 0) return null;
          const pendingDiag = wiringResult.diagnostics[0]!;
          return (
            <div className="wiring-diag-pill is-pending" role="status">
              <IconInfoCircle size={14} />
              待完成：{translateFailCode(pendingDiag.code)}
            </div>
          );
        })()}
      </div>

      {/* 放大版可收合現場元件託盤（已模組化至 wiring/ComponentTray.tsx） */}
      <ComponentTray
        items={catalogItems}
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

        {wireToast !== null && (
          <div className="wiring-toast-banner" role="status" aria-live="polite">
            <IconInfoCircle size={15} />
            <span>{wireToast}</span>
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
            onNodeDrag={handleNodeDrag}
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
              onRoutedPathsChange={setRoutedPaths}
              snapGuideX={snapGuide?.x ?? null}
              snapGuideYRange={snapGuide?.yRange ?? null}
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

      <ConfirmModal
        open={confirmKind !== null}
        title={
          confirmKind === 'CLEAR'
            ? '確認清空外部接線？'
            : confirmKind === 'LOAD_GOLDEN'
              ? '確認載入示範接線並覆蓋目前進度？'
              : confirmKind === 'SWITCH_Q6_POLARITY'
                ? `切換 PLC 輸入型式為 ${pendingQ6Polarity === 'NPN' ? 'NPN（漏型・S/S→+24V）' : 'PNP（源型・S/S→0V）'}？`
                : '確認套用示範接線並前進關卡 2？'
        }
        message={
          confirmKind === 'CLEAR'
            ? `將移除畫布上全部 ${placedComponents.length} 顆現場元件與 ${netlist.edges.length} 條導線，此操作無法復原。`
            : confirmKind === 'LOAD_GOLDEN'
              ? `畫布目前已有 ${placedComponents.length} 顆元件與 ${netlist.edges.length} 條導線，載入${questionNoLabel}示範接線將覆蓋您目前的配線。`
              : confirmKind === 'SWITCH_Q6_POLARITY'
                ? `畫布目前已有 ${placedComponents.length} 顆元件與 ${netlist.edges.length} 條導線。您可選擇「僅切換 PXS1–6 極性並保留現有導線（自行練習改接 S/S 與共線）」，或「直接載入 ${pendingQ6Polarity ?? 'PNP'} 對應黃金示範接線」。`
                : `畫布目前已有 ${placedComponents.length} 顆元件與 ${netlist.edges.length} 條導線，將以標準示範接線覆蓋並直接進入關卡 2（批改結論卡將柔和標註為示範接線）。`
        }
        confirmLabel={
          confirmKind === 'CLEAR'
            ? '確認清空重接'
            : confirmKind === 'LOAD_GOLDEN'
              ? '確認覆蓋載入'
              : confirmKind === 'SWITCH_Q6_POLARITY'
                ? `切換並載入 ${pendingQ6Polarity ?? 'PNP'} 示範接線`
                : '套用示範並前進'
        }
        secondaryLabel={
          confirmKind === 'SWITCH_Q6_POLARITY'
            ? '僅切換極性並保留現有導線'
            : undefined
        }
        onSecondary={
          confirmKind === 'SWITCH_Q6_POLARITY'
            ? handleSecondaryConfirmAction
            : undefined
        }
        danger={confirmKind === 'CLEAR'}
        onConfirm={handleConfirmAction}
        onCancel={() => {
          setConfirmKind(null);
          setPendingQ6Polarity(null);
        }}
      />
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
