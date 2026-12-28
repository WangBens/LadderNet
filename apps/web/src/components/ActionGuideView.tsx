import type { PhysicalActionType } from '@laddernet/core-plant';
import {
  IconAlertTriangle,
  IconBook2,
  IconBulb,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconCompass,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerSkipForward,
  IconPlayerTrackNext,
  IconRotateClockwise,
  IconSparkles,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  GenericTutorialUnitSpec,
} from '../questions/types.js';
import type { GuideControlTarget } from './PlantPanel.js';
import {
  useSimulationLoop,
  type SimSpeedMultiplier,
} from '../hooks/useSimulationLoop.js';
import { getQuestionUi } from '../questions/registry.js';
import { DeviceWatchBar } from './DeviceWatchBar.js';
import { PlantPanel } from './PlantPanel.js';
import { Q2PlantPanel } from './Q2PlantPanel.js';

type GuideMode = 'tutorial' | 'free';
type StepPhase = 'AWAIT_ACTION' | 'OBSERVING' | 'STEP_DONE';

interface ActionGuideViewProps {
  questionId?: string;
  onGoToStage1: () => void;
}

const SPEEDS: readonly SimSpeedMultiplier[] = [1, 2, 4];

/**
 * 獨立模式「0 題目動作導覽與工廠實務教學」（Phase 3.4 視覺減法＋LIVE 自動續跑升級）：
 * - 內建完全獨立的黃金沙盒（q1GoldenNetlist + q1GoldenLadderStl），絕不覆蓋關卡 1～3 作業。
 * - 操作任一發光目標元件立即自動解除暫停並維持 LIVE 運轉（計時與即時步驟皆不回頭鎖住），
 *   直到使用者按下「進入下一步」進入下一個需操作步驟才自動暫停定格。
 * - 右側單步聚焦：預設只顯示當前步驟 1～3 列（含進行中子列即時高亮），附摺疊鍵可展開全表，
 *   下方直接以精煉大字呈現「💡 工廠實務：為什麼這樣設計？」。
 */
