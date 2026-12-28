import {
  getQuestionWiringPowerSpec,
  runTestbench,
  type GradeReport,
} from '@laddernet/core-grader';
import { extractProgramWatchDevices } from '@laddernet/core-plc';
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
  IconRotateClockwise,
  IconTopologyStar3,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionGuideView } from './components/ActionGuideView.js';
import { DeviceWatchBar } from './components/DeviceWatchBar.js';
import { GraderPanel } from './components/GraderPanel.js';
import { HmiDesigner } from './components/hmi/HmiDesigner.js';
import { LadderEditor } from './components/LadderEditor.js';
import { PlantPanel } from './components/PlantPanel.js';
import { Q2PlantPanel } from './components/Q2PlantPanel.js';
import { QuestionLobby } from './components/QuestionLobby.js';
import { Stage2Sidebar } from './components/Stage2Sidebar.js';
import { WiringAuditPanel } from './components/WiringAuditPanel.js';
import { WiringBoard } from './components/WiringBoard.js';
import { useSimulationLoop } from './hooks/useSimulationLoop.js';
import { getQuestionUi } from './questions/registry.js';
import { useHmiStore } from './store/useHmiStore.js';
import {
  useLadderStore,
  useWiringStore,
} from './store/useWorkspaceStore.js';
import {
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
  type StageKey,
} from './store/workspacePersistence.js';
import { buildDeviceCommentMap } from './utils/deviceComments.js';

type AppViewMode = 'lobby' | 'workspace';
type SimViewMode = 'plant' | 'monitor';

interface SimSyncIssue {
  kind: 'WIRING' | 'HMI' | 'LADDER';
  message: string;
}

