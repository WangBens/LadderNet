import type {
  PhysicalActionType,
  Q1PlantSnapshot,
  Q2PlantSnapshot,
  Q3PlantSnapshot,
  Q4PlantSnapshot,
  Q5PlantSnapshot,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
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
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TutorialStepSpec } from '../data/q1ActionGuideData.js';
import type { Q2TutorialStepSpec } from '../data/q2ActionGuideData.js';
import type { Q3TutorialStepSpec } from '../data/q3ActionGuideData.js';
import type { Q4TutorialStepSpec } from '../data/q4ActionGuideData.js';
import type { Q5TutorialStepSpec } from '../data/q5ActionGuideData.js';
import type { Q6TutorialStepSpec } from '../data/q6ActionGuideData.js';
import {
  useSimulationLoop,
  type AnyPlantSnapshot,
  type SimSpeedMultiplier,
} from '../hooks/useSimulationLoop.js';
import { getQuestionUi } from '../questions/registry.js';
import { DeviceWatchBar } from './DeviceWatchBar.js';
import type { GuideControlTarget } from './PlantPanel.js';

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

type GuideMode = 'tutorial' | 'free';
type StepPhase = 'AWAIT_ACTION' | 'OBSERVING' | 'STEP_DONE';
type AnyTutorialStep =
  | TutorialStepSpec
  | Q2TutorialStepSpec
  | Q3TutorialStepSpec
  | Q4TutorialStepSpec
  | Q5TutorialStepSpec
  | Q6TutorialStepSpec;

interface ActionGuideViewProps {
  questionId?: string;
  onGoToStage1: () => void;
  /** Phase M1：AI 助教 OPEN_GUIDE_CARD 指定開啟之教學單元或評分大項 */
  requestedGuideCard?: { unitId: string; nonce: number } | null;
}

const SPEEDS: readonly SimSpeedMultiplier[] = [1, 2, 4];

/**
 * 判斷互動教學步驟之目標控制項是否與盤面／HMI 派發之 target 吻合：
 * - 完整相符（如 WATER_LEVEL === WATER_LEVEL、PB1 === PB1）
 * - 去除 _TEST / _RESET 後綴相符（如 SMC_OL_TEST / SMC_OL_RESET → SMC_OL、TH1_TEST → TH1）
 * - 既有底線首段與 HMI_ 前綴相容
 */
export function matchesGuideTargetControl(
  targetControl: string | null,
  actionTarget: string,
): boolean {
  if (targetControl === null) return false;
  return (
    actionTarget === targetControl ||
    actionTarget === targetControl.replace(/_(TEST|RESET)$/, '') ||
    actionTarget === targetControl.split('_')[0] ||
    `HMI_${actionTarget}` === targetControl
  );
}

function isQ2Snapshot(snap: AnyPlantSnapshot): snap is Q2PlantSnapshot {
  return 'pumps' in snap;
}

function isQ3Snapshot(snap: AnyPlantSnapshot): snap is Q3PlantSnapshot {
  return 'slide' in snap;
}

function isQ4Snapshot(snap: AnyPlantSnapshot): snap is Q4PlantSnapshot {
  return 'weightKg' in snap;
}

function isQ5Snapshot(snap: AnyPlantSnapshot): snap is Q5PlantSnapshot {
  return 'door' in snap;
}

function isQ6Snapshot(snap: AnyPlantSnapshot): snap is Q6PlantSnapshot {
  return 'smcProgress' in snap;
}

function evalStepCompleted(
  step: AnyTutorialStep,
  snap: AnyPlantSnapshot,
  mem: PlcMemory | null,
): boolean {
  if (isQ6Snapshot(snap)) {
    return (step as Q6TutorialStepSpec).isCompleted(snap, mem);
  }
  if (isQ5Snapshot(snap)) {
    return (step as Q5TutorialStepSpec).isCompleted(snap, mem);
  }
  if (isQ4Snapshot(snap)) {
    return (step as Q4TutorialStepSpec).isCompleted(snap, mem);
  }
  if (isQ3Snapshot(snap)) {
    return (step as Q3TutorialStepSpec).isCompleted(snap, mem);
  }
  if (isQ2Snapshot(snap)) {
    return (step as Q2TutorialStepSpec).isCompleted(snap, mem);
  }
  return (step as TutorialStepSpec).isCompleted(snap as Q1PlantSnapshot, mem);
}

