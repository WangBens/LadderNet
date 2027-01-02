import {
  getQuestionWiringPowerSpec,
  runTestbench,
  type FailureReportItem,
  type GradeReport,
} from '@laddernet/core-grader';
import type {
  Q1PlantSnapshot,
  Q2PlantSnapshot,
  Q3PlantSnapshot,
  Q4PlantSnapshot,
  Q5PlantSnapshot,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import { extractProgramWatchDevices } from '@laddernet/core-plc';
import type { TutorAction } from '@laddernet/core-slicer';
import { extractIoMapping } from '@laddernet/core-wiring';
import {
  IconAlertOctagon,
  IconAlertTriangle,
  IconArrowLeft,
  IconBook2,
  IconCheck,
  IconChevronRight,
  IconCpu,
  IconDeviceDesktopAnalytics,
  IconDeviceTablet,
  IconEye,
  IconLock,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlugConnected,
  IconRobot,
  IconRotateClockwise,
  IconTopologyStar3,
  IconX,
} from '@tabler/icons-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSimulationLoop } from '../hooks/useSimulationLoop.js';
import { getQuestionUi } from '../questions/registry.js';
import { useHmiStore } from '../store/useHmiStore.js';
import {
  useLadderStore,
  useWiringStore,
  type StageKey,
} from '../store/useWorkspaceStore.js';
import {
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
} from '../store/workspacePersistence.js';
import { resolveTutorConfig } from '../services/tutorConfig.js';
import { buildDeviceCommentMap } from '../utils/deviceComments.js';
import { summarizeGradeForCandidate } from '../utils/graderPresentation.js';
import {
  normalizePlantHighlightTarget,
  resolveWiringFlowNodeId,
} from '../utils/tutorJumpHelpers.js';
import { DeviceWatchBar } from './DeviceWatchBar.js';

// Phase 5.1 + Phase 8 Polish：按關卡與側欄 React.lazy 拆包，降低主工作區首載體積
const ActionGuideView = lazy(() =>
  import('./ActionGuideView.js').then((m) => ({ default: m.ActionGuideView })),
);
const WiringBoard = lazy(() =>
  import('./WiringBoard.js').then((m) => ({ default: m.WiringBoard })),
);
const WiringAuditPanel = lazy(() =>
  import('./WiringAuditPanel.js').then((m) => ({ default: m.WiringAuditPanel })),
);
const HmiDesigner = lazy(() =>
  import('./hmi/HmiDesigner.js').then((m) => ({ default: m.HmiDesigner })),
);
const LadderEditor = lazy(() =>
  import('./LadderEditor.js').then((m) => ({ default: m.LadderEditor })),
);
const Stage2Sidebar = lazy(() =>
  import('./Stage2Sidebar.js').then((m) => ({ default: m.Stage2Sidebar })),
);
const GraderPanel = lazy(() =>
  import('./GraderPanel.js').then((m) => ({ default: m.GraderPanel })),
);
const PlantPanel = lazy(() =>
  import('./PlantPanel.js').then((m) => ({ default: m.PlantPanel })),
);
const Q2PlantPanel = lazy(() =>
  import('./Q2PlantPanel.js').then((m) => ({ default: m.Q2PlantPanel })),
);
const Q3PlantPanel = lazy(() =>
  import('./Q3PlantPanel.js').then((m) => ({ default: m.Q3PlantPanel })),
);
const Q4PlantPanel = lazy(() =>
  import('./Q4PlantPanel.js').then((m) => ({ default: m.Q4PlantPanel })),
);
const Q5PlantPanel = lazy(() =>
  import('./Q5PlantPanel.js').then((m) => ({ default: m.Q5PlantPanel })),
);
const Q6PlantPanel = lazy(() =>
  import('./Q6PlantPanel.js').then((m) => ({ default: m.Q6PlantPanel })),
);
const TutorDrawer = lazy(() =>
  import('./TutorDrawer.js').then((m) => ({ default: m.TutorDrawer })),
);

type SimulateViewMode = 'plant' | 'monitor';

type TutorJumpHighlight =
  | { kind: 'WIRING'; nodeId: string; pinId?: string; nonce: number }
  | { kind: 'LADDER'; rungIndex: number; nonce: number }
  | { kind: 'HMI'; targetId: string; nonce: number }
  | { kind: 'PLANT'; targetId: string; hint: string; nonce: number }
  | { kind: 'GUIDE'; unitId: string; nonce: number };

interface SimulateSyncIssue {
  kind: 'WIRING' | 'HMI' | 'LADDER';
  message: string;
}

type AnyWorkspacePlantSnapshot =
  | Q1PlantSnapshot
  | Q2PlantSnapshot
  | Q3PlantSnapshot
  | Q4PlantSnapshot
  | Q5PlantSnapshot
  | Q6PlantSnapshot;

function isQ2PlantSnapshot(
  snap: AnyWorkspacePlantSnapshot,
): snap is Q2PlantSnapshot {
  return 'pumps' in snap;
}

function isQ3PlantSnapshot(
  snap: AnyWorkspacePlantSnapshot,
): snap is Q3PlantSnapshot {
  return 'slide' in snap;
}

function isQ4PlantSnapshot(
  snap: AnyWorkspacePlantSnapshot,
): snap is Q4PlantSnapshot {
  return 'weightKg' in snap;
}

function isQ5PlantSnapshot(
  snap: AnyWorkspacePlantSnapshot,
): snap is Q5PlantSnapshot {
  return 'door' in snap;
}

function isQ6PlantSnapshot(
  snap: AnyWorkspacePlantSnapshot,
): snap is Q6PlantSnapshot {
  return 'smcProgress' in snap;
}

function StageSuspenseFallback({ label }: { label: string }) {
  return (
    <div className="stage-suspense-shell" role="status" aria-live="polite">
      <div className="stage-suspense-card">
        <span className="stage-suspense-spinner" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}

/**
 * 切換進入指定題目前，同步將該題 localStorage 存檔還原至三套 Store 並清空雙 zundo 歷史，
 * 確保 <WorkspaceView /> 首幀渲染即對齊該題，不發生跨題殘影或空狀態閃爍。
 */
export function hydrateStoresForQuestion(questionId: string): void {
  const saved = loadWorkspaceSnapshot(questionId);
  useWiringStore.getState().hydrateFromSnapshot(questionId, saved);
  useHmiStore.getState().hydrateFromSnapshot(questionId, saved);
  useLadderStore.getState().hydrateFromSnapshot(saved);
  useLadderStore.temporal.getState().clear();
  useHmiStore.temporal.getState().clear();
}

interface WorkspaceViewProps {
  onReturnToLobby: () => void;
}

export function WorkspaceView({ onReturnToLobby }: WorkspaceViewProps) {
  const [gradeReport, setGradeReport] = useState<GradeReport | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [simulateView, setSimulateView] = useState<SimulateViewMode>('plant');
  const [simulateSyncIssue, setSimulateSyncIssue] =
    useState<SimulateSyncIssue | null>(null);
  const [storageWarnVisible, setStorageWarnVisible] = useState(false);
  const storageWarnShownRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Phase M1：自架／本機版才啟用專屬 AI 助教側邊抽屜（GitHub Pages 預設未設定 VITE_TUTOR_API_URL 時恆為 false）
  const tutorConfig = useMemo(() => resolveTutorConfig(), []);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorFocusedFailure, setTutorFocusedFailure] =
    useState<FailureReportItem | null>(null);
  const [tutorHighlight, setTutorHighlight] =
    useState<TutorJumpHighlight | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const highlightNonceRef = useRef<number>(1);

  const activeQuestionId = useWiringStore((s) => s.activeQuestionId);
  const stageKey = useWiringStore((s) => s.stageKey);
  const stage2Unlocked = useWiringStore((s) => s.stage2Unlocked);
  const wiringStagePassed = useWiringStore((s) => s.wiringStagePassed);
  const usedDemoWiring = useWiringStore((s) => s.usedDemoWiring);
  const q6PlcInputType = useWiringStore((s) => s.q6PlcInputType);
  const wiringAuditResult = useWiringStore((s) => s.wiringAuditResult);
  const activeWireColor = useWiringStore((s) => s.activeWireColor);
  const placedComponents = useWiringStore((s) => s.placedComponents);
  const netlist = useWiringStore((s) => s.netlist);
  const lastGradePassed = useWiringStore((s) => s.lastGradePassed);
  const lastGradeSummary = useWiringStore((s) => s.lastGradeSummary);

  const setStageKey = useWiringStore((s) => s.setStage);
  const setActiveWireColor = useWiringStore((s) => s.setActiveWireColor);
  const setQ6PlcInputType = useWiringStore((s) => s.setQ6PlcInputType);
  const toggleUnitContactType = useWiringStore((s) => s.toggleUnitContactType);
  const placeComponent = useWiringStore((s) => s.placeComponent);
  const moveComponent = useWiringStore((s) => s.moveComponent);
  const removeComponent = useWiringStore((s) => s.removeComponent);
  const toggleComponentContactType = useWiringStore(
    (s) => s.toggleComponentContactType,
  );
  const addWire = useWiringStore((s) => s.addWire);
  const reconnectWire = useWiringStore((s) => s.reconnectWire);
  const updateWireColor = useWiringStore((s) => s.updateWireColor);
  const removeWire = useWiringStore((s) => s.removeWire);
  const runWiringAudit = useWiringStore((s) => s.runWiringAudit);
  const loadGoldenWiring = useWiringStore((s) => s.loadGoldenWiring);
  const skipWiringAndEnterStage2 = useWiringStore(
    (s) => s.skipWiringAndEnterStage2,
  );
  const clearWires = useWiringStore((s) => s.clearWires);
  const recordGradeResult = useWiringStore((s) => s.recordGradeResult);

  const hmiConfig = useHmiStore((s) => s.hmiConfig);
  const hmiStagePassed = useHmiStore((s) => s.hmiStagePassed);
  const usedDemoHmi = useHmiStore((s) => s.usedDemoHmi);
  const stageLadderUnlocked = useHmiStore((s) => s.stageLadderUnlocked);
  const runHmiAudit = useHmiStore((s) => s.runHmiAudit);

  const grid = useLadderStore((s) => s.grid);
  const compiledProgram = useLadderStore((s) => s.compiledProgram);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const gridErrors = useLadderStore((s) => s.gridErrors);
  const stage3Unlocked = useLadderStore((s) => s.stage3Unlocked);
  const ladderStagePassed = useLadderStore((s) => s.ladderStagePassed);
  const usedDemoLadder = useLadderStore((s) => s.usedDemoLadder);
  const ladderCursor = useLadderStore((s) => s.cursor);
  const setLadderCursor = useLadderStore((s) => s.setCursor);
  const convertF4 = useLadderStore((s) => s.convertF4);

  const questionUi = useMemo(
    () => getQuestionUi(activeQuestionId),
    [activeQuestionId],
  );
  const activeHmiConfig = questionUi.hasHmi
    ? hmiConfig
    : (questionUi.builtinHmi ?? null);

  const sim = useSimulationLoop(activeQuestionId, netlist, compiledProgram, {
    hmiConfig: activeHmiConfig,
  });

  const ioMapping = useMemo(() => extractIoMapping(netlist), [netlist]);
  const powerSpec = useMemo(
    () => getQuestionWiringPowerSpec(activeQuestionId),
    [activeQuestionId],
  );
  const simulateWatchDevices = useMemo(
    () => extractProgramWatchDevices(compiledProgram),
    [compiledProgram],
  );
  const deviceComments = useMemo(
    () =>
      buildDeviceCommentMap(
        ioMapping,
        activeHmiConfig,
        sim.wiringResult.servoChannel,
        sim.wiringResult.commChannel,
        activeQuestionId,
      ),
    [
      ioMapping,
      activeHmiConfig,
      sim.wiringResult.servoChannel,
      sim.wiringResult.commChannel,
      activeQuestionId,
    ],
  );

  const cancelPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const flushCurrentWorkspace = useCallback(() => {
    cancelPendingSave();
    const wiring = useWiringStore.getState();
    const ladder = useLadderStore.getState();
    const hmi = useHmiStore.getState();
    const qUi = getQuestionUi(wiring.activeQuestionId);

    const snapshot: PersistedWorkspaceV1 = {
      version: 1,
      questionId: wiring.activeQuestionId,
      savedAt: Date.now(),
      stage: wiring.stage,
      stageKey: wiring.stageKey,
      stage2Unlocked: wiring.stage2Unlocked,
      wiringStagePassed: wiring.wiringStagePassed,
      usedDemoWiring: wiring.usedDemoWiring,
      ...(wiring.activeQuestionId === 'q6'
        ? { q6PlcInputType: wiring.q6PlcInputType }
        : {}),
      placedComponents: wiring.placedComponents,
      netlist: wiring.netlist,
      grid: ladder.grid,
      compiledProgram: ladder.compiledProgram,
      stage3Unlocked: ladder.stage3Unlocked,
      ladderStagePassed: ladder.ladderStagePassed,
      usedDemoLadder: ladder.usedDemoLadder,
      lastGradePassed: wiring.lastGradePassed,
      ...(wiring.lastGradeSummary !== null
        ? { lastGradeSummary: wiring.lastGradeSummary }
        : {}),
      ...(qUi.hasHmi
        ? {
            hmiConfig: hmi.hmiConfig,
            hmiStagePassed: hmi.hmiStagePassed,
            stageLadderUnlocked: hmi.stageLadderUnlocked,
            usedDemoHmi: hmi.usedDemoHmi,
          }
        : {}),
    };
    const ok = saveWorkspaceSnapshot(snapshot);
    if (!ok && !storageWarnShownRef.current) {
      storageWarnShownRef.current = true;
      setStorageWarnVisible(true);
    }
  }, [cancelPendingSave]);

  const handleBackClick = useCallback(() => {
    if (sim.isRunning) {
      sim.stopRun();
    }
    flushCurrentWorkspace();
    onReturnToLobby();
  }, [sim, flushCurrentWorkspace, onReturnToLobby]);

  // 按題號分題 debounce（350ms）自動存檔至 localStorage（含 Q2 hmiConfig）
  useEffect(() => {
    cancelPendingSave();
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushCurrentWorkspace();
    }, 350);
    return cancelPendingSave;
  }, [
    activeQuestionId,
    stageKey,
    stage2Unlocked,
    wiringStagePassed,
    usedDemoWiring,
    q6PlcInputType,
    placedComponents,
    netlist,
    hmiConfig,
    hmiStagePassed,
    usedDemoHmi,
    stageLadderUnlocked,
    grid,
    compiledProgram,
    stage3Unlocked,
    ladderStagePassed,
    usedDemoLadder,
    lastGradePassed,
    lastGradeSummary,
    cancelPendingSave,
    flushCurrentWorkspace,
  ]);

  // 視窗關閉／重新整理前立即刷盤避免最後 350ms 編輯遺失
  useEffect(() => {
    const onBeforeUnload = () => {
      flushCurrentWorkspace();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushCurrentWorkspace]);

  const ladderStageNumber = questionUi.hasHmi ? 3 : 2;
  const simulateStageNumber = questionUi.hasHmi ? 4 : 3;

  const syncAndVerifyForSimulate = useCallback((): boolean => {
    const audit = runWiringAudit();
    if (!audit.passed) {
      setSimulateSyncIssue({
        kind: 'WIRING',
        message: `外部接線修改後尚未通過審核（${audit.passedCount}/${audit.totalCount} 項通過），請跳回關卡 1 修正後再啟動模擬或批改。`,
      });
      return false;
    }

    if (questionUi.hasHmi) {
      const hmiRes = runHmiAudit();
      if (!hmiRes.passed) {
        setSimulateSyncIssue({
          kind: 'HMI',
          message: `7 吋 HMI 畫面設計尚未通過合規審核（${hmiRes.passedCount}/${hmiRes.totalCount} 項通過），請跳回關卡 2 修正後再啟動模擬或批改。`,
        });
        return false;
      }
    }

    const ladderState = useLadderStore.getState();
    if (
      ladderState.dirtyRungIndices.length > 0 ||
      ladderState.gridErrors.length > 0 ||
      ladderState.compiledProgram.rungs.length === 0
    ) {
      const f4 = convertF4();
      if (!f4.ok) {
        setSimulateSyncIssue({
          kind: 'LADDER',
          message: `階梯圖自動 F4 轉換失敗（尚有拓樸或語法錯誤），請跳回關卡 ${ladderStageNumber} 修正錯誤格。`,
        });
        return false;
      }
      if (f4.isEmpty) {
        setSimulateSyncIssue({
          kind: 'LADDER',
          message: `階梯圖目前為空程式，請跳回關卡 ${ladderStageNumber} 撰寫至少 1 條階梯並按 F4 轉換。`,
        });
        return false;
      }
    }

    setSimulateSyncIssue(null);
    return true;
  }, [
    runWiringAudit,
    runHmiAudit,
    convertF4,
    questionUi.hasHmi,
    ladderStageNumber,
  ]);

  const hmiUnlocked = stage2Unlocked || wiringStagePassed;
  const ladderUnlocked = questionUi.hasHmi
    ? hmiUnlocked && (stageLadderUnlocked || hmiStagePassed)
    : hmiUnlocked;
  const ladderReady =
    ladderStagePassed &&
    dirtyRungIndices.length === 0 &&
    gridErrors.length === 0;
  const simulateAccessible =
    stage3Unlocked ||
    (wiringStagePassed &&
      (!questionUi.hasHmi || hmiStagePassed) &&
      ladderReady);

  const navigateToStageKey = useCallback(
    (target: StageKey) => {
      if (sim.isRunning && target !== 'simulate') {
        sim.stopRun();
      }
      if (target === 'guide' || target === 'wiring') {
        setSimulateSyncIssue(null);
        setStageKey(target);
        return;
      }
      if (target === 'hmi') {
        if (!questionUi.hasHmi || !hmiUnlocked) return;
        setSimulateSyncIssue(null);
        setStageKey('hmi');
        return;
      }
      if (target === 'ladder') {
        if (!ladderUnlocked) return;
        setSimulateSyncIssue(null);
        setStageKey('ladder');
        return;
      }
      if (!simulateAccessible) return;
      syncAndVerifyForSimulate();
      setStageKey('simulate');
    },
    [
      sim,
      questionUi.hasHmi,
      hmiUnlocked,
      ladderUnlocked,
      simulateAccessible,
      setStageKey,
      syncAndVerifyForSimulate,
    ],
  );

  useEffect(() => {
    if (stageKey !== 'simulate' || !sim.isRunning) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.body.dataset.confirmModalOpen === 'true') return;
      if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      sim.togglePause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stageKey, sim]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const triggerTimedHighlight = useCallback((next: TutorJumpHighlight) => {
    setTutorHighlight(next);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null;
      setTutorHighlight((cur) => (cur !== null && cur.nonce === next.nonce ? null : cur));
    }, 2500);
  }, []);

  const handleOpenTutorForFailure = useCallback(
    (failure: FailureReportItem) => {
      if (!tutorConfig.enabled) return;
      setTutorFocusedFailure(failure);
      setTutorOpen(true);
    },
    [tutorConfig.enabled],
  );

  const handleExecuteTutorAction = useCallback(
    (action: TutorAction): string | null => {
      const nonce = highlightNonceRef.current++;
      if (action.type === 'JUMP_WIRING') {
        navigateToStageKey('wiring');
        const placedIdSet = new Set(placedComponents.map((c) => c.id));
        const rfNodeId = resolveWiringFlowNodeId(action.nodeId, placedIdSet);
        triggerTimedHighlight({
          kind: 'WIRING',
          nodeId: rfNodeId,
          ...(action.pinId !== undefined ? { pinId: action.pinId } : {}),
          nonce,
        });
        return null;
      }

      if (action.type === 'JUMP_LADDER') {
        if (!ladderUnlocked) {
          return '階梯圖關卡尚未解鎖，請先通過前置接線／HMI 審核。';
        }
        navigateToStageKey('ladder');
        setLadderCursor({ rungIdx: action.rungIndex, row: 0, col: 0 });
        triggerTimedHighlight({
          kind: 'LADDER',
          rungIndex: action.rungIndex,
          nonce,
        });
        return null;
      }

      if (action.type === 'JUMP_HMI') {
        if (!questionUi.hasHmi) return null;
        if (!hmiUnlocked) {
          return '關卡 2 HMI 設計器尚未解鎖，請先通過關卡 1 外部接線審核。';
        }
        navigateToStageKey('hmi');
        triggerTimedHighlight({
          kind: 'HMI',
          targetId: action.targetId,
          nonce,
        });
        return null;
      }

      if (action.type === 'HIGHLIGHT_PLANT') {
        const normalizedTarget = normalizePlantHighlightTarget(
          activeQuestionId,
          action.componentId,
        );
        if (!simulateAccessible) {
          navigateToStageKey('guide');
          return '模擬盤尚未解鎖，已先切換至「關卡 0 動作導覽」對照實體機台器具。';
        }
        navigateToStageKey('simulate');
        setSimulateView('plant');
        triggerTimedHighlight({
          kind: 'PLANT',
          targetId: normalizedTarget,
          hint: action.hint ?? action.label,
          nonce,
        });
        return null;
      }

      if (action.type === 'OPEN_GUIDE_CARD') {
        navigateToStageKey('guide');
        triggerTimedHighlight({
          kind: 'GUIDE',
          unitId: action.unitId,
          nonce,
        });
        return null;
      }

      return null;
    },
    [
      navigateToStageKey,
      placedComponents,
      triggerTimedHighlight,
      ladderUnlocked,
      setLadderCursor,
      questionUi.hasHmi,
      hmiUnlocked,
      activeQuestionId,
      simulateAccessible,
    ],
  );

  const handleStartRun = useCallback(() => {
    const ok = syncAndVerifyForSimulate();
    if (!ok) return;
    window.setTimeout(() => sim.startRun(), 0);
  }, [syncAndVerifyForSimulate, sim]);

  const handleRunGrade = useCallback(() => {
    const ok = syncAndVerifyForSimulate();
    if (!ok) return;
    setIsGrading(true);
    window.setTimeout(() => {
      const latestNetlist = useWiringStore.getState().netlist;
      const latestProgram = useLadderStore.getState().compiledProgram;
      const gradingHmi = questionUi.hasHmi
        ? useHmiStore.getState().hmiConfig
        : questionUi.builtinHmi;
      const report = runTestbench(
        latestNetlist,
        latestProgram,
        questionUi.testbenchSuite,
        {
          nowMs: () => performance.now(),
          ...(gradingHmi !== undefined ? { hmiConfig: gradingHmi } : {}),
        },
      );
      setGradeReport(report);
      const summary = summarizeGradeForCandidate(report, activeQuestionId);
      recordGradeResult(report.passed, {
        primaryPassed: report.primaryPassed,
        primaryTotal: report.primaryTotal,
        secondaryFailed: report.secondaryFailed,
        secondaryMaxAllowed: report.secondaryMaxAllowed,
        functionalPassed: summary.fullyPassedFunctionalCount,
        functionalTotal: summary.functionalCaseCount,
      });
      flushCurrentWorkspace();
      setIsGrading(false);
    }, 16);
  }, [
    syncAndVerifyForSimulate,
    questionUi,
    recordGradeResult,
    flushCurrentWorkspace,
  ]);

  const canRunOrGrade =
    simulateSyncIssue === null && !sim.wiringResult.shortCircuit;

  const guideCardHighlight = useMemo(
    () =>
      tutorHighlight?.kind === 'GUIDE'
        ? { unitId: tutorHighlight.unitId, nonce: tutorHighlight.nonce }
        : null,
    [tutorHighlight],
  );
  const wiringTutorHighlight = useMemo(
    () =>
      tutorHighlight?.kind === 'WIRING'
        ? {
            nodeId: tutorHighlight.nodeId,
            ...(tutorHighlight.pinId !== undefined
              ? { pinId: tutorHighlight.pinId }
              : {}),
            nonce: tutorHighlight.nonce,
          }
        : null,
    [tutorHighlight],
  );
  const hmiTutorHighlight = useMemo(
    () =>
      tutorHighlight?.kind === 'HMI'
        ? { targetId: tutorHighlight.targetId, nonce: tutorHighlight.nonce }
        : null,
    [tutorHighlight],
  );
  const ladderTutorHighlight = useMemo(
    () =>
      tutorHighlight?.kind === 'LADDER'
        ? { rungIndex: tutorHighlight.rungIndex, nonce: tutorHighlight.nonce }
        : null,
    [tutorHighlight],
  );

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <button
            type="button"
            className="btn-back-lobby"
            onClick={handleBackClick}
            title="自動保存目前進度並返回 01300 題庫大廳"
          >
            <IconArrowLeft size={14} />
            <span>題庫大廳</span>
          </button>
          <div className="brand-logo">
            <IconCpu size={18} />
          </div>
          <div>
            <h1>LadderNet</h1>
            <span className="brand-sub">{questionUi.title}</span>
          </div>
        </div>

        <nav className="stage-stepper" aria-label="模式與關卡進度">
          <button
            type="button"
            className={`stage-step is-guide-mode ${stageKey === 'guide' ? 'is-active' : ''}`}
            title="無須解鎖隨時點入：獨立黃金示範沙盒，自由操作或互動教學熟悉本題動作與官方評分表"
            onClick={() => navigateToStageKey('guide')}
          >
            <span className="step-num">0</span>
            <IconBook2 size={14} />
            <span>動作導覽</span>
          </button>

          <span className="stepper-divider" aria-hidden="true" />

          <button
            type="button"
            className={`stage-step ${stageKey === 'wiring' ? 'is-active' : ''} ${wiringStagePassed ? 'is-passed' : ''}`}
            onClick={() => navigateToStageKey('wiring')}
          >
            <span className="step-num">
              {wiringStagePassed ? <IconCheck size={12} /> : '1'}
            </span>
            <IconPlugConnected size={14} />
            <span>外部接線</span>
          </button>

          {questionUi.hasHmi && (
            <>
              <IconChevronRight size={14} className="stepper-arrow" />
              <button
                type="button"
                className={`stage-step ${stageKey === 'hmi' ? 'is-active' : ''} ${hmiStagePassed ? 'is-passed' : ''} ${!hmiUnlocked ? 'is-locked' : ''}`}
                disabled={!hmiUnlocked}
                title={
                  hmiUnlocked
                    ? '前往關卡 2：7 吋 HMI 視覺設計器'
                    : '通過關卡 1 外部接線審核後解鎖'
                }
                onClick={() => navigateToStageKey('hmi')}
              >
                <span className="step-num">
                  {hmiStagePassed ? (
                    <IconCheck size={12} />
                  ) : hmiUnlocked ? (
                    '2'
                  ) : (
                    <IconLock size={11} />
                  )}
                </span>
                <IconDeviceTablet size={14} />
                <span>繪製 HMI</span>
              </button>
            </>
          )}

          <IconChevronRight size={14} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stageKey === 'ladder' ? 'is-active' : ''} ${ladderReady ? 'is-passed' : ''} ${!ladderUnlocked ? 'is-locked' : ''}`}
            disabled={!ladderUnlocked}
            title={
              ladderUnlocked
                ? `前往關卡 ${ladderStageNumber}：全畫面撰寫階梯圖`
                : questionUi.hasHmi
                  ? '通過關卡 2 HMI 設計審核後解鎖'
                  : '通過關卡 1 外部接線審核後解鎖'
            }
            onClick={() => navigateToStageKey('ladder')}
          >
            <span className="step-num">
              {ladderReady ? (
                <IconCheck size={12} />
              ) : ladderUnlocked ? (
                String(ladderStageNumber)
              ) : (
                <IconLock size={11} />
              )}
            </span>
            <IconTopologyStar3 size={14} />
            <span>階梯圖</span>
          </button>

          <IconChevronRight size={14} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stageKey === 'simulate' ? 'is-active' : ''} ${gradeReport?.passed ? 'is-passed' : ''} ${!simulateAccessible ? 'is-locked' : ''}`}
            disabled={!simulateAccessible}
            title={
              simulateAccessible
                ? `前往關卡 ${simulateStageNumber}：機台模擬與黑箱自動批改`
                : `於關卡 ${ladderStageNumber} 按 F4 轉換通過（非空程式）後解鎖`
            }
            onClick={() => navigateToStageKey('simulate')}
          >
            <span className="step-num">
              {gradeReport?.passed ? (
                <IconCheck size={12} />
              ) : simulateAccessible ? (
                String(simulateStageNumber)
              ) : (
                <IconLock size={11} />
              )}
            </span>
            <IconDeviceDesktopAnalytics size={14} />
            <span>模擬與批改</span>
          </button>
        </nav>

        <div className="top-actions">
          {stageKey === 'guide' ? (
            <button
              type="button"
              className="btn-guide-to-exam"
              onClick={() => navigateToStageKey('wiring')}
              title="回到關卡 1 進行實作（您的接線、HMI 與階梯圖進度完全保留）"
            >
              前往關卡 1 開始實作 <IconChevronRight size={14} />
            </button>
          ) : stageKey === 'simulate' ? (
            <>
              <div className={`sim-clock ${sim.isPaused ? 'is-paused' : ''}`}>
                <span>
                  {!sim.isRunning
                    ? 'STOP 待機'
                    : sim.isPaused
                      ? '⏸ 已暫停定格'
                      : 'RUN 監控中'}
                </span>
                <span>
                  t = {((sim.plcMemory?.elapsedMs ?? 0) / 1000).toFixed(1)}s · Scan #
                  {sim.plcMemory?.scanCount ?? 0}
                </span>
              </div>

              {!sim.isRunning ? (
                <button
                  type="button"
                  className="btn-run"
                  onClick={handleStartRun}
                  disabled={!canRunOrGrade}
                >
                  <IconPlayerPlay size={15} /> 啟動 (RUN)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={sim.isPaused ? 'btn-resume-sim' : 'btn-pause-sim'}
                    onClick={sim.togglePause}
                    title="凍結時間與機台狀態定格觀察（快捷鍵 Space）"
                  >
                    {sim.isPaused ? (
                      <IconPlayerPlay size={14} />
                    ) : (
                      <IconPlayerPause size={14} />
                    )}
                    {sim.isPaused ? '繼續' : '暫停'}
                  </button>
                  <button
                    type="button"
                    className="btn-stop-sim"
                    onClick={sim.stopRun}
                  >
                    <IconPlayerStop size={15} /> 停止 (STOP)
                  </button>
                </>
              )}

              <button
                type="button"
                className="btn-secondary"
                onClick={() => sim.resetMachine()}
                title="機台復歸"
              >
                <IconRotateClockwise size={14} /> 復歸
              </button>
            </>
          ) : stageKey === 'ladder' ? (
            <div className="stage1-status-pill">
              {ladderReady ? (
                <span className="pill-ok">
                  ✓ F4 轉換通過 · 關卡 {simulateStageNumber} 已解鎖
                </span>
              ) : (
                <span className="pill-pending">
                  編輯後按 F4 轉換（自動緊縮排版）
                </span>
              )}
            </div>
          ) : stageKey === 'hmi' ? (
            <div className="stage1-status-pill">
              {hmiStagePassed ? (
                <span className="pill-ok">✓ HMI 5/5 審核通過 · 關卡 3 已解鎖</span>
              ) : (
                <span className="pill-pending">
                  完成 7&quot; HMI 配置後按右側「審核 HMI 設計」
                </span>
              )}
            </div>
          ) : (
            <div className="stage1-status-pill">
              {wiringStagePassed ? (
                <span className="pill-ok">✓ 外部接線已通過審核</span>
              ) : (
                <span className="pill-pending">
                  完成接線後按右側「審核外部接線」
                </span>
              )}
            </div>
          )}

          {tutorConfig.enabled && (
            <button
              type="button"
              className={`btn-tutor-toggle ${tutorOpen ? 'is-open' : ''}`}
              onClick={() => setTutorOpen((prev) => !prev)}
              aria-expanded={tutorOpen}
              title="開啟／收合全關卡多輪 AI 助教側邊抽屜"
              data-testid="btn-tutor-toggle"
            >
              <IconRobot size={15} />
              <span>AI 助教</span>
            </button>
          )}
        </div>
      </header>

      {storageWarnVisible && (
        <div className="storage-warn-banner" role="status" aria-live="polite">
          <IconAlertTriangle size={15} />
          <span>
            本機瀏覽器無法寫入自動存檔（無痕模式或空間已滿），目前練習進度僅保留於本分頁。
          </span>
          <button
            type="button"
            className="storage-warn-close"
            onClick={() => setStorageWarnVisible(false)}
            aria-label="關閉存檔提示"
          >
            <IconX size={14} />
          </button>
        </div>
      )}

      {stageKey !== 'guide' && sim.wiringResult.shortCircuit && (
        <div className="short-circuit-banner" role="alert">
          <IconAlertOctagon size={17} />
          <strong>
            {sim.wiringResult.diagnostics[0]?.code === 'AC_DC_MIXED'
              ? '交直流混接鎖定警報：'
              : sim.wiringResult.diagnostics[0]?.code === 'DC_SOURCE_CONFLICT'
                ? '雙直流電源衝突警報：'
                : '電源短路鎖定警報：'}
          </strong>
          <span>
            {sim.wiringResult.diagnostics[0]?.message}（請於關卡 1 點選閃爍紅色異常導線刪除）
          </span>
        </div>
      )}

      {/* === 獨立模式 0：題目動作導覽與工廠實務教學 === */}
      {stageKey === 'guide' && (
        <Suspense fallback={<StageSuspenseFallback label="載入互動式動作導覽…" />}>
          <ActionGuideView
            questionId={activeQuestionId}
            onGoToStage1={() => navigateToStageKey('wiring')}
            requestedGuideCard={guideCardHighlight}
          />
        </Suspense>
      )}

      {/* === 關卡 1：外部接線 === */}
      {stageKey === 'wiring' && (
        <main className="workbench-layout stage-1-layout">
          <section className="stage1-canvas-pane">
            <Suspense fallback={<StageSuspenseFallback label="載入外部接線畫布…" />}>
              <WiringBoard
                questionId={activeQuestionId}
                netlist={netlist}
                placedComponents={placedComponents}
                activeWireColor={activeWireColor}
                wiringResult={sim.wiringResult}
                polarityLabel={ioMapping.polarityLabel}
                plcAcPowered={ioMapping.plcAcPowered}
                psuAcPowered={ioMapping.psuAcPowered}
                srDcPowered={ioMapping.srDcPowered}
                srPolarityReversed={ioMapping.srPolarityReversed}
                hmiDcPowered={ioMapping.hmiDcPowered}
                hmiPolarityReversed={ioMapping.hmiPolarityReversed}
                allowPlcInternalDc24v={powerSpec.allowPlcInternalDc24v}
                plcMemory={sim.plcMemory}
                plantSnapshot={sim.plantSnapshot}
                q6PlcInputType={q6PlcInputType}
                onSetQ6PlcInputType={setQ6PlcInputType}
                onToggleUnitContactType={toggleUnitContactType}
                onSetActiveWireColor={setActiveWireColor}
                onPlaceComponent={placeComponent}
                onMoveComponent={moveComponent}
                onRemoveComponent={removeComponent}
                onToggleContactType={toggleComponentContactType}
                onAddWire={addWire}
                onReconnectWire={reconnectWire}
                onUpdateWireColor={updateWireColor}
                onRemoveWire={removeWire}
                onLoadGolden={loadGoldenWiring}
                onSkipWiringToStage2={skipWiringAndEnterStage2}
                onClearWires={clearWires}
                tutorHighlight={wiringTutorHighlight}
              />
            </Suspense>
          </section>

          <Suspense fallback={<StageSuspenseFallback label="載入外部接線審核側欄…" />}>
            <WiringAuditPanel
              questionId={activeQuestionId}
              auditResult={wiringAuditResult}
              netlist={netlist}
              hasExistingWork={
                placedComponents.length > 0 || netlist.edges.length > 0
              }
              liveIoMapping={ioMapping}
              servoChannel={sim.wiringResult.servoChannel}
              commChannel={sim.wiringResult.commChannel}
              proxChannel={sim.wiringResult.proxChannel}
              q6PlcInputType={q6PlcInputType}
              wiringStagePassed={wiringStagePassed}
              allowPlcInternalDc24v={powerSpec.allowPlcInternalDc24v}
              onRunAudit={runWiringAudit}
              onEnterStage2={() =>
                navigateToStageKey(questionUi.hasHmi ? 'hmi' : 'ladder')
              }
              onSkipWiringToStage2={skipWiringAndEnterStage2}
            />
          </Suspense>
        </main>
      )}

      {/* === 關卡 2（第 2 題專屬）：7 吋 HMI 視覺設計器 === */}
      {stageKey === 'hmi' && questionUi.hasHmi && (
        <Suspense fallback={<StageSuspenseFallback label="載入 7 吋 HMI 視覺設計器…" />}>
          <HmiDesigner
            questionId={activeQuestionId}
            onEnterLadderStage={() => navigateToStageKey('ladder')}
            tutorHighlightTarget={hmiTutorHighlight}
          />
        </Suspense>
      )}

      {/* === 關卡 2 (Q1) / 關卡 3 (Q2)：撰寫階梯圖 ＋ 即時 I/O（與 HMI）雙對照表 === */}
      {stageKey === 'ladder' && (
        <main className="workbench-layout stage-2-coding-layout">
          <section className="stage2-full-ladder">
            <div className="lower-pane-header">
              <strong>GX Works2 階梯圖編輯器</strong>
              <span className="shortcut-hint">
                直打指令（x1 / y1 / cmp k1 c0 m10 / stl s20 / ret）· F4 轉換壓縮 · 註解開關 · ⌃F 搜尋
              </span>
            </div>
            <Suspense fallback={<StageSuspenseFallback label="載入 GX Works2 階梯圖編輯器…" />}>
              <LadderEditor
                questionId={activeQuestionId}
                plcMemory={sim.plcMemory}
                isRunning={false}
                dslText={sim.dslText}
                compileError={sim.compileError}
                deviceComments={deviceComments}
                tutorHighlightedRung={ladderTutorHighlight}
              />
            </Suspense>
          </section>

          <Suspense fallback={<StageSuspenseFallback label="載入 I/O 對照側欄…" />}>
            <Stage2Sidebar
              questionId={activeQuestionId}
              netlist={netlist}
              ioMapping={ioMapping}
              plcInputs={sim.wiringResult.plcInputs}
              plcMemory={sim.plcMemory}
              hmiConfig={activeHmiConfig}
              servoChannel={sim.wiringResult.servoChannel}
              commChannel={sim.wiringResult.commChannel}
              proxChannel={sim.wiringResult.proxChannel}
              q6PlcInputType={q6PlcInputType}
              stageNumber={ladderStageNumber}
              nextStageNumber={simulateStageNumber}
              compiledRungCount={compiledProgram.rungs.length}
              dirtyCount={dirtyRungIndices.length}
              errorCount={gridErrors.length}
              ladderStagePassed={ladderStagePassed}
              onConvertF4={() => {
                convertF4();
              }}
              onEnterStage3={() => navigateToStageKey('simulate')}
            />
          </Suspense>
        </main>
      )}

      {/* === 關卡 3 (Q1) / 關卡 4 (Q2)：全幅機台模擬動畫 ＋ 階梯圖電力流監控 ＋ 黑箱批改 === */}
      {stageKey === 'simulate' && (
        <main className="workbench-layout stage-3-layout">
          <section className="stage3-main-pane">
            {simulateSyncIssue !== null && (
              <div className="stage3-sync-banner" role="alert">
                <IconAlertTriangle size={17} />
                <span className="sync-msg">{simulateSyncIssue.message}</span>
                <button
                  type="button"
                  className="btn-sync-jump"
                  onClick={() =>
                    navigateToStageKey(
                      simulateSyncIssue.kind === 'WIRING'
                        ? 'wiring'
                        : simulateSyncIssue.kind === 'HMI'
                          ? 'hmi'
                          : 'ladder',
                    )
                  }
                >
                  {simulateSyncIssue.kind === 'WIRING'
                    ? '跳回關卡 1 修正接線'
                    : simulateSyncIssue.kind === 'HMI'
                      ? '跳回關卡 2 修正 HMI'
                      : `跳回關卡 ${ladderStageNumber} 修正階梯圖`}
                </button>
              </div>
            )}

            <div className="stage3-view-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={simulateView === 'plant'}
                className={`pane-tab ${simulateView === 'plant' ? 'is-active' : ''}`}
                onClick={() => setSimulateView('plant')}
              >
                <IconDeviceDesktopAnalytics size={15} />{' '}
                {activeQuestionId === 'q6'
                  ? '污水池雙泵、SMC/INV 與操作盤'
                  : activeQuestionId === 'q5'
                  ? '自動門動態機構與操作盤'
                  : activeQuestionId === 'q4'
                    ? '粉料秤重機構與圖 4-7 內建 HMI'
                    : activeQuestionId === 'q3'
                      ? '滾珠螺桿滑台與雙頁 7 吋 HMI'
                      : questionUi.hasHmi
                        ? '水塔雙泵與 7 吋 HMI 操作盤'
                        : '機台操作盤與輸送帶'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={simulateView === 'monitor'}
                className={`pane-tab ${simulateView === 'monitor' ? 'is-active' : ''}`}
                onClick={() => setSimulateView('monitor')}
              >
                <IconEye size={15} /> 階梯圖（{compiledProgram.rungs.length} 階
                {sim.isRunning ? ' · RUN' : ' · 可編'}）
              </button>
            </div>

            <div className="stage3-view-body">
              {simulateView === 'plant' ? (
                <div className="stage3-plant-stack">
                  <div className="stage3-plant-scroll">
                    <Suspense fallback={<StageSuspenseFallback label="載入擬真機台操作盤…" />}>
                      {isQ6PlantSnapshot(sim.plantSnapshot) ? (
                        <Q6PlantPanel
                          snapshot={sim.plantSnapshot}
                          isRunning={sim.isRunning}
                          isPaused={sim.isPaused}
                          highlightedTarget={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.targetId : null
                          }
                          highlightHint={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.hint : null
                          }
                          buzzerSoundEnabled={sim.buzzerSoundEnabled}
                          onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                          onAction={sim.dispatchAction}
                        />
                      ) : isQ5PlantSnapshot(sim.plantSnapshot) ? (
                        <Q5PlantPanel
                          snapshot={sim.plantSnapshot}
                          isRunning={sim.isRunning}
                          isPaused={sim.isPaused}
                          highlightedTarget={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.targetId : null
                          }
                          highlightHint={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.hint : null
                          }
                          buzzerSoundEnabled={sim.buzzerSoundEnabled}
                          onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                          onAction={sim.dispatchAction}
                        />
                      ) : isQ4PlantSnapshot(sim.plantSnapshot) &&
                      activeHmiConfig !== null ? (
                        <Q4PlantPanel
                          snapshot={sim.plantSnapshot}
                          plcMemory={sim.plcMemory}
                          commChannel={sim.wiringResult.commChannel}
                          hmiConfig={activeHmiConfig}
                          hmiSnapshot={sim.hmiSnapshot}
                          hmiPowered={sim.hmiPowered}
                          isRunning={sim.isRunning}
                          isPaused={sim.isPaused}
                          highlightedTarget={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.targetId : null
                          }
                          highlightHint={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.hint : null
                          }
                          buzzerSoundEnabled={sim.buzzerSoundEnabled}
                          onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                          onAction={sim.dispatchAction}
                        />
                      ) : isQ3PlantSnapshot(sim.plantSnapshot) &&
                      activeHmiConfig !== null ? (
                        <Q3PlantPanel
                          snapshot={sim.plantSnapshot}
                          plcMemory={sim.plcMemory}
                          servoChannel={sim.wiringResult.servoChannel}
                          hmiConfig={activeHmiConfig}
                          hmiSnapshot={sim.hmiSnapshot}
                          hmiPowered={sim.hmiPowered}
                          isRunning={sim.isRunning}
                          isPaused={sim.isPaused}
                          highlightedTarget={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.targetId : null
                          }
                          highlightHint={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.hint : null
                          }
                          onAction={sim.dispatchAction}
                        />
                      ) : questionUi.hasHmi &&
                        isQ2PlantSnapshot(sim.plantSnapshot) ? (
                        <Q2PlantPanel
                          snapshot={sim.plantSnapshot}
                          hmiConfig={hmiConfig}
                          hmiSnapshot={sim.hmiSnapshot}
                          hmiPowered={sim.hmiPowered}
                          isRunning={sim.isRunning}
                          isPaused={sim.isPaused}
                          highlightedTarget={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.targetId : null
                          }
                          highlightHint={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.hint : null
                          }
                          buzzerSoundEnabled={sim.buzzerSoundEnabled}
                          onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                          onAction={sim.dispatchAction}
                        />
                      ) : !isQ2PlantSnapshot(sim.plantSnapshot) &&
                        !isQ3PlantSnapshot(sim.plantSnapshot) &&
                        !isQ4PlantSnapshot(sim.plantSnapshot) &&
                        !isQ5PlantSnapshot(sim.plantSnapshot) &&
                        !isQ6PlantSnapshot(sim.plantSnapshot) ? (
                        <PlantPanel
                          snapshot={sim.plantSnapshot}
                          isRunning={sim.isRunning}
                          isPaused={sim.isPaused}
                          highlightedTarget={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.targetId : null
                          }
                          highlightHint={
                            tutorHighlight?.kind === 'PLANT' ? tutorHighlight.hint : null
                          }
                          buzzerSoundEnabled={sim.buzzerSoundEnabled}
                          onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                          onAction={sim.dispatchAction}
                        />
                      ) : null}
                    </Suspense>
                  </div>
                  <DeviceWatchBar
                    devices={simulateWatchDevices}
                    plcMemory={sim.plcMemory}
                    title="動態軟元件監看："
                  />
                </div>
              ) : (
                <Suspense fallback={<StageSuspenseFallback label="載入階梯圖即時電力流監控…" />}>
                  <LadderEditor
                    questionId={activeQuestionId}
                    plcMemory={sim.plcMemory}
                    isRunning={sim.isRunning}
                    dslText={sim.dslText}
                    compileError={sim.compileError}
                    deviceComments={deviceComments}
                    readOnly={sim.isRunning}
                    lockedByRunMode={sim.isRunning}
                    onStopSimulation={sim.stopRun}
                  />
                </Suspense>
              )}
            </div>
          </section>

          <Suspense fallback={<StageSuspenseFallback label="載入自動批改與 AI 除錯面板…" />}>
            <GraderPanel
              questionId={questionUi.testbenchSuite.questionId}
              stageNumber={simulateStageNumber}
              hmiConfig={activeHmiConfig}
              netlist={netlist}
              program={compiledProgram}
              report={gradeReport}
              isGrading={isGrading}
              onRunGrade={handleRunGrade}
              plcMemory={sim.plcMemory}
              plcInputs={sim.wiringResult.plcInputs}
              ioMapping={ioMapping}
              servoChannel={sim.wiringResult.servoChannel}
              commChannel={sim.wiringResult.commChannel}
              proxChannel={sim.wiringResult.proxChannel}
              q6PlcInputType={q6PlcInputType}
              canGrade={canRunOrGrade}
              usedDemoWiring={usedDemoWiring}
              usedDemoHmi={usedDemoHmi}
              usedDemoLadder={usedDemoLadder}
              defaultTab="grade"
              onOpenTutorFailure={
                tutorConfig.enabled ? handleOpenTutorForFailure : undefined
              }
            />
          </Suspense>
        </main>
      )}

      {/* === Phase M1：自架／本機專屬多輪 AI 助教右側抽屜（React.lazy 延遲載入，公開版完全不掛載） === */}
      {tutorConfig.enabled && tutorOpen && (
        <Suspense fallback={null}>
          <TutorDrawer
            open={tutorOpen}
            config={tutorConfig}
            questionId={activeQuestionId}
            stage={stageKey}
            netlist={netlist}
            wiringResult={sim.wiringResult}
            placedComponents={placedComponents}
            program={compiledProgram}
            hmiConfig={activeHmiConfig}
            plcMemory={sim.plcMemory}
            plantSnapshot={sim.plantSnapshot}
            gradeReport={gradeReport}
            focusedFailure={tutorFocusedFailure}
            onClearFocusedFailure={() => setTutorFocusedFailure(null)}
            q6PlcInputType={q6PlcInputType}
            activeRungIndex={ladderCursor.rungIdx}
            onExecuteAction={handleExecuteTutorAction}
            onClose={() => setTutorOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