export function ActionGuideView({
  questionId = 'q1',
  onGoToStage1,
}: ActionGuideViewProps) {
  const questionUi = useMemo(() => getQuestionUi(questionId), [questionId]);
  const {
    otherDefectRules,
    rubricItems,
    rubricById,
    tutorialUnits,
  } = questionUi.actionGuide;

  const sim = useSimulationLoop(
    questionId,
    questionUi.goldenNetlist,
    questionUi.goldenLadderStl,
    {
      autoStart: false,
      hmiConfig: questionUi.goldenHmi ?? null,
    },
  );

  const [mode, setMode] = useState<GuideMode>('tutorial');
  const [unitIdx, setUnitIdx] = useState<number>(0);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [phase, setPhase] = useState<StepPhase>('AWAIT_ACTION');
  const [showFullRubric, setShowFullRubric] = useState<boolean>(false);

  // 自由模式展開檢視之官方評分表項次
  const [expandedRubricIds, setExpandedRubricIds] = useState<Set<string>>(
    () => new Set<string>(['壹', '貳', '一', '二']),
  );
  const [otherDefectsOpen, setOtherDefectsOpen] = useState<boolean>(false);

  const currentUnit: GenericTutorialUnitSpec<unknown> =
    tutorialUnits[unitIdx] ?? tutorialUnits[0]!;
  const currentStep = currentUnit.steps[stepIdx] ?? currentUnit.steps[0]!;
  const currentRubric =
    rubricById[currentStep.rubricCaseId] ?? rubricItems[0]!;

  const isLastStepInUnit = stepIdx >= currentUnit.steps.length - 1;
  const isLastUnit = unitIdx >= tutorialUnits.length - 1;

  // 啟動並初始化指定互動教學單元（重置 → 20ms 步長預熱 → 依步驟自動暫停等待操作）
  const initTutorialUnit = useCallback(
    (targetUnitIdx: number) => {
      const unit = tutorialUnits[targetUnitIdx] ?? tutorialUnits[0]!;
      const firstStep = unit.steps[0]!;
      const shouldPause = firstStep.autoPauseBeforeAction;

      sim.resetMachine({ restartRun: true, paused: shouldPause });

      if (unit.setupActions && unit.setupActions.length > 0) {
        for (const act of unit.setupActions) {
          sim.dispatchAction(act.action, act.target, act.value);
          if (act.advanceMs && act.advanceMs > 0) {
            sim.fastForwardMs(act.advanceMs);
          }
        }
      }

      setUnitIdx(targetUnitIdx);
      setStepIdx(0);
      setPhase(shouldPause ? 'AWAIT_ACTION' : 'OBSERVING');
      setShowFullRubric(false);
    },
    [sim, tutorialUnits],
  );

  // 首次掛載：初始化單元一
  const didInitRef = useRef(false);
  useEffect(() => {
    if (!didInitRef.current && sim.compiledDsl !== null) {
      didInitRef.current = true;
      initTutorialUnit(0);
    }
  }, [sim.compiledDsl, initTutorialUnit]);

  // 切換「互動教學 / 自由操作」雙模式
  const handleSwitchMode = useCallback(
    (nextMode: GuideMode) => {
      if (nextMode === mode) return;
      setMode(nextMode);
      if (nextMode === 'free') {
        sim.resetMachine({ restartRun: true, paused: false });
      } else {
        initTutorialUnit(unitIdx);
      }
    },
    [mode, sim, initTutorialUnit, unitIdx],
  );

  // 監看 OBSERVING 階段：達標時維持 LIVE 模擬運轉（不自動鎖回暫停），僅亮起「✓ 已完成觀察」與「進入下一步 →」
  useEffect(() => {
    if (mode !== 'tutorial' || phase !== 'OBSERVING') return;
    if (currentStep.isCompleted(sim.plantSnapshot, sim.plcMemory)) {
      setPhase('STEP_DONE');
    }
  }, [mode, phase, currentStep, sim.plantSnapshot, sim.plcMemory]);

  // 快捷鍵 Space：暫停 / 繼續定格（避開輸入框與按鈕焦點）
  useEffect(() => {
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
      if (!sim.isRunning) return;
      e.preventDefault();
      sim.togglePause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sim]);

  // 攔截盤面操作：AWAIT_ACTION 下只要操作目標元件（全部開關／按鈕／斷路器／TH），立即自動解除暫停並維持 LIVE 模擬！
  const handlePanelAction = useCallback(
    (action: PhysicalActionType, target: string, value?: string | boolean) => {
      if (mode === 'tutorial' && phase === 'AWAIT_ACTION') {
        const matched =
          currentStep.isActionTriggered?.(action, target, value) ??
          (currentStep.targetControl !== null &&
            target === currentStep.targetControl.split('_')[0]);

        sim.dispatchAction(action, target, value);

        if (matched) {
          // 立即解除暫停並推進 1 個 20ms 掃描讓燈號／電壓表即刻響應，且持續 LIVE 運轉絕不回頭暫停
          sim.resumeRun();
          const immediate = sim.fastForwardMs(20);
          if (currentStep.isCompleted(immediate.plantSnapshot, immediate.plcMemory)) {
            setPhase('STEP_DONE');
          } else {
            setPhase('OBSERVING');
          }
        }
        return;
      }

      sim.dispatchAction(action, target, value);
    },
    [mode, phase, currentStep, sim],
  );

  // 「自動演示」：執行預設動作後立即保持 LIVE 運轉
  const handleAutoDemo = useCallback(() => {
    if (mode !== 'tutorial') return;
    let latestSnap = sim.plantSnapshot;
    let latestMem = sim.plcMemory;

    for (const act of currentStep.autoDemoActions) {
      sim.dispatchAction(act.action, act.target, act.value);
      const stepRes = sim.fastForwardMs(act.advanceMs ?? 40);
      latestSnap = stepRes.plantSnapshot;
      latestMem = stepRes.plcMemory;
    }

    sim.resumeRun();
    if (currentStep.isCompleted(latestSnap, latestMem)) {
      setPhase('STEP_DONE');
    } else {
      setPhase('OBSERVING');
    }
  }, [mode, currentStep, sim]);

  // 「快轉至本段完成」：以固定 20ms 步長切片推進至達標，達標後維持 LIVE 運轉顯示「進入下一步 →」
  const handleFastForwardStep = useCallback(() => {
    if (mode !== 'tutorial' || !currentStep.fastForwardMs) return;
    if ('pb2Pressed' in sim.plantSnapshot.controls && sim.plantSnapshot.controls.pb2Pressed) {
      sim.fastForwardMs(160);
      sim.dispatchAction('RELEASE', 'PB2');
    }
    if ('pb1Pressed' in sim.plantSnapshot.controls && sim.plantSnapshot.controls.pb1Pressed) {
      sim.fastForwardMs(160);
      sim.dispatchAction('RELEASE', 'PB1');
    }

    const maxMs = currentStep.fastForwardMs;
    const chunkMs = 100;
    let elapsed = 0;
    let done = false;

    while (elapsed < maxMs) {
      const res = sim.fastForwardMs(chunkMs);
      elapsed += chunkMs;
      if (currentStep.isCompleted(res.plantSnapshot, res.plcMemory)) {
        done = true;
        break;
      }
    }

    sim.resumeRun();
    if (done) {
      setPhase('STEP_DONE');
    }
  }, [mode, currentStep, sim]);

  // 進入下一步（或下一單元）：僅在此時才為「下一個需要操作之步驟」自動暫停並框選目標元件
  const handleGoNextStep = useCallback(() => {
    if (!isLastStepInUnit) {
      const nextIdx = stepIdx + 1;
      const nextStep = currentUnit.steps[nextIdx]!;

      // 單元 4 銜接防呆（僅限 Q1）：
      // - 進到步驟 2 (TH1 RESET 雙重解鎖) 時，若前一步 LIVE 觀察超過 15s 已清完停轉，自動無縫補回清料中場景；
      // - 進到步驟 3 (TH3 全線急停) 時，先恢復三台全速運轉再暫停框選 TH3，讓使用者親眼看見三台瞬間急停！
      if (
        nextStep.id === 'u4-s2-double-unlock' &&
        'MC2' in sim.plantSnapshot.loads &&
        !sim.plantSnapshot.loads.MC2
      ) {
        sim.resetMachine({ restartRun: true, paused: true });
        sim.dispatchAction('PRESS', 'PB2');
        sim.fastForwardMs(200);
        sim.dispatchAction('RELEASE', 'PB2');
        sim.fastForwardMs(15400);
        sim.dispatchAction('TRIP', 'TH1');
        sim.fastForwardMs(400);
      } else if (nextStep.id === 'u4-s3-th3-trip' && !sim.plantSnapshot.loads.MC1) {
        sim.resetMachine({ restartRun: true, paused: true });
        sim.dispatchAction('PRESS', 'PB2');
        sim.fastForwardMs(200);
        sim.dispatchAction('RELEASE', 'PB2');
        sim.fastForwardMs(15400);
      } else if (nextStep.autoPauseBeforeAction) {
        sim.pauseRun();
      } else {
        sim.resumeRun();
      }

      setStepIdx(nextIdx);
      setPhase(nextStep.autoPauseBeforeAction ? 'AWAIT_ACTION' : 'OBSERVING');
      setShowFullRubric(false);
    } else if (!isLastUnit) {
      initTutorialUnit(unitIdx + 1);
    }
  }, [isLastStepInUnit, isLastUnit, stepIdx, currentUnit, sim, initTutorialUnit, unitIdx]);

  // 點擊步驟圓點快速重播至指定步驟
  const handleJumpToStep = useCallback(
    (targetStepIdx: number) => {
      if (targetStepIdx === stepIdx && phase === 'AWAIT_ACTION') return;
      const unit = currentUnit;
      const targetStep = unit.steps[targetStepIdx];
      if (!targetStep) return;

      sim.resetMachine({ restartRun: true, paused: targetStep.autoPauseBeforeAction });
      if (unit.setupActions) {
        for (const act of unit.setupActions) {
          sim.dispatchAction(act.action, act.target, act.value);
          if (act.advanceMs && act.advanceMs > 0) {
            sim.fastForwardMs(act.advanceMs);
          }
        }
      }

      if (targetStep.id === 'u4-s3-th3-trip') {
        // 單元 4 步驟 3 直接預熱為三台全速運轉等待點擊 TH3
        setStepIdx(targetStepIdx);
        setPhase(targetStep.autoPauseBeforeAction ? 'AWAIT_ACTION' : 'OBSERVING');
        setShowFullRubric(false);
        return;
      }

      for (let i = 0; i < targetStepIdx; i += 1) {
        const prev = unit.steps[i]!;
        for (const act of prev.autoDemoActions) {
          sim.dispatchAction(act.action, act.target, act.value);
          if (act.advanceMs && act.advanceMs > 0) {
            sim.fastForwardMs(act.advanceMs);
          }
        }
        if (prev.fastForwardMs) {
          let waited = 0;
          while (waited < prev.fastForwardMs) {
            const res = sim.fastForwardMs(100);
            waited += 100;
            if (prev.isCompleted(res.plantSnapshot, res.plcMemory)) break;
          }
        }
      }

      setStepIdx(targetStepIdx);
      setPhase(targetStep.autoPauseBeforeAction ? 'AWAIT_ACTION' : 'OBSERVING');
      setShowFullRubric(false);
    },
    [currentUnit, stepIdx, phase, sim],
  );

  const toggleRubricExpand = (caseId: string) => {
    setExpandedRubricIds((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) next.delete(caseId);
      else next.add(caseId);
      return next;
    });
  };

  const highlightedTarget =
    mode === 'tutorial' && phase === 'AWAIT_ACTION'
      ? currentStep.targetControl
      : null;

  const highlightHint =
    mode === 'tutorial' && phase === 'AWAIT_ACTION'
      ? currentStep.highlightHint ?? null
      : null;

  // 若處於較小視口，自動將發光目標按鈕平滑捲入可視區
  const plantWrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!highlightedTarget || !plantWrapRef.current) return;
    const raf = window.requestAnimationFrame(() => {
      const targetEl = plantWrapRef.current?.querySelector(
        '.hw-guide-target-ring, .is-guide-target',
      );
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [highlightedTarget, unitIdx, stepIdx]);

  const totalSecondaryWeight = useMemo(
    () => rubricItems.reduce((acc, it) => acc + it.secondaryWeight, 0),
    [rubricItems],
  );
  const totalPrimaryChecks = useMemo(
    () => rubricItems.reduce((acc, it) => acc + it.primaryChecksCount, 0),
    [rubricItems],
  );

  // 右側單步聚焦列與即時高亮進行中子列
  const focusedRows = useMemo(() => {
    if (showFullRubric) {
      return currentRubric.rows.map((row, idx) => ({ row, idx }));
    }
    return currentStep.rubricRowIndices
      .map((idx) => ({ row: currentRubric.rows[idx], idx }))
      .filter((entry): entry is { row: (typeof currentRubric.rows)[number]; idx: number } => entry.row !== undefined);
  }, [showFullRubric, currentRubric, currentStep]);

  const activeRubricRowIdx = useMemo(() => {
    if (mode !== 'tutorial' || phase === 'AWAIT_ACTION') return null;
    if (currentStep.getActiveRubricRowIndex) {
      return currentStep.getActiveRubricRowIndex(sim.plantSnapshot, sim.plcMemory);
    }
    return currentStep.rubricRowIndices[0] ?? null;
  }, [mode, phase, currentStep, sim.plantSnapshot, sim.plcMemory]);

  const hasHiddenRubricRows = currentRubric.rows.length > currentStep.rubricRowIndices.length;

  return (
    <main className="workbench-layout stage-0-guide-layout">
      {/* === 左側主區：精簡雙層頂部 ＋ 滿幅大輸送帶與 1:1 盤面 ＋ 完整單列計時條 === */}
      <section className="action-guide-main">
        {/* 第 1 層精簡整合列：模式切換 ＋ 5 單元單行標籤 ＋ 模擬控制 */}
        <div className="guide-topbar is-unified">
          <div className="guide-mode-switch" role="tablist" aria-label="動作導覽模式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'tutorial'}
              className={`guide-mode-btn ${mode === 'tutorial' ? 'is-active' : ''}`}
              onClick={() => handleSwitchMode('tutorial')}
            >
              <IconCompass size={15} /> 互動教學
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'free'}
              className={`guide-mode-btn ${mode === 'free' ? 'is-active' : ''}`}
              onClick={() => handleSwitchMode('free')}
            >
              <IconBook2 size={15} /> 自由操作
            </button>
          </div>

          {mode === 'tutorial' && (
            <div className="guide-unit-tabs" role="tablist" aria-label="五大互動教學單元">
              {tutorialUnits.map((unit, idx) => (
                <button
                  key={unit.id}
                  type="button"
                  role="tab"
                  aria-selected={unitIdx === idx}
                  className={`guide-unit-tab ${unitIdx === idx ? 'is-active' : ''}`}
                  onClick={() => initTutorialUnit(idx)}
                  title={`單元 ${unit.unitNumber}：${unit.title}（項次 ${unit.rubricIds.join('·')}）`}
                >
                  {unit.shortTitle}
                </button>
              ))}
            </div>
          )}

          <div className="guide-sim-controls">
            <button
              type="button"
              className={sim.isPaused ? 'btn-resume-sim' : 'btn-pause-sim'}
              onClick={sim.togglePause}
              title="暫停／繼續定格（快捷鍵 Space）"
            >
              {sim.isPaused ? <IconPlayerPlay size={14} /> : <IconPlayerPause size={14} />}
              {sim.isPaused ? '繼續' : '暫停'}
            </button>

            <div className="guide-speed-group" role="group" aria-label="模擬倍速">
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={`guide-speed-btn ${sim.speedMultiplier === sp ? 'is-active' : ''}`}
                  onClick={() => sim.setSpeedMultiplier(sp)}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                mode === 'tutorial'
                  ? initTutorialUnit(unitIdx)
                  : sim.resetMachine({ restartRun: true, paused: false })
              }
              title="重置機台狀態"
            >
              <IconRotateClockwise size={14} /> 重置
            </button>
          </div>
        </div>

        {/* 第 2 層：醒目大字單步引導橫幅 */}
        {mode === 'tutorial' && (
          <div className={`guide-prompt-banner phase-${phase.toLowerCase()}`} role="status">
            <div className="guide-prompt-left">
              <div className="guide-prompt-head">
                <span className="guide-step-chip">
                  步驟 {stepIdx + 1}/{currentUnit.steps.length}
                </span>
                <strong>{currentStep.title}</strong>
                {phase === 'AWAIT_ACTION' && (
                  <span className="guide-state-tag is-await">請操作發光元件</span>
                )}
                {phase === 'OBSERVING' && (
                  <span className="guide-state-tag is-obs">▶ 運轉觀察中</span>
                )}
                {phase === 'STEP_DONE' && (
                  <span className="guide-state-tag is-done">✓ 已完成觀察</span>
                )}
              </div>
              <p className="guide-prompt-body">
                {phase === 'AWAIT_ACTION' ? currentStep.actionPrompt : currentStep.observePrompt}
              </p>
            </div>

            <div className="guide-prompt-actions">
              {phase === 'AWAIT_ACTION' && (
                <button
                  type="button"
                  className="btn-guide-demo"
                  onClick={handleAutoDemo}
                  title="系統自動操作這一步並開始運轉"
                >
                  <IconSparkles size={15} /> 自動演示
                </button>
              )}

              {phase === 'OBSERVING' && currentStep.fastForwardMs !== undefined && (
                <button
                  type="button"
                  className="btn-guide-ff"
                  onClick={handleFastForwardStep}
                  title="以固定 20ms 步長精準快轉至本段完成"
                >
                  <IconPlayerSkipForward size={15} /> 快轉完成
                </button>
              )}

              {phase === 'STEP_DONE' && (!isLastStepInUnit || !isLastUnit) && (
                <button
                  type="button"
                  className="btn-guide-next"
                  onClick={handleGoNextStep}
                >
                  {isLastStepInUnit ? '下一單元' : '進入下一步'}
                  <IconPlayerTrackNext size={15} />
                </button>
              )}

              {phase === 'STEP_DONE' && isLastStepInUnit && isLastUnit && (
                <button
                  type="button"
                  className="btn-guide-next"
                  onClick={onGoToStage1}
                >
                  前往關卡 1 實作 <IconChevronRight size={15} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* 滿幅機台動畫 ＋ 1:1 控制箱門板與無裁切 DIN 鋁軌 */}
        <div ref={plantWrapRef} className="guide-plant-wrap">
          {questionUi.hasHmi &&
          questionUi.goldenHmi &&
          'pumps' in sim.plantSnapshot ? (
            <Q2PlantPanel
              snapshot={sim.plantSnapshot}
              hmiConfig={questionUi.goldenHmi}
              hmiSnapshot={sim.hmiSnapshot}
              hmiPowered={sim.hmiPowered}
              isRunning={sim.isRunning}
              isPaused={sim.isPaused}
              highlightedTarget={highlightedTarget}
              highlightHint={highlightHint}
              minMomentaryPulseMs={160}
              buzzerSoundEnabled={sim.buzzerSoundEnabled}
              onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
              onAction={handlePanelAction}
            />
          ) : 'motors' in sim.plantSnapshot ? (
            <PlantPanel
              snapshot={sim.plantSnapshot}
              isRunning={sim.isRunning}
              isPaused={sim.isPaused}
              highlightedTarget={highlightedTarget as GuideControlTarget | null}
              highlightHint={highlightHint}
              minMomentaryPulseMs={160}
              buzzerSoundEnabled={sim.buzzerSoundEnabled}
              onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
              onAction={handlePanelAction}
            />
          ) : null}
        </div>

        {/* Phase 3.5：由題目設定檔 watchDevices 動態驅動之底部軟元件監看條 */}
        <DeviceWatchBar
          devices={questionUi.watchDevices}
          plcMemory={sim.plcMemory}
          title={questionUi.hasHmi ? '關鍵計數／計時：' : '積算計時：'}
        />
      </section>

      {/* === 右側知識欄：單步聚焦評分表 ＋ 直接呈現工廠實務設計原因 === */}
      <aside className="action-guide-sidebar">
        {mode === 'tutorial' ? (
          <>
            {/* 步驟導覽列 */}
            <div className="guide-step-nav">
              <button
                type="button"
                className="btn-mini"
                disabled={stepIdx === 0}
                onClick={() => handleJumpToStep(stepIdx - 1)}
              >
                <IconChevronLeft size={14} /> 上一步
              </button>
              <div className="guide-step-dots">
                {currentUnit.steps.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`guide-step-dot ${idx === stepIdx ? 'is-cur' : ''} ${idx < stepIdx ? 'is-past' : ''}`}
                    onClick={() => handleJumpToStep(idx)}
                    title={`步驟 ${idx + 1}：${st.title}`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn-mini"
                disabled={isLastStepInUnit && isLastUnit}
                onClick={handleGoNextStep}
              >
                下一步 <IconChevronRight size={14} />
              </button>
            </div>

            {/* 單步聚焦官方評分卡 */}
            <section className="guide-card rubric-card">
              <header className="guide-card-header">
                <span className="guide-card-kicker">
                  官方評分表 · 項次 {currentRubric.caseId}
                </span>
                <h3>{currentStep.rubricStepLabel}</h3>
              </header>

              {/* 精簡大字雙軌權重 */}
              <div className="rubric-tier-strip">
                <div className="rubric-tier-pill is-primary">
                  <span>主要功能（0 容錯）</span>
                  <strong>本項 {currentRubric.primaryChecksCount} 點</strong>
                </div>
                <div className="rubric-tier-pill is-secondary">
                  <span>次要功能（容許 ≤ 13）</span>
                  <strong>
                    本項 {currentRubric.secondaryWeight} / {totalSecondaryWeight} 項
                  </strong>
                </div>
              </div>

              {/* 單步聚焦表列（預設僅顯示當前 1～3 列，進行中子列即時高亮） */}
              <div className="rubric-step-cards">
                {focusedRows.map(({ row, idx }) => {
                  const isActiveRow = activeRubricRowIdx === idx;
                  return (
                    <div
                      key={`${currentRubric.caseId}-row-${idx}`}
                      className={`rubric-focus-row ${isActiveRow ? 'is-live-row' : ''}`}
                    >
                      <div className="rubric-focus-head">
                        <span className="rubric-row-ord">順序 {row.order}</span>
                        {row.timing !== '—' && (
                          <span className="rubric-row-time">⏱ {row.timing}</span>
                        )}
                        {isActiveRow && <span className="rubric-live-dot">進行中</span>}
                      </div>
                      <div className="rubric-focus-op">{row.operation}</div>
                      <div className="rubric-focus-grid">
                        <div>
                          <span className="rf-lbl">主要馬達</span>
                          <strong className="rf-motor">{row.primaryMotors}</strong>
                        </div>
                        <div>
                          <span className="rf-lbl">恆亮 ON</span>
                          <strong className="rf-on">{row.steadyOn}</strong>
                        </div>
                        <div>
                          <span className="rf-lbl">1Hz 閃爍 / 斷續</span>
                          <strong className="rf-flash">{row.flashing}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasHiddenRubricRows && (
                <button
                  type="button"
                  className="btn-rubric-toggle"
                  onClick={() => setShowFullRubric((v) => !v)}
                >
                  {showFullRubric ? (
                    <>
                      <IconChevronUp size={15} /> 收合為僅看目前步驟
                    </>
                  ) : (
                    <>
                      <IconChevronDown size={15} /> 檢視本項完整評分表（共 {currentRubric.rows.length} 列）
                    </>
                  )}
                </button>
              )}

              {/* 紅線缺點提示（僅於觸及 §4 規則之步驟顯示） */}
              {currentStep.otherDefectWarning && (
                <div className="rubric-defect-alert" role="note">
                  <div className="rubric-defect-head">
                    <IconAlertTriangle size={15} />
                    <strong>考場扣分紅線（二、其他部分）</strong>
                  </div>
                  <p>{currentStep.otherDefectWarning}</p>
                </div>
              )}
            </section>

            {/* 工廠實務「為什麼這樣設計？」直接呈現資訊卡（免點選、大字清爽） */}
            <section className="guide-card factory-why-card">
              <header className="factory-why-header">
                <IconBulb size={18} className="quiz-bulb-icon" />
                <div>
                  <span className="factory-why-kicker">工廠實務：為什麼這樣設計？</span>
                  <h3>{currentStep.factoryWhy.headline}</h3>
                </div>
              </header>
              <p className="factory-why-body">{currentStep.factoryWhy.reason}</p>
            </section>
          </>
        ) : (
          /* === 自由操作模式右側：11 大項官方評分總覽 ＋ 4 條紅線規定 === */
          <>
            <section className="guide-card free-summary-card">
              <header className="guide-card-header">
                <span className="guide-card-kicker">自由操作 · 按 Space 隨時暫停定格</span>
                <h3>{questionUi.shortTitle} · {rubricItems.length} 大項評分總覽</h3>
              </header>
              <div className="rubric-tier-strip">
                <div className="rubric-tier-pill is-primary">
                  <span>主要功能（0 容錯）</span>
                  <strong>{totalPrimaryChecks} 點</strong>
                </div>
                <div className="rubric-tier-pill is-secondary">
                  <span>次要功能</span>
                  <strong>{totalSecondaryWeight} 項</strong>
                </div>
              </div>
            </section>

            <section className="guide-card">
              <button
                type="button"
                className="rubric-accordion-head is-defect-head"
                onClick={() => setOtherDefectsOpen((v) => !v)}
              >
                <span className="rubric-acc-left">
                  <IconAlertTriangle size={15} />
                  <strong>二、其他部分（重大／主要缺點紅線 · 4 條）</strong>
                </span>
                {otherDefectsOpen ? <IconChevronUp size={15} /> : <IconChevronDown size={15} />}
              </button>
              {otherDefectsOpen && (
                <div className="other-defects-list">
                  {otherDefectRules.map((rule) => (
                    <div key={rule.code} className="other-defect-item">
                      <div className="other-defect-meta">
                        <span className="defect-code">{rule.code}</span>
                        <span
                          className={`defect-sev ${rule.severity.includes('重大') ? 'is-crit' : 'is-major'}`}
                        >
                          {rule.severity}
                        </span>
                      </div>
                      <p>{rule.clause}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="rubric-master-list">
              {rubricItems.map((item) => {
                const isOpen = expandedRubricIds.has(item.caseId);
                return (
                  <section key={item.caseId} className="guide-card rubric-acc-card">
                    <button
                      type="button"
                      className="rubric-accordion-head"
                      onClick={() => toggleRubricExpand(item.caseId)}
                    >
                      <span className="rubric-acc-left">
                        <span className="rubric-case-badge">{item.caseId}</span>
                        <span className="rubric-acc-title">{item.title}</span>
                      </span>
                      <span className="rubric-acc-right">
                        <span className="rubric-weight-tag">
                          次 {item.secondaryWeight}/65
                        </span>
                        {isOpen ? <IconChevronUp size={15} /> : <IconChevronDown size={15} />}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="rubric-acc-body">
                        {item.otherDefectClause && (
                          <div className="rubric-defect-alert is-compact">
                            <IconAlertTriangle size={14} />
                            <span>{item.otherDefectClause}</span>
                          </div>
                        )}
                        <div className="rubric-step-cards">
                          {item.rows.map((row, idx) => (
                            <div key={`${item.caseId}-m-${idx}`} className="rubric-focus-row">
                              <div className="rubric-focus-head">
                                <span className="rubric-row-ord">順序 {row.order}</span>
                                {row.timing !== '—' && (
                                  <span className="rubric-row-time">⏱ {row.timing}</span>
                                )}
                              </div>
                              <div className="rubric-focus-op">{row.operation}</div>
                              <div className="rubric-focus-grid">
                                <div>
                                  <span className="rf-lbl">主要馬達</span>
                                  <strong className="rf-motor">{row.primaryMotors}</strong>
                                </div>
                                <div>
                                  <span className="rf-lbl">恆亮 ON</span>
                                  <strong className="rf-on">{row.steadyOn}</strong>
                                </div>
                                <div>
                                  <span className="rf-lbl">閃爍</span>
                                  <strong className="rf-flash">{row.flashing}</strong>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </aside>
    </main>
  );
}