function evalActiveRubricRow(
  step: AnyTutorialStep,
  snap: AnyPlantSnapshot,
  mem: PlcMemory | null,
): number | null {
  if (!step.getActiveRubricRowIndex) {
    return step.rubricRowIndices[0] ?? null;
  }
  if (isQ6Snapshot(snap)) {
    return (step as Q6TutorialStepSpec).getActiveRubricRowIndex!(snap, mem);
  }
  if (isQ5Snapshot(snap)) {
    return (step as Q5TutorialStepSpec).getActiveRubricRowIndex!(snap, mem);
  }
  if (isQ4Snapshot(snap)) {
    return (step as Q4TutorialStepSpec).getActiveRubricRowIndex!(snap, mem);
  }
  if (isQ3Snapshot(snap)) {
    return (step as Q3TutorialStepSpec).getActiveRubricRowIndex!(snap, mem);
  }
  if (isQ2Snapshot(snap)) {
    return (step as Q2TutorialStepSpec).getActiveRubricRowIndex!(snap, mem);
  }
  return (step as TutorialStepSpec).getActiveRubricRowIndex!(snap as Q1PlantSnapshot, mem);
}

/**
 * 獨立模式「0 題目動作導覽與工廠實務教學」（跨題泛化支援第 1 題輸送帶與第 2 題雙泵＋7 吋 HMI）：
 * - 內建完全隔離之黃金示範沙盒，絕不覆蓋關卡 1～4 考生作業；
 * - 操作任一發光目標元件立即自動解除暫停並維持 LIVE 運轉（HMI 按鈕與實體按鈕皆保留 ≥ 160ms 保底脈寬）；
 * - 右側單步聚焦評分表與工廠實務原因。
 */