export function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>('lobby');
  const [lobbyRefreshKey, setLobbyRefreshKey] = useState(0);
  const [gradeReport, setGradeReport] = useState<GradeReport | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [simView, setSimView] = useState<SimViewMode>('plant');
  const [simSyncIssue, setSimSyncIssue] = useState<SimSyncIssue | null>(null);
  const hydratedQuestionRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const activeQuestionId = useWiringStore((s) => s.activeQuestionId);
  const stageKey = useWiringStore((s) => s.stageKey);
  const stage = useWiringStore((s) => s.stage);
  const stage2Unlocked = useWiringStore((s) => s.stage2Unlocked);
  const wiringStagePassed = useWiringStore((s) => s.wiringStagePassed);
  const wiringAuditResult = useWiringStore((s) => s.wiringAuditResult);
  const activeWireColor = useWiringStore((s) => s.activeWireColor);
  const placedComponents = useWiringStore((s) => s.placedComponents);
  const netlist = useWiringStore((s) => s.netlist);
  const lastGradePassed = useWiringStore((s) => s.lastGradePassed);
  const lastGradeSummary = useWiringStore((s) => s.lastGradeSummary);

  const setStage = useWiringStore((s) => s.setStage);
  const setActiveWireColor = useWiringStore((s) => s.setActiveWireColor);
  const placeComponent = useWiringStore((s) => s.placeComponent);
  const moveComponent = useWiringStore((s) => s.moveComponent);
  const removeComponent = useWiringStore((s) => s.removeComponent);
  const toggleComponentContactType = useWiringStore((s) => s.toggleComponentContactType);
  const addWire = useWiringStore((s) => s.addWire);
  const reconnectWire = useWiringStore((s) => s.reconnectWire);
  const updateWireColor = useWiringStore((s) => s.updateWireColor);
  const removeWire = useWiringStore((s) => s.removeWire);
  const runWiringAudit = useWiringStore((s) => s.runWiringAudit);
  const loadGoldenWiring = useWiringStore((s) => s.loadGoldenWiring);
  const skipWiringAndEnterStage2 = useWiringStore((s) => s.skipWiringAndEnterStage2);
  const clearWires = useWiringStore((s) => s.clearWires);
  const hydrateWiring = useWiringStore((s) => s.hydrateFromSnapshot);
  const recordGradeResult = useWiringStore((s) => s.recordGradeResult);

  const hmiConfig = useHmiStore((s) => s.hmiConfig);
  const hmiStagePassed = useHmiStore((s) => s.hmiStagePassed);
  const stageLadderUnlocked = useHmiStore((s) => s.stageLadderUnlocked);
  const runHmiAudit = useHmiStore((s) => s.runHmiAudit);
  const hydrateHmi = useHmiStore((s) => s.hydrateFromSnapshot);

  const grid = useLadderStore((s) => s.grid);
  const compiledProgram = useLadderStore((s) => s.compiledProgram);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const gridErrors = useLadderStore((s) => s.gridErrors);
  const stage3Unlocked = useLadderStore((s) => s.stage3Unlocked);
  const ladderStagePassed = useLadderStore((s) => s.ladderStagePassed);
  const convertF4 = useLadderStore((s) => s.convertF4);
  const hydrateLadder = useLadderStore((s) => s.hydrateFromSnapshot);

  const questionUi = useMemo(
    () => getQuestionUi(activeQuestionId),
    [activeQuestionId],
  );
  const effectiveHmiConfig = questionUi.hasHmi ? hmiConfig : null;

  const sim = useSimulationLoop(activeQuestionId, netlist, compiledProgram, {
    hmiConfig: effectiveHmiConfig,
  });

  const ioMapping = useMemo(() => extractIoMapping(netlist), [netlist]);
  const powerSpec = useMemo(
    () => getQuestionWiringPowerSpec(activeQuestionId),
    [activeQuestionId],
  );
  const simWatchDevices = useMemo(
    () => extractProgramWatchDevices(compiledProgram),
    [compiledProgram],
  );
  const deviceComments = useMemo(
    () => buildDeviceCommentMap(ioMapping, effectiveHmiConfig),
    [ioMapping, effectiveHmiConfig],
  );

  // 動態關卡編號（第 1 題 4 關卡；第 2 題含 HMI 為 5 關卡）
  const ladderStageNum = questionUi.hasHmi ? 3 : 2;
  const simStageNum = questionUi.hasHmi ? 4 : 3;
  const functionalCaseCount = questionUi.hasHmi ? 9 : 11;

  const cancelPendingSaveTimer = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const flushCurrentWorkspace = useCallback(() => {
    const wiring = useWiringStore.getState();
    const hmi = useHmiStore.getState();
    const ladder = useLadderStore.getState();
    const qUi = getQuestionUi(wiring.activeQuestionId);
    const snapshot: PersistedWorkspaceV1 = {
      version: 1,
      questionId: wiring.activeQuestionId,
      savedAt: Date.now(),
      stage: wiring.stage,
      stageKey: wiring.stageKey,
      stage2Unlocked: wiring.stage2Unlocked,
      wiringStagePassed: wiring.wiringStagePassed,
      placedComponents: wiring.placedComponents,
      netlist: wiring.netlist,
      ...(qUi.hasHmi
        ? {
            hmiConfig: hmi.hmiConfig,
            hmiStagePassed: hmi.hmiStagePassed,
            stageLadderUnlocked: hmi.stageLadderUnlocked,
          }
        : {}),
      grid: ladder.grid,
      compiledProgram: ladder.compiledProgram,
      stage3Unlocked: ladder.stage3Unlocked,
      ladderStagePassed: ladder.ladderStagePassed,
      lastGradePassed: wiring.lastGradePassed,
      ...(wiring.lastGradeSummary !== null
        ? { lastGradeSummary: wiring.lastGradeSummary }
        : {}),
    };
    saveWorkspaceSnapshot(snapshot);
  }, []);

  // Safeguard #2：進入或切換題目時先取消防抖並同步刷盤舊題，再還原新題並清空雙 zundo 歷史
  const handleSelectQuestion = useCallback(
    (questionId: string) => {
      cancelPendingSaveTimer();
      if (hydratedQuestionRef.current !== null) {
        if (sim.isRunning) {
          sim.stopRun();
        }
        flushCurrentWorkspace();
      }
      const saved = loadWorkspaceSnapshot(questionId);
      hydrateWiring(questionId, saved);
      hydrateHmi(questionId, saved);
      hydrateLadder(saved);
      useLadderStore.temporal.getState().clear();
      useHmiStore.temporal.getState().clear();
      hydratedQuestionRef.current = questionId;
      setGradeReport(null);
      setSimView('plant');
      setSimSyncIssue(null);
      setViewMode('workspace');
    },
    [cancelPendingSaveTimer, sim, flushCurrentWorkspace, hydrateWiring, hydrateHmi, hydrateLadder],
  );

  // Safeguard #2：返回題庫大廳時先停機靜音、取消防抖計時器並同步刷盤，再清空雙 zundo 歷史
  const handleReturnToLobby = useCallback(() => {
    if (sim.isRunning) {
      sim.stopRun();
    }
    cancelPendingSaveTimer();
    if (hydratedQuestionRef.current !== null) {
      flushCurrentWorkspace();
    }
    useLadderStore.temporal.getState().clear();
    useHmiStore.temporal.getState().clear();
    hydratedQuestionRef.current = null;
    setLobbyRefreshKey((k) => k + 1);
    setViewMode('lobby');
  }, [sim, cancelPendingSaveTimer, flushCurrentWorkspace]);

  // 按題號分題 debounce（350ms）自動存檔至 localStorage（包含 HMI 組態與審核狀態）
  useEffect(() => {
    if (viewMode !== 'workspace') return;
    if (hydratedQuestionRef.current !== activeQuestionId) return;
    cancelPendingSaveTimer();
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushCurrentWorkspace();
    }, 350);
    return () => {
      cancelPendingSaveTimer();
    };
  }, [
    viewMode,
    activeQuestionId,
    stage,
    stageKey,
    stage2Unlocked,
    wiringStagePassed,
    placedComponents,
    netlist,
    hmiConfig,
    hmiStagePassed,
    stageLadderUnlocked,
    grid,
    compiledProgram,
    stage3Unlocked,
    ladderStagePassed,
    lastGradePassed,
    lastGradeSummary,
    cancelPendingSaveTimer,
    flushCurrentWorkspace,
  ]);

  // 視窗關閉／重新整理前立即取消防抖並刷盤避免最後 350ms 編輯遺失
  useEffect(() => {
    if (viewMode !== 'workspace') return;
    const onBeforeUnload = () => {
      cancelPendingSaveTimer();
      if (hydratedQuestionRef.current === useWiringStore.getState().activeQuestionId) {
        flushCurrentWorkspace();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [viewMode, cancelPendingSaveTimer, flushCurrentWorkspace]);

  /**
   * 進入模擬關卡、啟動模擬或交卷前自動跨關卡複驗：
   * 接線 →（含 HMI 題目複驗 HMI 5/5）→ 階梯圖 F4 轉換。
   */
  const syncAndVerifyForSimulate = useCallback((): boolean => {
    const audit = runWiringAudit();
    if (!audit.passed) {
      setSimSyncIssue({
        kind: 'WIRING',
        message: `外部接線修改後尚未通過審核（${audit.passedCount}/${audit.totalCount} 項通過），請跳回關卡 1 修正後再啟動模擬或批改。`,
      });
      return false;
    }

    if (questionUi.hasHmi) {
      const hmiAudit = runHmiAudit();
      if (!hmiAudit.passed) {
        setSimSyncIssue({
          kind: 'HMI',
          message: `7 吋 HMI 畫面審核未通過（${hmiAudit.passedCount}/${hmiAudit.totalCount} 項通過），請跳回關卡 2 修正後再啟動模擬或批改。`,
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
        setSimSyncIssue({
          kind: 'LADDER',
          message: `階梯圖自動 F4 轉換失敗（尚有拓樸或語法錯誤），請跳回關卡 ${ladderStageNum} 修正錯誤格。`,
        });
        return false;
      }
      if (f4.isEmpty) {
        setSimSyncIssue({
          kind: 'LADDER',
          message: `階梯圖目前為空程式，請跳回關卡 ${ladderStageNum} 撰寫至少 1 條階梯並按 F4 轉換。`,
        });
        return false;
      }
    }

    setSimSyncIssue(null);
    return true;
  }, [runWiringAudit, runHmiAudit, questionUi.hasHmi, convertF4, ladderStageNum]);

  const ladderReady =
    ladderStagePassed && dirtyRungIndices.length === 0 && gridErrors.length === 0;
  const hmiAccessible = stage2Unlocked || wiringStagePassed;
  const ladderAccessible = questionUi.hasHmi
    ? stageLadderUnlocked || (wiringStagePassed && hmiStagePassed)
    : stage2Unlocked || wiringStagePassed;
  const simAccessible =
    stage3Unlocked ||
    (wiringStagePassed && (!questionUi.hasHmi || hmiStagePassed) && ladderReady);

  /**
   * 語意化全關卡切換入口（從模擬關卡切離時自動先 STOP 模擬）。
   */
  const navigateToStageKey = useCallback(
    (target: StageKey) => {
      if (sim.isRunning && target !== 'simulate') {
        sim.stopRun();
      }
      if (target === 'guide' || target === 'wiring') {
        setSimSyncIssue(null);
        setStage(target);
        return;
      }
      if (target === 'hmi') {
        if (!questionUi.hasHmi || !hmiAccessible) return;
        setSimSyncIssue(null);
        setStage('hmi');
        return;
      }
      if (target === 'ladder') {
        if (!ladderAccessible) return;
        setSimSyncIssue(null);
        setStage('ladder');
        return;
      }
      // target === 'simulate'
      if (!simAccessible) return;
      syncAndVerifyForSimulate();
      setStage('simulate');
    },
    [
      sim,
      questionUi.hasHmi,
      hmiAccessible,
      ladderAccessible,
      simAccessible,
      setStage,
      syncAndVerifyForSimulate,
    ],
  );

  // 模擬中按下空白鍵（焦點非輸入框／按鈕）快捷暫停／繼續定格
  useEffect(() => {
    if (viewMode !== 'workspace' || stageKey !== 'simulate' || !sim.isRunning) return;
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [viewMode, stageKey, sim]);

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
      const latestHmi = useHmiStore.getState().hmiConfig;
      const report = runTestbench(
        latestNetlist,
        latestProgram,
        questionUi.testbenchSuite,
        {
          nowMs: () => performance.now(),
          ...(questionUi.hasHmi ? { hmiConfig: latestHmi } : {}),
        },
      );
      setGradeReport(report);
      recordGradeResult(report.passed, {
        primaryPassed: report.primaryPassed,
        primaryTotal: report.primaryTotal,
        secondaryFailed: report.secondaryFailed,
        secondaryMaxAllowed: report.secondaryMaxAllowed,
      });
      flushCurrentWorkspace();
      setIsGrading(false);
    }, 16);
  }, [syncAndVerifyForSimulate, questionUi, recordGradeResult, flushCurrentWorkspace]);

  const canRunOrGrade = simSyncIssue === null && !sim.wiringResult.shortCircuit;

  if (viewMode === 'lobby') {
    return (
      <QuestionLobby
        refreshKey={lobbyRefreshKey}
        onSelectQuestion={handleSelectQuestion}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <button
            type="button"
            className="btn-back-lobby"
            onClick={handleReturnToLobby}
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

        {/* 動態 4 關卡（Q1） / 5 關卡（Q2 含 HMI）語意化 Stepper */}
        <nav className="stage-stepper" aria-label="模式與關卡進度">
          <button
            type="button"
            className={`stage-step is-guide-mode ${stageKey === 'guide' ? 'is-active' : ''}`}
            title="無須解鎖隨時點入：獨立黃金示範沙盒，自由操作或互動教學熟悉動作與官方評分表"
            onClick={() => navigateToStageKey('guide')}
          >
            <span className="step-num">0</span>
            <IconBook2 size={14} />
            <span>題目動作導覽</span>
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
            <span>關卡 1：外部接線</span>
          </button>

          {questionUi.hasHmi && (
            <>
              <IconChevronRight size={14} className="stepper-arrow" />
              <button
                type="button"
                className={`stage-step ${stageKey === 'hmi' ? 'is-active' : ''} ${hmiStagePassed ? 'is-passed' : ''} ${!hmiAccessible ? 'is-locked' : ''}`}
                disabled={!hmiAccessible}
                title={
                  hmiAccessible
                    ? '前往關卡 2：繪製 7 吋 HMI 人機介面'
                    : '通過關卡 1 外部接線審核後解鎖'
                }
                onClick={() => navigateToStageKey('hmi')}
              >
                <span className="step-num">
                  {hmiStagePassed ? (
                    <IconCheck size={12} />
                  ) : hmiAccessible ? (
                    '2'
                  ) : (
                    <IconLock size={11} />
                  )}
                </span>
                <IconDeviceTablet size={14} />
                <span>關卡 2：繪製 HMI</span>
              </button>
            </>
          )}

          <IconChevronRight size={14} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stageKey === 'ladder' ? 'is-active' : ''} ${ladderReady ? 'is-passed' : ''} ${!ladderAccessible ? 'is-locked' : ''}`}
            disabled={!ladderAccessible}
            title={
              ladderAccessible
                ? `前往關卡 ${ladderStageNum}：全畫面撰寫階梯圖`
                : questionUi.hasHmi
                  ? '通過關卡 2 HMI 審核後解鎖'
                  : '通過關卡 1 外部接線審核後解鎖'
            }
            onClick={() => navigateToStageKey('ladder')}
          >
            <span className="step-num">
              {ladderReady ? (
                <IconCheck size={12} />
              ) : ladderAccessible ? (
                String(ladderStageNum)
              ) : (
                <IconLock size={11} />
              )}
            </span>
            <IconTopologyStar3 size={14} />
            <span>關卡 {ladderStageNum}：撰寫階梯圖</span>
          </button>

          <IconChevronRight size={14} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stageKey === 'simulate' ? 'is-active' : ''} ${gradeReport?.passed ? 'is-passed' : ''} ${!simAccessible ? 'is-locked' : ''}`}
            disabled={!simAccessible}
            title={
              simAccessible
                ? `前往關卡 ${simStageNum}：機台模擬與 ${functionalCaseCount} 大項自動批改`
                : `於關卡 ${ladderStageNum} 按 F4 轉換通過（非空程式）後解鎖`
            }
            onClick={() => navigateToStageKey('simulate')}
          >
            <span className="step-num">
              {gradeReport?.passed ? (
                <IconCheck size={12} />
              ) : simAccessible ? (
                String(simStageNum)
              ) : (
                <IconLock size={11} />
              )}
            </span>
            <IconDeviceDesktopAnalytics size={14} />
            <span>關卡 {simStageNum}：機台模擬與批改</span>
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
                    {sim.isPaused ? <IconPlayerPlay size={14} /> : <IconPlayerPause size={14} />}
                    {sim.isPaused ? '繼續' : '暫停'}
                  </button>
                  <button type="button" className="btn-stop-sim" onClick={sim.stopRun}>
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
                <span className="pill-ok">✓ F4 轉換通過 · 關卡 {simStageNum} 已解鎖</span>
              ) : (
                <span className="pill-pending">編輯後按 F4 轉換（自動緊縮排版）</span>
              )}
            </div>
          ) : stageKey === 'hmi' ? (
            <div className="stage1-status-pill">
              {hmiStagePassed ? (
                <span className="pill-ok">✓ HMI 5/5 審核通過 · 關卡 3 已解鎖</span>
              ) : (
                <span className="pill-pending">完成繪製後按右側「審核 HMI 畫面」</span>
              )}
            </div>
          ) : (
            <div className="stage1-status-pill">
              {wiringStagePassed ? (
                <span className="pill-ok">✓ 外部接線已通過審核</span>
              ) : (
                <span className="pill-pending">完成接線後按右側「審核外部接線」</span>
              )}
            </div>
          )}
        </div>
      </header>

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

      {/* === 獨立模式 0：題目動作導覽與工廠實務教學（完全隔離之黃金示範沙盒） === */}
      {stageKey === 'guide' && (
        <ActionGuideView
          questionId={activeQuestionId}
          onGoToStage1={() => navigateToStageKey('wiring')}
        />
      )}

      {/* === 關卡 1：外部接線 === */}
      {stageKey === 'wiring' && (
        <main className="workbench-layout stage-1-layout">
          <section className="stage1-canvas-pane">
            <WiringBoard
              questionId={activeQuestionId}
              questionLabel={questionUi.shortTitle}
              hasSafetyRelay={questionUi.hasSafetyRelay}
              hasHmi={questionUi.hasHmi}
              plcBannerLabel={questionUi.plcBannerLabel}
              catalogItems={questionUi.wiringCatalog.items}
              catalogById={questionUi.wiringCatalog.byId}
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
              skipButtonLabel={
                questionUi.hasHmi ? '跳過接線（進 HMI）' : '跳過接線（專練程式）'
              }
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
            />
          </section>

          <WiringAuditPanel
            questionLabel={questionUi.shortTitle}
            checkCount={questionUi.stageWiringCheckCount}
            hasSafetyRelay={questionUi.hasSafetyRelay}
            hasHmi={questionUi.hasHmi}
            auditResult={wiringAuditResult}
            netlist={netlist}
            hasExistingWork={placedComponents.length > 0 || netlist.edges.length > 0}
            liveIoMapping={ioMapping}
            wiringStagePassed={wiringStagePassed}
            allowPlcInternalDc24v={powerSpec.allowPlcInternalDc24v}
            nextStageLabel={
              questionUi.hasHmi
                ? '進入關卡 2：繪製 HMI'
                : '進入關卡 2：撰寫階梯圖'
            }
            onRunAudit={runWiringAudit}
            onEnterStage2={() =>
              navigateToStageKey(questionUi.hasHmi ? 'hmi' : 'ladder')
            }
            onSkipWiringToStage2={skipWiringAndEnterStage2}
          />
        </main>
      )}

      {/* === 關卡 2（僅第 2 題）：7 吋 HMI 視覺設計器 === */}
      {questionUi.hasHmi && stageKey === 'hmi' && (
        <HmiDesigner
          questionId={activeQuestionId}
          onEnterLadder={() => navigateToStageKey('ladder')}
        />
      )}

      {/* === 撰寫階梯圖（Q1 為關卡 2，Q2 為關卡 3） === */}
      {stageKey === 'ladder' && (
        <main className="workbench-layout stage-2-coding-layout">
          <section className="stage2-full-ladder">
            <div className="lower-pane-header">
              <strong>GX Works2 階梯圖編輯器</strong>
              <span className="shortcut-hint">
                {questionUi.hasHmi
                  ? '直打指令（x1 / y1 / stl s0 / cmp k1 c0 m10 / t99 k20）· F4 轉換壓縮 · 註解 · ⌃F 搜尋'
                  : '直打指令（x0 / y0 / stl s0 / t0 k50 / ret）· F4 轉換壓縮 · ⌃方向鍵拉線 · ⌃F 搜尋'}
              </span>
            </div>
            <LadderEditor
              plcMemory={sim.plcMemory}
              isRunning={false}
              dslText={sim.dslText}
              compileError={sim.compileError}
              deviceComments={deviceComments}
              hasTraditionalDemo={questionUi.hasTraditionalDemo}
              demoSectionTitle={
                questionUi.hasHmi ? '載入第 2 題示範程式' : '載入第 1 題示範程式'
              }
            />
          </section>

          <Stage2Sidebar
            ioMapping={ioMapping}
            plcInputs={sim.wiringResult.plcInputs}
            plcMemory={sim.plcMemory}
            hmiConfig={effectiveHmiConfig}
            stageNumber={ladderStageNum}
            nextStageNumber={simStageNum}
            compiledRungCount={compiledProgram.rungs.length}
            dirtyCount={dirtyRungIndices.length}
            errorCount={gridErrors.length}
            ladderStagePassed={ladderStagePassed}
            onConvertF4={() => {
              convertF4();
            }}
            onEnterStage3={() => navigateToStageKey('simulate')}
          />
        </main>
      )}

      {/* === 機台模擬與自動批改（Q1 為關卡 3，Q2 為關卡 4） === */}
      {stageKey === 'simulate' && (
        <main className="workbench-layout stage-3-layout">
          <section className="stage3-main-pane">
            {simSyncIssue !== null && (
              <div className="stage3-sync-banner" role="alert">
                <IconAlertTriangle size={17} />
                <span className="sync-msg">{simSyncIssue.message}</span>
                <button
                  type="button"
                  className="btn-sync-jump"
                  onClick={() =>
                    navigateToStageKey(
                      simSyncIssue.kind === 'WIRING'
                        ? 'wiring'
                        : simSyncIssue.kind === 'HMI'
                          ? 'hmi'
                          : 'ladder',
                    )
                  }
                >
                  {simSyncIssue.kind === 'WIRING'
                    ? '跳回關卡 1 修正接線'
                    : simSyncIssue.kind === 'HMI'
                      ? '跳回關卡 2 修正 HMI'
                      : `跳回關卡 ${ladderStageNum} 修正階梯圖`}
                </button>
              </div>
            )}

            <div className="stage3-view-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={simView === 'plant'}
                className={`pane-tab ${simView === 'plant' ? 'is-active' : ''}`}
                onClick={() => setSimView('plant')}
              >
                <IconDeviceDesktopAnalytics size={15} />{' '}
                {questionUi.hasHmi ? '蓄水池、雙泵與 HMI 盤面' : '機台操作盤與輸送帶'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={simView === 'monitor'}
                className={`pane-tab ${simView === 'monitor' ? 'is-active' : ''}`}
                onClick={() => setSimView('monitor')}
              >
                <IconEye size={15} /> 階梯圖（{compiledProgram.rungs.length} 階
                {sim.isRunning ? ' · RUN' : ' · 可編'}）
              </button>
            </div>

            <div className="stage3-view-body">
              {simView === 'plant' ? (
                <div className="stage3-plant-stack">
                  <div className="stage3-plant-scroll">
                    {questionUi.hasHmi && 'pumps' in sim.plantSnapshot ? (
                      <Q2PlantPanel
                        snapshot={sim.plantSnapshot}
                        hmiConfig={hmiConfig}
                        hmiSnapshot={sim.hmiSnapshot}
                        hmiPowered={sim.hmiPowered}
                        isRunning={sim.isRunning}
                        isPaused={sim.isPaused}
                        buzzerSoundEnabled={sim.buzzerSoundEnabled}
                        onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                        onAction={sim.dispatchAction}
                      />
                    ) : 'motors' in sim.plantSnapshot ? (
                      <PlantPanel
                        snapshot={sim.plantSnapshot}
                        isRunning={sim.isRunning}
                        isPaused={sim.isPaused}
                        buzzerSoundEnabled={sim.buzzerSoundEnabled}
                        onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                        onAction={sim.dispatchAction}
                      />
                    ) : null}
                  </div>
                  <DeviceWatchBar
                    devices={simWatchDevices}
                    plcMemory={sim.plcMemory}
                    title="動態軟元件監看："
                  />
                </div>
              ) : (
                <LadderEditor
                  plcMemory={sim.plcMemory}
                  isRunning={sim.isRunning}
                  dslText={sim.dslText}
                  compileError={sim.compileError}
                  deviceComments={deviceComments}
                  hasTraditionalDemo={questionUi.hasTraditionalDemo}
                  demoSectionTitle={
                    questionUi.hasHmi ? '載入第 2 題示範程式' : '載入第 1 題示範程式'
                  }
                  readOnly={sim.isRunning}
                  lockedByRunMode={sim.isRunning}
                  onStopSimulation={sim.stopRun}
                />
              )}
            </div>
          </section>

          <GraderPanel
            questionId={questionUi.testbenchSuite.questionId}
            netlist={netlist}
            program={compiledProgram}
            hmiConfig={effectiveHmiConfig}
            hmiSnapshot={questionUi.hasHmi ? sim.hmiSnapshot : null}
            stageNumber={simStageNum}
            functionalCaseCount={functionalCaseCount}
            report={gradeReport}
            isGrading={isGrading}
            onRunGrade={handleRunGrade}
            plcMemory={sim.plcMemory}
            plcInputs={sim.wiringResult.plcInputs}
            ioMapping={ioMapping}
            canGrade={canRunOrGrade}
            defaultTab="grade"
          />
        </main>
      )}
    </div>
  );
}
