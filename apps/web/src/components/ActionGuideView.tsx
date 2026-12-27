import type { PhysicalActionType } from '@laddernet/core-plant';
import { q1GoldenLadderStl, q1GoldenNetlist } from '@laddernet/questions';
import {
  IconAlertTriangle,
  IconBook2,
  IconBulb,
  IconCheck,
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
  IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Q1_OFFICIAL_RUBRIC_ITEMS,
  Q1_OTHER_DEFECT_RULES,
  Q1_RUBRIC_BY_ID,
  Q1_TUTORIAL_UNITS,
  type RubricCaseId,
  type TutorialUnitSpec,
} from '../data/q1ActionGuideData.js';
import {
  useSimulationLoop,
  type SimSpeedMultiplier,
} from '../hooks/useSimulationLoop.js';
import { PlantPanel } from './PlantPanel.js';

type GuideMode = 'tutorial' | 'free';
type StepPhase = 'AWAIT_ACTION' | 'OBSERVING' | 'STEP_DONE';

interface ActionGuideViewProps {
  onGoToStage1: () => void;
}

const RETENTIVE_TIMERS = [
  { id: 'T250', index: 250, label: 'M1→M2', presetSec: 5.0 },
  { id: 'T251', index: 251, label: 'M2→M3', presetSec: 10.0 },
  { id: 'T252', index: 252, label: '清M1', presetSec: 5.0 },
  { id: 'T253', index: 253, label: '清M2', presetSec: 10.0 },
  { id: 'T254', index: 254, label: '清M3', presetSec: 5.0 },
] as const;

const SPEEDS: readonly SimSpeedMultiplier[] = [1, 2, 4];

/**
 * 獨立模式「0 題目動作導覽與工廠實務教學」：
 * - 內建完全獨立的黃金沙盒（q1GoldenNetlist + q1GoldenLadderStl），絕不影響關卡 1～3 使用者作業。
 * - 提供「互動教學（5 單元自動暫停引導＋目標發光框選＋官方評分表＋工廠實務問答）」
 *   與「自由操作（無限自由把玩＋隨時暫停定格＋11 大項官方評分總覽）」雙模式。
 * - 卸載離開 Stage 0、切換單元、重置或暫停時一律立刻停止沙盒與靜音蜂鳴器。
 */