export function ActionGuideView({
  questionId = 'q1',
  onGoToStage1,
  requestedGuideCard = null,
}: ActionGuideViewProps) {
  const questionUi = useMemo(() => getQuestionUi(questionId), [questionId]);
  const isQ2 = questionId === 'q2';
  const isQ3 = questionId === 'q3';
  const isQ4 = questionId === 'q4';
  const isQ5 = questionId === 'q5';
  const isQ6 = questionId === 'q6';
  const guideHmiConfig = questionUi.goldenHmi ?? questionUi.builtinHmi ?? null;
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
      hmiConfig: guideHmiConfig,
    },
  );

  const [mode, setMode] = useState<GuideMode>('tutorial');
  const [unitIdx, setUnitIdx] = useState<number>(0);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [phase, setPhase] = useState<StepPhase>('AWAIT_ACTION');
  const [showFullRubric, setShowFullRubric] = useState<boolean>(false);

  const [expandedRubricIds, setExpandedRubricIds] = useState<Set<string>>(
    () => new Set<string>(rubricItems.slice(0, 2).map((r) => r.caseId)),
  );
  const [otherDefectsOpen, setOtherDefectsOpen] = useState<boolean>(false);

  const currentUnit = tutorialUnits[unitIdx] ?? tutorialUnits[0]!;
  const currentStep: AnyTutorialStep = currentUnit.steps[stepIdx] ?? currentUnit.steps[0]!;
  const currentRubric =
    rubricById[currentStep.rubricCaseId] ?? rubricItems[0]!;

  const isLastStepInUnit = stepIdx >= currentUnit.steps.length - 1;
  const isLastUnit = unitIdx >= tutorialUnits.length - 1;

  // 啟動並初始化指定互動教學單元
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

  // 首次掛載或切換題目時初始化單元一
  const initializedQuestionRef = useRef<string | null>(null);
  useEffect(() => {
    if (initializedQuestionRef.current !== questionId && sim.compiledDsl !== null) {
      initializedQuestionRef.current = questionId;
      setExpandedRubricIds(new Set(rubricItems.slice(0, 2).map((r) => r.caseId)));
      setMode('tutorial');
      initTutorialUnit(0);
    }
  }, [questionId, sim.compiledDsl, initTutorialUnit, rubricItems]);

  // Phase M1：AI 助教觸發 OPEN_GUIDE_CARD 時自動切換對應單元或展開評分項並高亮
  const lastHandledGuideNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (requestedGuideCard === null) return;
    if (lastHandledGuideNonceRef.current === requestedGuideCard.nonce) return;
    lastHandledGuideNonceRef.current = requestedGuideCard.nonce;
    const key = requestedGuideCard.unitId.trim().toUpperCase();
    const matchedUnitIdx = tutorialUnits.findIndex(
      (u) => u.id.toUpperCase() === key,
    );
    if (matchedUnitIdx >= 0) {
      setMode('tutorial');
      initTutorialUnit(matchedUnitIdx);
      return;
    }
    const matchedRubric = rubricItems.find((r) => r.caseId.toUpperCase() === key);
    if (matchedRubric !== undefined) {
      setMode('free');
      setExpandedRubricIds((prev) => {
        const next = new Set(prev);
        next.add(matchedRubric.caseId);
        return next;
      });
    }
  }, [requestedGuideCard, tutorialUnits, rubricItems, initTutorialUnit]);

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

  // 監看 OBSERVING 階段：達標時維持 LIVE 模擬運轉
  useEffect(() => {
    if (mode !== 'tutorial' || phase !== 'OBSERVING') return;
    if (evalStepCompleted(currentStep, sim.plantSnapshot, sim.plcMemory)) {
      setPhase('STEP_DONE');
    }
  }, [mode, phase, currentStep, sim.plantSnapshot, sim.plcMemory]);

  // 快捷鍵 Space：暫停 / 繼續定格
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

  // 攔截盤面與 7" HMI 操作：AWAIT_ACTION 下操作發光元件即刻解除暫停並維持 LIVE 運轉
  const handlePanelAction = useCallback(
    (
      action: PhysicalActionType,
      target: string,
      value?: string | boolean | number,
    ) => {
      if (mode === 'tutorial' && phase === 'AWAIT_ACTION') {
        const matched =
          (currentStep.isActionTriggered as
            | ((
                a: PhysicalActionType,
                t: string,
                v?: string | boolean | number,
              ) => boolean)
            | undefined)?.(action, target, value) ??
          matchesGuideTargetControl(currentStep.targetControl, target);

        sim.dispatchAction(action, target, value);

        if (matched) {
          sim.resumeRun();
          const immediate = sim.fastForwardMs(40);
          if (evalStepCompleted(currentStep, immediate.plantSnapshot, immediate.plcMemory)) {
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

  // 「自動演示」：執行預設動作後保持 LIVE 運轉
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
    if (evalStepCompleted(currentStep, latestSnap, latestMem)) {
      setPhase('STEP_DONE');
    } else {
      setPhase('OBSERVING');
    }
  }, [mode, currentStep, sim]);

  // 「快轉至本段完成」：以嚴格固定 20ms 步長切片推進至達標
  const handleFastForwardStep = useCallback(() => {
    if (mode !== 'tutorial' || !currentStep.fastForwardMs) return;
    if (
      !isQ2Snapshot(sim.plantSnapshot) &&
      !isQ3Snapshot(sim.plantSnapshot) &&
      !isQ4Snapshot(sim.plantSnapshot) &&
      !isQ5Snapshot(sim.plantSnapshot) &&
      !isQ6Snapshot(sim.plantSnapshot)
    ) {
      if (sim.plantSnapshot.controls.pb2Pressed) {
        sim.fastForwardMs(160);
        sim.dispatchAction('RELEASE', 'PB2');
      }
      if (sim.plantSnapshot.controls.pb1Pressed) {
        sim.fastForwardMs(160);
        sim.dispatchAction('RELEASE', 'PB1');
      }
    }

    const maxMs = currentStep.fastForwardMs;
    const chunkMs = 100;
    let elapsed = 0;
    let done = false;

    while (elapsed < maxMs) {
      const res = sim.fastForwardMs(chunkMs);
      elapsed += chunkMs;
      if (evalStepCompleted(currentStep, res.plantSnapshot, res.plcMemory)) {
        done = true;
        break;
      }
    }

    sim.resumeRun();
    if (done) {
      setPhase('STEP_DONE');
    }
  }, [mode, currentStep, sim]);

  const handleGoNextStep = useCallback(() => {
    if (!isLastStepInUnit) {
      const nextIdx = stepIdx + 1;
      const nextStep = currentUnit.steps[nextIdx]!;

      if (!isQ2 && !isQ3 && !isQ4 && !isQ5 && !isQ6) {
        const q1Snap = sim.plantSnapshot as Q1PlantSnapshot;
        if (nextStep.id === 'u4-s2-double-unlock' && !q1Snap.loads.MC2) {
          sim.resetMachine({ restartRun: true, paused: true });
          sim.dispatchAction('PRESS', 'PB2');
          sim.fastForwardMs(200);
          sim.dispatchAction('RELEASE', 'PB2');
          sim.fastForwardMs(15400);
          sim.dispatchAction('TRIP', 'TH1');
          sim.fastForwardMs(400);
        } else if (nextStep.id === 'u4-s3-th3-trip' && !q1Snap.loads.MC1) {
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
  }, [isLastStepInUnit, isLastUnit, stepIdx, currentUnit, sim, initTutorialUnit, unitIdx, isQ2, isQ3, isQ4, isQ5, isQ6]);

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
            if (evalStepCompleted(prev, res.plantSnapshot, res.plcMemory)) break;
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
    () => rubricItems.reduce((acc, it) => acc + it.secondaryWeight, 0),
    [rubricItems],
  );
  const totalPrimaryChecks = useMemo(
    () => rubricItems.reduce((acc, it) => acc + it.primaryChecksCount, 0),
    [rubricItems],
  );

  const focusedRows = useMemo(() => {
    if (showFullRubric) {
      return currentRubric.rows.map((row, idx) => ({ row, idx }));
    }
    return currentStep.rubricRowIndices
      .map((idx) => ({ row: currentRubric.rows[idx], idx }))
      .filter(
        (entry): entry is { row: (typeof currentRubric.rows)[number]; idx: number } =>
          entry.row !== undefined,
      );
  }, [showFullRubric, currentRubric, currentStep]);

  const activeRubricRowIdx = useMemo(() => {
    if (mode !== 'tutorial' || phase === 'AWAIT_ACTION') return null;
    return evalActiveRubricRow(currentStep, sim.plantSnapshot, sim.plcMemory);
  }, [mode, phase, currentStep, sim.plantSnapshot, sim.plcMemory]);

  const hasHiddenRubricRows =
    currentRubric.rows.length > currentStep.rubricRowIndices.length;

  return (
    <main className="workbench-layout stage-0-guide-layout">
      <section className="action-guide-main">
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
            <div className="guide-unit-tabs" role="tablist" aria-label="互動教學單元">
              {tutorialUnits.map((unit, idx) => (
                <button
                  key={unit.id}
                  type="button"
                  role="tab"
                  aria-selected={unitIdx === idx}
                  className={`guide-unit-tab ${unitIdx === idx ? 'is-active' : ''} ${requestedGuideCard !== null && requestedGuideCard.unitId.toUpperCase() === unit.id.toUpperCase() ? 'is-tutor-guide-highlight' : ''}`}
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

        {/* 跨題機台操作盤：Q1 輸送帶門板 vs Q2 雙泵水塔＋HMI vs Q3 滾珠螺桿滑台 vs Q4 粉料秤重系統 vs Q5 自動門開閉 vs Q6 污水池排放 */}
        <div ref={plantWrapRef} className="guide-plant-wrap">
          {isQ6 && isQ6Snapshot(sim.plantSnapshot) ? (
            <Suspense fallback={<div className="stage-suspense-card">載入第 6 題污水池模擬台…</div>}>
              <Q6PlantPanel
                snapshot={sim.plantSnapshot}
                isRunning={sim.isRunning}
                isPaused={sim.isPaused}
                highlightedTarget={highlightedTarget}
                highlightHint={highlightHint}
                minMomentaryPulseMs={160}
                buzzerSoundEnabled={sim.buzzerSoundEnabled}
                onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                onAction={handlePanelAction}
              />
            </Suspense>
          ) : isQ5 && isQ5Snapshot(sim.plantSnapshot) ? (
            <Suspense fallback={<div className="stage-suspense-card">載入第 5 題自動門模擬台…</div>}>
              <Q5PlantPanel
                snapshot={sim.plantSnapshot}
                isRunning={sim.isRunning}
                isPaused={sim.isPaused}
                highlightedTarget={highlightedTarget}
                highlightHint={highlightHint}
                minMomentaryPulseMs={160}
                buzzerSoundEnabled={sim.buzzerSoundEnabled}
                onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                onAction={handlePanelAction}
              />
            </Suspense>
          ) : isQ4 && isQ4Snapshot(sim.plantSnapshot) && guideHmiConfig ? (
            <Suspense fallback={<div className="stage-suspense-card">載入第 4 題粉料秤重模擬台…</div>}>
              <Q4PlantPanel
                snapshot={sim.plantSnapshot}
                plcMemory={sim.plcMemory}
                commChannel={sim.wiringResult.commChannel}
                hmiConfig={guideHmiConfig}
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
            </Suspense>
          ) : isQ3 && isQ3Snapshot(sim.plantSnapshot) && guideHmiConfig ? (
            <Suspense fallback={<div className="stage-suspense-card">載入第 3 題伺服定位模擬台…</div>}>
              <Q3PlantPanel
                snapshot={sim.plantSnapshot}
                plcMemory={sim.plcMemory}
                servoChannel={sim.wiringResult.servoChannel}
                hmiConfig={guideHmiConfig}
                hmiSnapshot={sim.hmiSnapshot}
                hmiPowered={sim.hmiPowered}
                isRunning={sim.isRunning}
                isPaused={sim.isPaused}
                highlightedTarget={highlightedTarget}
                highlightHint={highlightHint}
                minMomentaryPulseMs={160}
                onAction={handlePanelAction}
              />
            </Suspense>
          ) : isQ2 && isQ2Snapshot(sim.plantSnapshot) && guideHmiConfig ? (
            <Suspense fallback={<div className="stage-suspense-card">載入第 2 題水塔雙泵模擬台…</div>}>
              <Q2PlantPanel
                snapshot={sim.plantSnapshot}
                hmiConfig={guideHmiConfig}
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
            </Suspense>
          ) : !isQ2Snapshot(sim.plantSnapshot) &&
            !isQ3Snapshot(sim.plantSnapshot) &&
            !isQ4Snapshot(sim.plantSnapshot) &&
            !isQ5Snapshot(sim.plantSnapshot) &&
            !isQ6Snapshot(sim.plantSnapshot) ? (
            <Suspense fallback={<div className="stage-suspense-card">載入第 1 題輸送帶模擬台…</div>}>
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
            </Suspense>
          ) : null}
        </div>

        <DeviceWatchBar
          devices={questionUi.watchDevices}
          plcMemory={sim.plcMemory}
          title={
            isQ6
              ? '污水池計時／狀態：'
              : isQ5
              ? '自動門計時／輸出確認：'
              : isQ4
                ? '秤重計時／3 次計數：'
                : isQ3
                  ? '關鍵計時／手搖輪：'
                  : isQ2
                    ? '關鍵計時／計數：'
                    : '積算計時：'
          }
        />
      </section>

      <aside className="action-guide-sidebar">
        {mode === 'tutorial' ? (
          <>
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

            <section className="guide-card rubric-card">
              <header className="guide-card-header">
                <span className="guide-card-kicker">
                  官方評分表 · 項次 {currentRubric.caseId}
                </span>
                <h3>{currentStep.rubricStepLabel}</h3>
              </header>

              <div className="rubric-tier-strip">
                <div className="rubric-tier-pill is-primary">
                  <span>主要功能（0 容錯）</span>
                  <strong>本項 {currentRubric.primaryChecksCount} 點</strong>
                </div>
                <div className="rubric-tier-pill is-secondary">
                  <span>
                    次要功能（容許 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed}）
                  </span>
                  <strong>
                    本項 {currentRubric.secondaryWeight} / {totalSecondaryWeight} 項
                  </strong>
                </div>
              </div>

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
                          <span className="rf-lbl">
                            {isQ5
                              ? '門機馬達（開／關門）'
                              : isQ4
                                ? '下料／出料動作'
                                : isQ3
                                  ? '主要滑台動作'
                                  : isQ2
                                    ? '主要抽水機'
                                    : '主要馬達'}
                          </span>
                          <strong className="rf-motor">{row.primaryMotors}</strong>
                        </div>
                        <div>
                          <span className="rf-lbl">
                            {isQ4
                              ? 'HMI 數值 / 燈號'
                              : isQ3
                                ? 'HMI 數值 / 狀態'
                                : isQ2
                                  ? 'HMI 紅燈 / 警報'
                                  : '恆亮 ON'}
                          </span>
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

              {currentStep.otherDefectWarning && (
                <div className="rubric-defect-alert" role="note">
                  <div className="rubric-defect-head">
                    <IconAlertTriangle size={15} />
                    <strong>
                      考場扣分紅線（{questionUi.complianceClauseLabel}）
                    </strong>
                  </div>
                  <p>{currentStep.otherDefectWarning}</p>
                </div>
              )}
            </section>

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
          <>
            <section className="guide-card free-summary-card">
              <header className="guide-card-header">
                <span className="guide-card-kicker">自由操作 · 按 Space 隨時暫停定格</span>
                <h3>
                  {questionUi.title} · {rubricItems.length} 大項評分總覽
                </h3>
              </header>
              <div className="rubric-tier-strip">
                <div className="rubric-tier-pill is-primary">
                  <span>主要功能（0 容錯）</span>
                  <strong>{totalPrimaryChecks} 點</strong>
                </div>
                <div className="rubric-tier-pill is-secondary">
                  <span>
                    次要功能（容許 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed}）
                  </span>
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
                  <strong>
                    {questionUi.complianceClauseLabel}（紅線條文 · {otherDefectRules.length} 條）
                  </strong>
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
                  <section
                    key={item.caseId}
                    className={`guide-card rubric-acc-card ${requestedGuideCard !== null && requestedGuideCard.unitId.toUpperCase() === item.caseId.toUpperCase() ? 'is-tutor-guide-highlight' : ''}`}
                  >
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
                          次 {item.secondaryWeight}/{totalSecondaryWeight}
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
                                  <span className="rf-lbl">
                                    {isQ5
                                      ? '門機馬達（開／關門）'
                                      : isQ4
                                        ? '下料／出料動作'
                                        : isQ3
                                          ? '主要滑台動作'
                                          : isQ2
                                            ? '主要抽水機'
                                            : '主要馬達'}
                                  </span>
                                  <strong className="rf-motor">{row.primaryMotors}</strong>
                                </div>
                                <div>
                                  <span className="rf-lbl">
                                    {isQ4
                                      ? 'HMI 數值 / 燈號'
                                      : isQ3
                                        ? 'HMI 顯示'
                                        : isQ2
                                          ? 'HMI 紅燈'
                                          : '恆亮 ON'}
                                  </span>
                                  <strong className="rf-on">{row.steadyOn}</strong>
                                </div>
                                <div>
                                  <span className="rf-lbl">閃爍 / 斷續</span>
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
