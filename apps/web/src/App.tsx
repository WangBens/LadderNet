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
import { LadderEditor } from './components/LadderEditor.js';
import { PlantPanel } from './components/PlantPanel.js';
import { QuestionLobby } from './components/QuestionLobby.js';
import { Stage2Sidebar } from './components/Stage2Sidebar.js';
import { WiringAuditPanel } from './components/WiringAuditPanel.js';
import { WiringBoard } from './components/WiringBoard.js';
import { useSimulationLoop } from './hooks/useSimulationLoop.js';
import { getQuestionUi } from './questions/registry.js';
import {
  useLadderStore,
  useWiringStore,
  type ExamStage,
} from './store/useWorkspaceStore.js';
import {
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
} from './store/workspacePersistence.js';

type AppViewMode = 'lobby' | 'workspace';
type Stage3ViewMode = 'plant' | 'monitor';

interface Stage3SyncIssue {
  kind: 'WIRING' | 'LADDER';
  message: string;
}

export function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>('lobby');
  const [lobbyRefreshKey, setLobbyRefreshKey] = useState(0);
  const [gradeReport, setGradeReport] = useState<GradeReport | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [stage3View, setStage3View] = useState<Stage3ViewMode>('plant');
  const [stage3SyncIssue, setStage3SyncIssue] = useState<Stage3SyncIssue | null>(null);
  const hydratedQuestionRef = useRef<string | null>(null);

  const activeQuestionId = useWiringStore((s) => s.activeQuestionId);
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

  const grid = useLadderStore((s) => s.grid);
  const compiledProgram = useLadderStore((s) => s.compiledProgram);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const gridErrors = useLadderStore((s) => s.gridErrors);
  const stage3Unlocked = useLadderStore((s) => s.stage3Unlocked);
  const ladderStagePassed = useLadderStore((s) => s.ladderStagePassed);
  const convertF4 = useLadderStore((s) => s.convertF4);
  const hydrateLadder = useLadderStore((s) => s.hydrateFromSnapshot);

  const sim = useSimulationLoop(netlist, compiledProgram);

  const questionUi = useMemo(
    () => getQuestionUi(activeQuestionId),
    [activeQuestionId],
  );
  const ioMapping = useMemo(() => extractIoMapping(netlist), [netlist]);
  const powerSpec = useMemo(
    () => getQuestionWiringPowerSpec(activeQuestionId),
    [activeQuestionId],
  );
  const stage3WatchDevices = useMemo(
    () => extractProgramWatchDevices(compiledProgram),
    [compiledProgram],
  );

  const flushCurrentWorkspace = useCallback(() => {
    const wiring = useWiringStore.getState();
    const ladder = useLadderStore.getState();
    const snapshot: PersistedWorkspaceV1 = {
      version: 1,
      questionId: wiring.activeQuestionId,
      savedAt: Date.now(),
      stage: wiring.stage,
      stage2Unlocked: wiring.stage2Unlocked,
      wiringStagePassed: wiring.wiringStagePassed,
      placedComponents: wiring.placedComponents,
      netlist: wiring.netlist,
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

  // 進入指定題目工作區：自該題 localStorage 嚴格還原（絕不覆蓋使用者自訂接線）
  const handleSelectQuestion = useCallback(
    (questionId: string) => {
      const saved = loadWorkspaceSnapshot(questionId);
      hydrateWiring(questionId, saved);
      hydrateLadder(saved);
      useLadderStore.temporal.getState().clear();
      hydratedQuestionRef.current = questionId;
      setGradeReport(null);
      setStage3View('plant');
      setStage3SyncIssue(null);
      setViewMode('workspace');
    },
    [hydrateWiring, hydrateLadder],
  );

  // 返回題庫大廳：立即停止模擬靜音並同步保存目前進度
  const handleReturnToLobby = useCallback(() => {
    if (sim.isRunning) {
      sim.stopRun();
    }
    flushCurrentWorkspace();
    hydratedQuestionRef.current = null;
    setLobbyRefreshKey((k) => k + 1);
    setViewMode('lobby');
  }, [sim, flushCurrentWorkspace]);

  // Phase 4.1：按題號分題 debounce（350ms）自動存檔至 localStorage
  useEffect(() => {
    if (viewMode !== 'workspace') return;
    if (hydratedQuestionRef.current !== activeQuestionId) return;
    const timer = window.setTimeout(() => {
      flushCurrentWorkspace();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    viewMode,
    activeQuestionId,
    stage,
    stage2Unlocked,
    wiringStagePassed,
    placedComponents,
    netlist,
    grid,
    compiledProgram,
    stage3Unlocked,
    ladderStagePassed,
    lastGradePassed,
    lastGradeSummary,
    flushCurrentWorkspace,
  ]);

  // 視窗關閉／重新整理前立即刷盤避免最後 350ms 編輯遺失
  useEffect(() => {
    if (viewMode !== 'workspace') return;
    const onBeforeUnload = () => {
      if (hydratedQuestionRef.current === useWiringStore.getState().activeQuestionId) {
        flushCurrentWorkspace();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [viewMode, flushCurrentWorkspace]);

  /**
   * 進入關卡 3、啟動模擬或交卷前自動複驗外部接線與階梯圖 F4 轉換：
   * 通過即無縫套用最新接線與壓縮後程式；失敗則產出明確阻擋提示與一鍵跳回修正鈕。
   */
  const syncAndVerifyForStage3 = useCallback((): boolean => {
    const audit = runWiringAudit();
    if (!audit.passed) {
      setStage3SyncIssue({
        kind: 'WIRING',
        message: `外部接線修改後尚未通過審核（${audit.passedCount}/${audit.totalCount} 項通過），請跳回關卡 1 修正後再啟動模擬或批改。`,
      });
      return false;
    }

    const ladderState = useLadderStore.getState();
    if (
      ladderState.dirtyRungIndices.length > 0 ||
      ladderState.gridErrors.length > 0 ||
      ladderState.compiledProgram.rungs.length === 0
    ) {
      const f4 = convertF4();
      if (!f4.ok) {
        setStage3SyncIssue({
          kind: 'LADDER',
          message: '階梯圖自動 F4 轉換失敗（尚有拓樸或語法錯誤），請跳回關卡 2 修正錯誤格。',
        });
        return false;
      }
      if (f4.isEmpty) {
        setStage3SyncIssue({
          kind: 'LADDER',
          message: '階梯圖目前為空程式，請跳回關卡 2 撰寫至少 1 條階梯並按 F4 轉換。',
        });
        return false;
      }
    }

    setStage3SyncIssue(null);
    return true;
  }, [runWiringAudit, convertF4]);

  /**
   * 全關卡切換入口（邊界防呆 #4：從關卡 3 切離至關卡 0/1/2 時自動先 STOP 模擬）。
   */
  const navigateToStage = useCallback(
    (target: ExamStage) => {
      if (sim.isRunning && target !== 3) {
        sim.stopRun();
      }
      if (target === 0) {
        setStage3SyncIssue(null);
        setStage(0);
        return;
      }
      if (target === 1) {
        setStage3SyncIssue(null);
        setStage(1);
        return;
      }
      if (target === 2) {
        if (!stage2Unlocked && !wiringStagePassed) return;
        setStage3SyncIssue(null);
        setStage(2);
        return;
      }
      // target === 3
      if (!stage3Unlocked && !(wiringStagePassed && ladderStagePassed)) return;
      syncAndVerifyForStage3();
      setStage(3);
    },
    [
      sim,
      stage2Unlocked,
      wiringStagePassed,
      stage3Unlocked,
      ladderStagePassed,
      setStage,
      syncAndVerifyForStage3,
    ],
  );

  // Phase 3.3：關卡 3 模擬中按下空白鍵（焦點非輸入框／按鈕）快捷暫停／繼續定格
  useEffect(() => {
    if (viewMode !== 'workspace' || stage !== 3 || !sim.isRunning) return;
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
  }, [stage, sim]);

  const handleStartRun = useCallback(() => {
    const ok = syncAndVerifyForStage3();
    if (!ok) return;
    window.setTimeout(() => sim.startRun(), 0);
  }, [syncAndVerifyForStage3, sim]);

  const handleRunGrade = useCallback(() => {
    const ok = syncAndVerifyForStage3();
    if (!ok) return;
    setIsGrading(true);
    window.setTimeout(() => {
      const latestNetlist = useWiringStore.getState().netlist;
      const latestProgram = useLadderStore.getState().compiledProgram;
      const report = runTestbench(
        latestNetlist,
        latestProgram,
        questionUi.testbenchSuite,
        { nowMs: () => performance.now() },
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
  }, [syncAndVerifyForStage3, questionUi, recordGradeResult, flushCurrentWorkspace]);

  const stage2Ready = ladderStagePassed && dirtyRungIndices.length === 0 && gridErrors.length === 0;
  const stage3Accessible = stage3Unlocked || (wiringStagePassed && stage2Ready);
  const canRunOrGrade = stage3SyncIssue === null && !sim.wiringResult.shortCircuit;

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

        {/* Phase 3.3：獨立「0 題目動作導覽」＋ 三關卡全連通 Stepper */}
        <nav className="stage-stepper" aria-label="模式與三關卡進度">
          <button
            type="button"
            className={`stage-step is-guide-mode ${stage === 0 ? 'is-active' : ''}`}
            title="無須解鎖隨時點入：獨立黃金示範沙盒，自由操作或互動教學熟悉第 1 題動作與官方評分表"
            onClick={() => navigateToStage(0)}
          >
            <span className="step-num">0</span>
            <IconBook2 size={14} />
            <span>題目動作導覽</span>
          </button>

          <span className="stepper-divider" aria-hidden="true" />

          <button
            type="button"
            className={`stage-step ${stage === 1 ? 'is-active' : ''} ${wiringStagePassed ? 'is-passed' : ''}`}
            onClick={() => navigateToStage(1)}
          >
            <span className="step-num">
              {wiringStagePassed ? <IconCheck size={12} /> : '1'}
            </span>
            <IconPlugConnected size={14} />
            <span>關卡 1：外部接線</span>
          </button>

          <IconChevronRight size={14} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stage === 2 ? 'is-active' : ''} ${stage2Ready ? 'is-passed' : ''} ${!stage2Unlocked && !wiringStagePassed ? 'is-locked' : ''}`}
            disabled={!stage2Unlocked && !wiringStagePassed}
            title={
              stage2Unlocked || wiringStagePassed
                ? '前往關卡 2：全畫面撰寫階梯圖'
                : '通過關卡 1 外部接線審核後解鎖'
            }
            onClick={() => navigateToStage(2)}
          >
            <span className="step-num">
              {stage2Ready ? (
                <IconCheck size={12} />
              ) : stage2Unlocked || wiringStagePassed ? (
                '2'
              ) : (
                <IconLock size={11} />
              )}
            </span>
            <IconTopologyStar3 size={14} />
            <span>關卡 2：撰寫階梯圖</span>
          </button>

          <IconChevronRight size={14} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stage === 3 ? 'is-active' : ''} ${gradeReport?.passed ? 'is-passed' : ''} ${!stage3Accessible ? 'is-locked' : ''}`}
            disabled={!stage3Accessible}
            title={
              stage3Accessible
                ? '前往關卡 3：機台模擬與 11 大項自動批改'
                : '於關卡 2 按 F4 轉換通過（非空程式）後解鎖'
            }
            onClick={() => navigateToStage(3)}
          >
            <span className="step-num">
              {gradeReport?.passed ? (
                <IconCheck size={12} />
              ) : stage3Accessible ? (
                '3'
              ) : (
                <IconLock size={11} />
              )}
            </span>
            <IconDeviceDesktopAnalytics size={14} />
            <span>關卡 3：機台模擬與批改</span>
          </button>
        </nav>

        <div className="top-actions">
          {stage === 0 ? (
            <button
              type="button"
              className="btn-guide-to-exam"
              onClick={() => navigateToStage(1)}
              title="回到關卡 1 進行實作（您的接線與階梯圖進度完全保留）"
            >
              前往關卡 1 開始實作 <IconChevronRight size={14} />
            </button>
          ) : stage === 3 ? (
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
                    title="凍結時間與輸送帶定格觀察（快捷鍵 Space）"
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
          ) : stage === 2 ? (
            <div className="stage1-status-pill">
              {stage2Ready ? (
                <span className="pill-ok">✓ F4 轉換通過 · 關卡 3 已解鎖</span>
              ) : (
                <span className="pill-pending">編輯後按 F4 轉換（自動緊縮排版）</span>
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

      {stage !== 0 && sim.wiringResult.shortCircuit && (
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
      {stage === 0 && (
        <ActionGuideView
          questionId={activeQuestionId}
          onGoToStage1={() => navigateToStage(1)}
        />
      )}

      {/* === 關卡 1：外部接線 === */}
      {stage === 1 && (
        <main className="workbench-layout stage-1-layout">
          <section className="stage1-canvas-pane">
            <WiringBoard
              netlist={netlist}
              placedComponents={placedComponents}
              activeWireColor={activeWireColor}
              wiringResult={sim.wiringResult}
              polarityLabel={ioMapping.polarityLabel}
              plcAcPowered={ioMapping.plcAcPowered}
              psuAcPowered={ioMapping.psuAcPowered}
              srDcPowered={ioMapping.srDcPowered}
              srPolarityReversed={ioMapping.srPolarityReversed}
              allowPlcInternalDc24v={powerSpec.allowPlcInternalDc24v}
              plcMemory={sim.plcMemory}
              plantSnapshot={sim.plantSnapshot}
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
            auditResult={wiringAuditResult}
            netlist={netlist}
            hasExistingWork={placedComponents.length > 0 || netlist.edges.length > 0}
            liveIoMapping={ioMapping}
            wiringStagePassed={wiringStagePassed}
            allowPlcInternalDc24v={powerSpec.allowPlcInternalDc24v}
            onRunAudit={runWiringAudit}
            onEnterStage2={() => navigateToStage(2)}
            onSkipWiringToStage2={skipWiringAndEnterStage2}
          />
        </main>
      )}

      {/* === 關卡 2：全畫面專心撰寫階梯圖 ＋ 右側即時 I/O 對照表 === */}
      {stage === 2 && (
        <main className="workbench-layout stage-2-coding-layout">
          <section className="stage2-full-ladder">
            <div className="lower-pane-header">
              <strong>GX Works2 階梯圖編輯器</strong>
              <span className="shortcut-hint">
                直打指令（x0 / y0 / stl s0 / t0 k50 / ret）· F4 轉換壓縮 · ⌃方向鍵拉線 · ⌃F 搜尋
              </span>
            </div>
            <LadderEditor
              plcMemory={sim.plcMemory}
              isRunning={false}
              dslText={sim.dslText}
              compileError={sim.compileError}
            />
          </section>

          <Stage2Sidebar
            ioMapping={ioMapping}
            plcInputs={sim.wiringResult.plcInputs}
            plcMemory={sim.plcMemory}
            compiledRungCount={compiledProgram.rungs.length}
            dirtyCount={dirtyRungIndices.length}
            errorCount={gridErrors.length}
            ladderStagePassed={ladderStagePassed}
            onConvertF4={() => {
              convertF4();
            }}
            onEnterStage3={() => navigateToStage(3)}
          />
        </main>
      )}

      {/* === 關卡 3：全幅機台模擬動畫 ＋ 唯讀電力流監控切換 ＋ 11 大項自動批改 === */}
      {stage === 3 && (
        <main className="workbench-layout stage-3-layout">
          <section className="stage3-main-pane">
            {stage3SyncIssue !== null && (
              <div className="stage3-sync-banner" role="alert">
                <IconAlertTriangle size={17} />
                <span className="sync-msg">{stage3SyncIssue.message}</span>
                <button
                  type="button"
                  className="btn-sync-jump"
                  onClick={() =>
                    navigateToStage(stage3SyncIssue.kind === 'WIRING' ? 1 : 2)
                  }
                >
                  {stage3SyncIssue.kind === 'WIRING'
                    ? '跳回關卡 1 修正接線'
                    : '跳回關卡 2 修正階梯圖'}
                </button>
              </div>
            )}

            <div className="stage3-view-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={stage3View === 'plant'}
                className={`pane-tab ${stage3View === 'plant' ? 'is-active' : ''}`}
                onClick={() => setStage3View('plant')}
              >
                <IconDeviceDesktopAnalytics size={15} /> 機台操作盤與輸送帶
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stage3View === 'monitor'}
                className={`pane-tab ${stage3View === 'monitor' ? 'is-active' : ''}`}
                onClick={() => setStage3View('monitor')}
              >
                <IconEye size={15} /> 階梯圖（{compiledProgram.rungs.length} 階
                {sim.isRunning ? ' · RUN' : ' · 可編'}）
              </button>
            </div>

            <div className="stage3-view-body">
              {stage3View === 'plant' ? (
                <div className="stage3-plant-stack">
                  <div className="stage3-plant-scroll">
                    <PlantPanel
                      snapshot={sim.plantSnapshot}
                      isRunning={sim.isRunning}
                      isPaused={sim.isPaused}
                      buzzerSoundEnabled={sim.buzzerSoundEnabled}
                      onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                      onAction={sim.dispatchAction}
                    />
                  </div>
                  <DeviceWatchBar
                    devices={stage3WatchDevices}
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