export function ActionGuideView({ onGoToStage1 }: ActionGuideViewProps) {
  const sim = useSimulationLoop(q1GoldenNetlist, q1GoldenLadderStl, {
    autoStart: false,
  });

  const [mode, setMode] = useState<GuideMode>('tutorial');
  const [unitIdx, setUnitIdx] = useState<number>(0);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [phase, setPhase] = useState<StepPhase>('AWAIT_ACTION');

  // 互動教學右側「工廠實務為什麼？」作答狀態
  const [quizSelectedIdx, setQuizSelectedIdx] = useState<number | null>(null);
  const [quizRevealed, setQuizRevealed] = useState<boolean>(false);

  // 自由模式展開檢視之官方評分表項次
  const [expandedRubricIds, setExpandedRubricIds] = useState<Set<RubricCaseId>>(
    () => new Set<RubricCaseId>(['壹', '貳']),
  );
  const [otherDefectsOpen, setOtherDefectsOpen] = useState<boolean>(true);

  const currentUnit: TutorialUnitSpec =
    Q1_TUTORIAL_UNITS[unitIdx] ?? Q1_TUTORIAL_UNITS[0]!;
  const currentStep = currentUnit.steps[stepIdx] ?? currentUnit.steps[0]!;
  const currentRubric = Q1_RUBRIC_BY_ID[currentStep.rubricCaseId];

  const isLastStepInUnit = stepIdx >= currentUnit.steps.length - 1;
  const isLastUnit = unitIdx >= Q1_TUTORIAL_UNITS.length - 1;

  // 啟動並初始化指定互動教學單元（重置機台 → 20ms 步長預熱 → 依步驟規則自動暫停定格）
  const initTutorialUnit = useCallback(
    (targetUnitIdx: number) => {
      const unit = Q1_TUTORIAL_UNITS[targetUnitIdx] ?? Q1_TUTORIAL_UNITS[0]!;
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
      setQuizSelectedIdx(null);
      setQuizRevealed(false);
    },
    [sim],
  );

  // 首次掛載：初始化單元一（送電與性能測試）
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

  // 監看 OBSERVING 階段：條件一達成立刻自動暫停定格（避免計時器與輸送帶跑過頭）
  useEffect(() => {
    if (mode !== 'tutorial' || phase !== 'OBSERVING') return;
    if (currentStep.isCompleted(sim.plantSnapshot, sim.plcMemory)) {
      sim.pauseRun();
      setPhase('STEP_DONE');
    }
  }, [mode, phase, currentStep, sim.plantSnapshot, sim.plcMemory, sim]);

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

  // 攔截控制箱盤面操作：處於 AWAIT_ACTION 且點中目標按鈕時立即解除暫停並轉入 OBSERVING
  const handlePanelAction = useCallback(
    (action: PhysicalActionType, target: string, value?: string | boolean) => {
      if (mode === 'tutorial' && phase === 'AWAIT_ACTION') {
        const matched =
          currentStep.isActionTriggered?.(action, target, value) ??
          (currentStep.targetControl !== null &&
            target === currentStep.targetControl.split('_')[0]);

        sim.dispatchAction(action, target, value);

        if (matched) {
          sim.resumeRun();
          // 同步推進 1 個 20ms 掃描週期讓燈號／電壓表立即響應無延遲
          const immediate = sim.fastForwardMs(20);
          if (currentStep.isCompleted(immediate.plantSnapshot, immediate.plcMemory)) {
            sim.pauseRun();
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

  // 「自動演示這一步」：以固定 20ms 子步長執行預設動作序列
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

    if (currentStep.isCompleted(latestSnap, latestMem)) {
      sim.pauseRun();
      setPhase('STEP_DONE');
    } else {
      sim.resumeRun();
      setPhase('OBSERVING');
    }
  }, [mode, currentStep, sim]);

  // 「快轉至本段完成」：以 100ms 切片（內含 5 個固定 20ms 子步長）快轉，達標立刻定格不超時
  const handleFastForwardStep = useCallback(() => {
    if (mode !== 'tutorial' || !currentStep.fastForwardMs) return;
    // 若瞬間點擊後自復按鈕仍在 160ms 保底按下期，先安全推進並釋放按鈕再快轉
    if (sim.plantSnapshot.controls.pb2Pressed) {
      sim.fastForwardMs(160);
      sim.dispatchAction('RELEASE', 'PB2');
    }
    if (sim.plantSnapshot.controls.pb1Pressed) {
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

    if (done) {
      sim.pauseRun();
      setPhase('STEP_DONE');
    }
  }, [mode, currentStep, sim]);

  // 切換至本單元內下一步或下一單元
  const handleGoNextStep = useCallback(() => {
    if (!isLastStepInUnit) {
      const nextIdx = stepIdx + 1;
      const nextStep = currentUnit.steps[nextIdx]!;
      setStepIdx(nextIdx);
      setQuizSelectedIdx(null);
      setQuizRevealed(false);
      if (nextStep.autoPauseBeforeAction) {
        sim.pauseRun();
        setPhase('AWAIT_ACTION');
      } else {
        sim.resumeRun();
        setPhase('OBSERVING');
      }
    } else if (!isLastUnit) {
      initTutorialUnit(unitIdx + 1);
    }
  }, [isLastStepInUnit, isLastUnit, stepIdx, currentUnit, sim, initTutorialUnit, unitIdx]);

  // 重播目前單元至指定步驟（重跑前置步驟自動演示，保證狀態完全一致）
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
      // 快速重播前導步驟至完成狀態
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
      setQuizSelectedIdx(null);
      setQuizRevealed(false);
    },
    [currentUnit, stepIdx, phase, sim],
  );

  const toggleRubricExpand = (caseId: RubricCaseId) => {
    setExpandedRubricIds((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) next.delete(caseId);
      else next.add(caseId);
      return next;
    });
  };

  // 即時積算計時器 T250–T254 讀數
  const timerReadouts = useMemo(() => {
    const timers = sim.plcMemory?.T ?? {};
    return RETENTIVE_TIMERS.map((meta) => {
      const tState = timers[meta.index];
      const accMs = tState?.accMs ?? 0;
      const curSec = (accMs / 1000).toFixed(1);
      const active = tState?.en === true;
      const done = tState?.done === true;
      const retained = !active && accMs > 0 && !done;
      return {
        ...meta,
        curSec,
        active,
        done,
        retained,
      };
    });
  }, [sim.plcMemory]);

  const highlightedTarget =
    mode === 'tutorial' && phase === 'AWAIT_ACTION'
      ? currentStep.targetControl
      : null;

  const highlightHint =
    mode === 'tutorial' && phase === 'AWAIT_ACTION'
      ? currentStep.highlightHint ?? null
      : null;

  // 若處於較小視口，自動將發光框選的目標按鈕捲動至可視範圍內
  const plantWrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!highlightedTarget || !plantWrapRef.current) return;
    const raf = window.requestAnimationFrame(() => {
      const targetEl = plantWrapRef.current?.querySelector('.hw-guide-target-ring');
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [highlightedTarget, unitIdx, stepIdx]);

  const totalSecondaryWeight = useMemo(
    () => Q1_OFFICIAL_RUBRIC_ITEMS.reduce((acc, it) => acc + it.secondaryWeight, 0),
    [],
  );

  return (
    <main className="workbench-layout stage-0-guide-layout">
      {/* === 左側主區：模式與單元列 ＋ 步驟浮動引導條 ＋ 1:1 黃金操作盤 ＋ T250–T254 即時條 === */}
      <section className="action-guide-main">
        {/* 頂部導覽工具列 */}
        <div className="guide-topbar">
          <div className="guide-mode-switch" role="tablist" aria-label="動作導覽模式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'tutorial'}
              className={`guide-mode-btn ${mode === 'tutorial' ? 'is-active' : ''}`}
              onClick={() => handleSwitchMode('tutorial')}
            >
              <IconCompass size={14} /> 互動教學（步驟引導）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'free'}
              className={`guide-mode-btn ${mode === 'free' ? 'is-active' : ''}`}
              onClick={() => handleSwitchMode('free')}
            >
              <IconBook2 size={14} /> 自由操作（含 11 大項總覽）
            </button>
          </div>

          <div className="guide-sim-controls">
            <span className="guide-sandbox-badge" title="此模式使用官方黃金接線與步進示範程式獨立運行，絕不覆蓋關卡 1～3 你的作業">
              獨立黃金沙盒
            </span>

            {/* 暫停 / 繼續定格鈕 */}
            <button
              type="button"
              className={sim.isPaused ? 'btn-resume-sim' : 'btn-pause-sim'}
              onClick={sim.togglePause}
              title="暫停／繼續定格觀察（快捷鍵 Space）"
            >
              {sim.isPaused ? <IconPlayerPlay size={14} /> : <IconPlayerPause size={14} />}
              {sim.isPaused ? '繼續模擬' : '暫停定格'}
              <kbd className="inline-kbd">Space</kbd>
            </button>

            {/* 1x / 2x / 4x 播放速度 */}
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
            >
              <IconRotateClockwise size={14} /> 重置機台
            </button>
          </div>
        </div>

        {/* 互動教學 5 單元選擇條 */}
        {mode === 'tutorial' && (
          <div className="guide-unit-bar" role="tablist" aria-label="五大互動教學單元">
            {Q1_TUTORIAL_UNITS.map((unit, idx) => (
              <button
                key={unit.id}
                type="button"
                role="tab"
                aria-selected={unitIdx === idx}
                className={`guide-unit-pill ${unitIdx === idx ? 'is-active' : ''}`}
                onClick={() => initTutorialUnit(idx)}
              >
                <span className="unit-pill-num">單元 {unit.unitNumber}</span>
                <span className="unit-pill-title">{unit.title}</span>
                <span className="unit-pill-rubric">{unit.rubricIds.join('·')}</span>
              </button>
            ))}
          </div>
        )}

        {/* 互動教學浮動引導橫幅（AWAIT_ACTION 自動暫停框選 / OBSERVING 觀察快轉 / STEP_DONE 完成定格） */}
        {mode === 'tutorial' && (
          <div className={`guide-prompt-banner phase-${phase.toLowerCase()}`} role="status">
            <div className="guide-prompt-left">
              <div className="guide-prompt-head">
                <span className="guide-step-chip">
                  單元 {currentUnit.unitNumber} · 步驟 {stepIdx + 1}/{currentUnit.steps.length}
                </span>
                <strong>{currentStep.title}</strong>
                {phase === 'AWAIT_ACTION' && (
                  <span className="guide-state-tag is-await">⏸ 已自動暫停定格 · 請操作發光元件</span>
                )}
                {phase === 'OBSERVING' && (
                  <span className="guide-state-tag is-obs">▶ 觀察動態運轉中…</span>
                )}
                {phase === 'STEP_DONE' && (
                  <span className="guide-state-tag is-done">✓ 本步驟達成（已自動定格）</span>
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
                  title="系統自動替您操作這一步的按鈕並推進機台"
                >
                  <IconSparkles size={14} /> 自動演示這一步
                </button>
              )}

              {phase === 'OBSERVING' && currentStep.fastForwardMs !== undefined && (
                <button
                  type="button"
                  className="btn-guide-ff"
                  onClick={handleFastForwardStep}
                  title="以固定 20ms 步長精準快轉至本段計時完成並定格"
                >
                  <IconPlayerSkipForward size={14} /> 快轉至本段完成
                </button>
              )}

              {phase === 'STEP_DONE' && (!isLastStepInUnit || !isLastUnit) && (
                <button
                  type="button"
                  className="btn-guide-next"
                  onClick={handleGoNextStep}
                >
                  {isLastStepInUnit ? '前往下一單元' : '進入下一步'}
                  <IconPlayerTrackNext size={14} />
                </button>
              )}

              {phase === 'STEP_DONE' && isLastStepInUnit && isLastUnit && (
                <button
                  type="button"
                  className="btn-guide-next"
                  onClick={onGoToStage1}
                >
                  全部導覽完成 · 前往關卡 1 實作 <IconChevronRight size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* 1:1 擬真機台操作盤與三段輸送帶動畫 */}
        <div ref={plantWrapRef} className="guide-plant-wrap">
          <PlantPanel
            snapshot={sim.plantSnapshot}
            isRunning={sim.isRunning}
            isPaused={sim.isPaused}
            onTogglePause={sim.togglePause}
            highlightedTarget={highlightedTarget}
            highlightHint={highlightHint}
            minMomentaryPulseMs={160}
            buzzerSoundEnabled={sim.buzzerSoundEnabled}
            onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
            onAction={handlePanelAction}
          />
        </div>

        {/* 底部即時積算計時器 T250–T254 狀態條（直觀呈現斷電保持與剩餘計時） */}
        <div className="guide-timer-strip" aria-label="三菱積算計時器即時讀數">
          <span className="timer-strip-title">積算計時器即時監看：</span>
          {timerReadouts.map((t) => (
            <div
              key={t.id}
              className={`guide-timer-pill ${t.active ? 'is-counting' : ''} ${t.done ? 'is-done' : ''} ${t.retained ? 'is-retained' : ''}`}
              title={`${t.id}（${t.label}，設定 ${t.presetSec.toFixed(1)}s）`}
            >
              <strong>{t.id}</strong>
              <span className="t-lbl">{t.label}</span>
              <span className="t-val">
                {t.curSec}/{t.presetSec.toFixed(0)}s
              </span>
              {t.retained && <span className="t-hold-tag">保持</span>}
            </div>
          ))}
        </div>
      </section>

      {/* === 右側知識欄：官方評分表對應卡片 ＋ 工廠實務「為什麼？」互動問答（或自由模式 11 大項總覽） === */}
      <aside className="action-guide-sidebar">
        {mode === 'tutorial' ? (
          <>
            {/* 步驟進度小列 */}
            <div className="guide-step-nav">
              <button
                type="button"
                className="btn-mini"
                disabled={stepIdx === 0}
                onClick={() => handleJumpToStep(stepIdx - 1)}
              >
                <IconChevronLeft size={13} /> 上一步
              </button>
              <div className="guide-step-dots">
                {currentUnit.steps.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`guide-step-dot ${idx === stepIdx ? 'is-cur' : ''} ${idx < stepIdx ? 'is-past' : ''}`}
                    onClick={() => handleJumpToStep(idx)}
                    title={`跳至步驟 ${idx + 1}：${st.title}`}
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
                下一步 <IconChevronRight size={13} />
              </button>
            </div>

            {/* 官方評分表對應卡片 */}
            <section className="guide-card rubric-card">
              <header className="guide-card-header">
                <span className="guide-card-kicker">官方術科評分表對照（01300-10802101）</span>
                <h3>{currentStep.rubricStepLabel}</h3>
                <p className="rubric-case-title">
                  項次 {currentRubric.caseId}：{currentRubric.title}
                </p>
              </header>

              {/* 雙軌配分權重標示 */}
              <div className="rubric-tier-strip">
                <div className="rubric-tier-pill is-primary">
                  <span>主要功能（馬達／安全）</span>
                  <strong>本項 {currentRubric.primaryChecksCount} 點 · 0 容錯</strong>
                </div>
                <div className="rubric-tier-pill is-secondary">
                  <span>次要功能（燈號／蜂鳴）</span>
                  <strong>
                    本項 {currentRubric.secondaryWeight} / {totalSecondaryWeight} 項（容許 ≤ 13）
                  </strong>
                </div>
              </div>

              {/* 對應官方「二、其他部分（重大／主要缺點）」紅線提醒 */}
              {(currentStep.otherDefectWarning ?? currentRubric.otherDefectClause) && (
                <div className="rubric-defect-alert" role="note">
                  <div className="rubric-defect-head">
                    <IconAlertTriangle size={14} />
                    <strong>官方評分表「二、其他部分」重大／主要缺點紅線</strong>
                  </div>
                  <p>{currentStep.otherDefectWarning ?? currentRubric.otherDefectClause}</p>
                </div>
              )}

              {/* 5 欄官方完整表列 */}
              <div className="rubric-table-wrap">
                <table className="rubric-official-table">
                  <thead>
                    <tr>
                      <th>序</th>
                      <th>操作方式</th>
                      <th>恆亮 ON</th>
                      <th>1Hz 閃爍</th>
                      <th>主要元件</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentRubric.rows.map((row, idx) => (
                      <tr key={`${currentRubric.caseId}-${idx}`}>
                        <td className="col-ord">{row.order}</td>
                        <td>
                          <div>{row.operation}</div>
                          {row.timing !== '—' && (
                            <span className="col-timing">⏱ {row.timing}</span>
                          )}
                        </td>
                        <td className="col-on">{row.steadyOn}</td>
                        <td className="col-flash">{row.flashing}</td>
                        <td className="col-motor">{row.primaryMotors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 工廠實務「為什麼這樣做？」互動思考問答卡 */}
            <section className="guide-card quiz-card">
              <header className="guide-card-header quiz-header">
                <div className="quiz-title-row">
                  <IconBulb size={16} className="quiz-bulb-icon" />
                  <h3>工廠實務：為什麼要這樣設計？</h3>
                </div>
                {!quizRevealed && (
                  <button
                    type="button"
                    className="btn-quiz-reveal"
                    onClick={() => setQuizRevealed(true)}
                  >
                    直接看解析
                  </button>
                )}
              </header>

              <p className="quiz-question">{currentStep.factoryQuiz.question}</p>

              <div className="quiz-options">
                {currentStep.factoryQuiz.options.map((opt, idx) => {
                  const isCorrect = idx === currentStep.factoryQuiz.correctIndex;
                  const isPicked = quizSelectedIdx === idx;
                  const showState = quizRevealed || quizSelectedIdx !== null;
                  let cls = 'quiz-opt-btn';
                  if (showState && isCorrect) cls += ' is-correct';
                  else if (showState && isPicked && !isCorrect) cls += ' is-wrong';
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={cls}
                      onClick={() => {
                        setQuizSelectedIdx(idx);
                        setQuizRevealed(true);
                      }}
                    >
                      <span className="quiz-opt-letter">
                        {showState && isCorrect ? (
                          <IconCheck size={12} />
                        ) : showState && isPicked && !isCorrect ? (
                          <IconX size={12} />
                        ) : (
                          String.fromCharCode(65 + idx)
                        )}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {quizRevealed && (
                <div className="quiz-explanation">
                  <strong>
                    {quizSelectedIdx === currentStep.factoryQuiz.correctIndex
                      ? '✓ 答對了！實務解析：'
                      : '💡 工廠實務解析：'}
                  </strong>
                  <p>{currentStep.factoryQuiz.explanation}</p>
                </div>
              )}
            </section>
          </>
        ) : (
          /* === 自由操作模式右側：即時系統摘要 ＋ 11 大項官方評分總覽 ＋ §4 重大／主要缺點總表 === */
          <>
            <section className="guide-card free-summary-card">
              <header className="guide-card-header">
                <span className="guide-card-kicker">自由操作模式 · 隨時按 Space 定格觀察</span>
                <h3>01300 第一題 11 大項官方評分總覽</h3>
              </header>
              <div className="rubric-tier-strip">
                <div className="rubric-tier-pill is-primary">
                  <span>主要功能總檢核</span>
                  <strong>157 點 · 0 容錯</strong>
                </div>
                <div className="rubric-tier-pill is-secondary">
                  <span>次要功能總計</span>
                  <strong>{totalSecondaryWeight} 項（容許 ≤ 13／20%）</strong>
                </div>
              </div>
              <p className="free-hint-text">
                左側控制盤已載入官方黃金接線與步進程式，您可以自由測試 PB1/PB2、急停 PB6、過載 TH1–TH3、COS 與 CB1/CB2，隨時按「暫停定格」觀察燈號與 T250–T254 數值。
              </p>
            </section>

            {/* §4 二、其他部分（重大／主要缺點）可收合卡 */}
            <section className="guide-card">
              <button
                type="button"
                className="rubric-accordion-head is-defect-head"
                onClick={() => setOtherDefectsOpen((v) => !v)}
              >
                <span className="rubric-acc-left">
                  <IconAlertTriangle size={14} />
                  <strong>二、其他部分（重大／主要缺點紅線 · 4 條）</strong>
                </span>
                {otherDefectsOpen ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
              </button>
              {otherDefectsOpen && (
                <div className="other-defects-list">
                  {Q1_OTHER_DEFECT_RULES.map((rule) => (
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

            {/* 壹～拾壹 全部 11 大項可收合官方評分表 */}
            <div className="rubric-master-list">
              {Q1_OFFICIAL_RUBRIC_ITEMS.map((item) => {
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
                          主 {item.primaryChecksCount} · 次 {item.secondaryWeight}/65
                        </span>
                        {isOpen ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="rubric-acc-body">
                        {item.otherDefectClause && (
                          <div className="rubric-defect-alert is-compact">
                            <IconAlertTriangle size={13} />
                            <span>{item.otherDefectClause}</span>
                          </div>
                        )}
                        <div className="rubric-table-wrap">
                          <table className="rubric-official-table">
                            <thead>
                              <tr>
                                <th>序</th>
                                <th>操作方式</th>
                                <th>恆亮 ON</th>
                                <th>1Hz 閃爍</th>
                                <th>主要元件</th>
                              </tr>
                            </thead>
                            <tbody>
                              {item.rows.map((row, idx) => (
                                <tr key={`${item.caseId}-m-${idx}`}>
                                  <td className="col-ord">{row.order}</td>
                                  <td>
                                    <div>{row.operation}</div>
                                    {row.timing !== '—' && (
                                      <span className="col-timing">⏱ {row.timing}</span>
                                    )}
                                  </td>
                                  <td className="col-on">{row.steadyOn}</td>
                                  <td className="col-flash">{row.flashing}</td>
                                  <td className="col-motor">{row.primaryMotors}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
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
