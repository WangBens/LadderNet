import {
  getQuestionCore,
  HEADLESS_DT_MS,
  stepClosedLoop,
} from '@laddernet/core-grader';
import type {
  PhysicalActionType,
  PlantModel,
  Q1PlantSnapshot,
  Q2PlantSnapshot,
  Q3PlantSnapshot,
  Q4PlantSnapshot,
  Q5PlantSnapshot,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import {
  CompileError,
  compileLadderToDsl,
  formatDslToText,
  HmiRuntimeBridge,
  PlcVM,
  type HmiRuntimeSnapshot,
  type HmiScreenConfig,
  type LadderProgram,
  type PlcInstruction,
  type PlcMemory,
} from '@laddernet/core-plc';
import {
  createWiringSolver,
  type Netlist,
  type WiringSolveResult,
  type WiringSolver,
} from '@laddernet/core-wiring';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type SimSpeedMultiplier = 1 | 2 | 4;
export type AnyPlantSnapshot =
  | Q1PlantSnapshot
  | Q2PlantSnapshot
  | Q3PlantSnapshot
  | Q4PlantSnapshot
  | Q5PlantSnapshot
  | Q6PlantSnapshot;

export interface SimulationLoopOptions {
  /** 是否於掛載時自動啟動待機（供獨立「題目動作導覽」沙盒使用） */
  autoStart?: boolean;
  /** 第 2 題等含人機介面題目傳入 HMI 畫面組態（零 DOM 橋接器即時連動 M 區與燈號） */
  hmiConfig?: HmiScreenConfig | null;
}

export interface SimulationController {
  /** 模擬工作階段是否處於啟動中（包含活躍運轉與暫停定格） */
  isRunning: boolean;
  /** 是否處於手動／自動暫停定格狀態（不重置機台，凍結時間、物理位移與計時器） */
  isPaused: boolean;
  speedMultiplier: SimSpeedMultiplier;
  setSpeedMultiplier: (speed: SimSpeedMultiplier) => void;
  startRun: (opts?: { paused?: boolean }) => void;
  pauseRun: () => void;
  resumeRun: () => void;
  togglePause: () => void;
  stopRun: () => void;
  resetMachine: (opts?: { restartRun?: boolean; paused?: boolean }) => void;
  /**
   * 以嚴格固定 20ms 子步長迴圈同步快轉指定毫秒數，
   * 確保積算計時器 T250–T254 與輸送帶／水塔物理位移 100% 精準一致（絕不單步傳入大 dt）。
   */
  fastForwardMs: (durationMs: number) => {
    plantSnapshot: AnyPlantSnapshot;
    plcMemory: PlcMemory | null;
    hmiSnapshot: HmiRuntimeSnapshot | null;
  };
  dispatchAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => void;
  plantSnapshot: AnyPlantSnapshot;
  plcMemory: PlcMemory | null;
  hmiSnapshot: HmiRuntimeSnapshot | null;
  hmiPowered: boolean;
  wiringResult: WiringSolveResult;
  compiledDsl: PlcInstruction[] | null;
  dslText: string;
  compileError: string | null;
  buzzerSoundEnabled: boolean;
  setBuzzerSoundEnabled: (enabled: boolean) => void;
}

/**
 * 跨題通用瀏覽器即時閉迴路模擬 Hook（Phase 4.2 支援 Q1 輸送帶與 Q2 雙泵＋7 吋 HMI）：
 * - 外層採用 requestAnimationFrame + performance.now()，並以固定 20ms 子步長累加器驅動 stepClosedLoop()；
 * - 內建 PAUSE / RESUME 定格、1x/2x/4x 倍速、20ms 步長 fastForwardMs() 與零 DOM HmiRuntimeBridge 連動。
 */
export function useSimulationLoop(
  questionId: string,
  netlist: Netlist,
  program: LadderProgram,
  options?: SimulationLoopOptions,
): SimulationController {
  const autoStart = options?.autoStart === true;
  const hmiConfig = options?.hmiConfig ?? null;

  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<SimSpeedMultiplier>(1);
  const [buzzerSoundEnabled, setBuzzerSoundEnabled] = useState(false);

  const activeQIdRef = useRef<string>(questionId);
  const plantRef = useRef<PlantModel<AnyPlantSnapshot>>(
    getQuestionCore(questionId).createPlant() as PlantModel<AnyPlantSnapshot>,
  );
  const vmRef = useRef<PlcVM | null>(null);
  const hmiBridgeRef = useRef<HmiRuntimeBridge | null>(
    hmiConfig !== null ? new HmiRuntimeBridge(hmiConfig) : null,
  );
  const lastOutputsRef = useRef<Record<string, boolean>>({});
  const solverRef = useRef<WiringSolver>(createWiringSolver(netlist));
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const speedRef = useRef<SimSpeedMultiplier>(1);
  speedRef.current = speedMultiplier;

  // 即時編譯階梯圖 AST
  const compileState = useMemo(() => {
    try {
      const dsl = compileLadderToDsl(program);
      return { dsl, text: formatDslToText(dsl), error: null as string | null };
    } catch (err) {
      const msg =
        err instanceof CompileError
          ? err.message
          : err instanceof Error
            ? err.message
            : String(err);
      return { dsl: null as PlcInstruction[] | null, text: '', error: msg };
    }
  }, [program]);

  const [plantSnapshot, setPlantSnapshot] = useState<AnyPlantSnapshot>(() =>
    plantRef.current.getSnapshot(),
  );
  const [plcMemory, setPlcMemory] = useState<PlcMemory | null>(null);
  const [hmiSnapshot, setHmiSnapshot] = useState<HmiRuntimeSnapshot | null>(() =>
    hmiBridgeRef.current?.readSnapshot(null) ?? null,
  );
  const [hmiPowered, setHmiPowered] = useState<boolean>(false);
  const [wiringResult, setWiringResult] = useState<WiringSolveResult>(() =>
    solverRef.current.solve(plantRef.current.getPhysicalInputs(), {}),
  );

  // 切換題目時重建對應 PlantModel 並停止既有模擬
  useEffect(() => {
    if (activeQIdRef.current === questionId) return;
    activeQIdRef.current = questionId;
    setIsRunning(false);
    setIsPaused(false);
    plantRef.current = getQuestionCore(questionId).createPlant() as PlantModel<AnyPlantSnapshot>;
    lastOutputsRef.current = {};
    const freshSnap = plantRef.current.getSnapshot();
    setPlantSnapshot(freshSnap);
    const immediate = solverRef.current.solve(
      plantRef.current.getPhysicalInputs(),
      {},
    );
    setWiringResult(immediate);
  }, [questionId]);

  // HMI 組態變更時重建 HmiRuntimeBridge 並同步快照
  useEffect(() => {
    if (hmiConfig === null) {
      hmiBridgeRef.current = null;
      setHmiSnapshot(null);
      setHmiPowered(false);
      return;
    }
    const bridge = new HmiRuntimeBridge(hmiConfig);
    hmiBridgeRef.current = bridge;
    const immediate = solverRef.current.solve(
      plantRef.current.getPhysicalInputs(),
      lastOutputsRef.current,
    );
    const missingHmiPower = immediate.diagnostics.some(
      (d) => d.code === 'MISSING_HMI_DC_POWER',
    );
    const powered =
      plantRef.current.isMainPowerOn() && !missingHmiPower && !immediate.shortCircuit;
    bridge.setPowered(powered);
    setHmiPowered(powered);
    setHmiSnapshot(bridge.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null));
  }, [hmiConfig]);

  // Netlist 變更時立即重建編譯求解器並即時檢驗短路／極性／HMI 受電
  useEffect(() => {
    const nextSolver = createWiringSolver(netlist);
    solverRef.current = nextSolver;
    const immediate = nextSolver.solve(
      plantRef.current.getPhysicalInputs(),
      lastOutputsRef.current,
    );
    setWiringResult(immediate);
    if (hmiBridgeRef.current !== null) {
      const missingHmi = immediate.diagnostics.some(
        (d) => d.code === 'MISSING_HMI_DC_POWER',
      );
      const powered =
        plantRef.current.isMainPowerOn() && !missingHmi && !immediate.shortCircuit;
      hmiBridgeRef.current.setPowered(powered);
      setHmiPowered(powered);
      setHmiSnapshot(
        hmiBridgeRef.current.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null),
      );
    }
    if (immediate.shortCircuit) {
      setIsRunning(false);
      setIsPaused(false);
    }
  }, [netlist]);

  // 程式變更時同步更新 VM（若正在 RUN 則安全切換回 STOP 避免熱置換不一致）
  useEffect(() => {
    if (compileState.dsl === null) {
      vmRef.current = null;
      setIsRunning(false);
      setIsPaused(false);
      return;
    }
    vmRef.current = new PlcVM(compileState.dsl);
    lastOutputsRef.current = {};
    const mem = vmRef.current.getMemorySnapshot();
    setPlcMemory(mem);
    if (hmiBridgeRef.current !== null) {
      setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
    }
  }, [compileState.dsl]);

  // 選配 Web Audio API 蜂鳴器音效（暫停定格、停止或卸載時一律立刻靜音；第 3 題無實體 BZ 自動略過）
  const bzActive =
    'BZ' in plantSnapshot.loads && plantSnapshot.loads.BZ === true;
  useEffect(() => {
    const shouldBeep = buzzerSoundEnabled && isRunning && !isPaused && bzActive;
    if (shouldBeep) {
      if (audioCtxRef.current === null && typeof window !== 'undefined') {
        const AudioCtor = window.AudioContext;
        if (AudioCtor !== undefined) {
          const ctx = new AudioCtor();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.value = 1850;
          gain.gain.value = 0.04;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          audioCtxRef.current = ctx;
          oscRef.current = osc;
          gainRef.current = gain;
        }
      }
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
      if (gainRef.current !== null) {
        gainRef.current.gain.value = 0.04;
      }
    } else if (gainRef.current !== null) {
      gainRef.current.gain.value = 0;
    }
  }, [buzzerSoundEnabled, isRunning, isPaused, bzActive]);

  useEffect(() => {
    return () => {
      try {
        if (gainRef.current !== null) gainRef.current.gain.value = 0;
        oscRef.current?.stop();
        void audioCtxRef.current?.close();
      } catch {
        // ignore audio teardown errors
      }
    };
  }, []);

  // 主模擬迴圈：僅於 isRunning && !isPaused 時以固定 20ms 子步長累加器推進
  useEffect(() => {
    if (!isRunning || isPaused || compileState.dsl === null) {
      return;
    }

    if (vmRef.current === null) {
      vmRef.current = new PlcVM(compileState.dsl);
      lastOutputsRef.current = {};
    }

    let rafId = 0;
    let lastTimestamp = performance.now();
    let accumulatorMs = 0;
    let cancelled = false;

    const frame = (now: number): void => {
      if (cancelled) return;
      const rawDt = Math.max(0, Math.min(now - lastTimestamp, 100));
      lastTimestamp = now;
      accumulatorMs += rawDt * speedRef.current;

      let latestWiring: WiringSolveResult | null = null;
      let latestHmiPowered: boolean | undefined;
      let trippedShort = false;

      let stepsThisFrame = 0;
      while (accumulatorMs >= HEADLESS_DT_MS && stepsThisFrame < 20) {
        const vm = vmRef.current;
        if (vm === null) break;

        const tick = stepClosedLoop(
          plantRef.current,
          solverRef.current,
          vm,
          lastOutputsRef.current,
          HEADLESS_DT_MS,
          hmiBridgeRef.current ?? undefined,
        );
        accumulatorMs -= HEADLESS_DT_MS;
        stepsThisFrame += 1;

        latestWiring =
          tick.wiringPre.shortCircuit || !tick.wiringPre.ok
            ? tick.wiringPre
            : tick.wiringPost;
        latestHmiPowered = tick.hmiPowered;
        lastOutputsRef.current = tick.plcOutputs;

        if (latestWiring.shortCircuit) {
          trippedShort = true;
          break;
        }
      }

      if (latestWiring !== null) {
        setWiringResult(latestWiring);
        setPlantSnapshot(plantRef.current.getSnapshot());
        const mem = vmRef.current?.getMemorySnapshot() ?? null;
        if (mem !== null) {
          setPlcMemory(mem);
        }
        if (hmiBridgeRef.current !== null) {
          setHmiPowered(latestHmiPowered ?? hmiBridgeRef.current.isPowered());
          setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
        }
      }

      if (trippedShort) {
        setIsRunning(false);
        setIsPaused(false);
        return;
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, isPaused, compileState.dsl]);

  const startRun = useCallback(
    (opts?: { paused?: boolean }) => {
      if (compileState.dsl === null) return;
      const preCheck = solverRef.current.solve(
        plantRef.current.getPhysicalInputs(),
        {},
      );
      setWiringResult(preCheck);
      if (preCheck.shortCircuit) return;

      vmRef.current = new PlcVM(compileState.dsl);
      lastOutputsRef.current = {};
      hmiBridgeRef.current?.onPlcColdRestart();

      const boot = stepClosedLoop(
        plantRef.current,
        solverRef.current,
        vmRef.current,
        {},
        HEADLESS_DT_MS,
        hmiBridgeRef.current ?? undefined,
      );
      lastOutputsRef.current = boot.plcOutputs;
      setWiringResult(boot.wiringPost);
      setPlantSnapshot(boot.plantSnapshot);
      const mem = vmRef.current.getMemorySnapshot();
      setPlcMemory(mem);
      if (hmiBridgeRef.current !== null) {
        setHmiPowered(boot.hmiPowered ?? hmiBridgeRef.current.isPowered());
        setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
      }
      if (!boot.wiringPost.shortCircuit) {
        setIsRunning(true);
        setIsPaused(opts?.paused === true);
      }
    },
    [compileState.dsl],
  );

  // autoStart：供獨立導覽沙盒掛載時自動啟動待機
  const didAutoStartRef = useRef(false);
  useEffect(() => {
    if (autoStart && !didAutoStartRef.current && compileState.dsl !== null) {
      didAutoStartRef.current = true;
      startRun();
    }
  }, [autoStart, compileState.dsl, startRun]);

  const pauseRun = useCallback(() => {
    setIsPaused((prev) => (isRunning ? true : prev));
  }, [isRunning]);

  const resumeRun = useCallback(() => {
    setIsPaused(false);
  }, []);

  const togglePause = useCallback(() => {
    if (!isRunning) return;
    setIsPaused((prev) => !prev);
  }, [isRunning]);

  const stopRun = useCallback(() => {
    setIsRunning(false);
    setIsPaused(false);
    lastOutputsRef.current = {};
    plantRef.current.stepPhysics({}, 0);
    setPlantSnapshot(plantRef.current.getSnapshot());
  }, []);

  const resetMachine = useCallback(
    (opts?: { restartRun?: boolean; paused?: boolean }) => {
      setIsRunning(false);
      setIsPaused(false);
      plantRef.current.reset();
      hmiBridgeRef.current?.reset();
      lastOutputsRef.current = {};
      if (compileState.dsl !== null) {
        vmRef.current = new PlcVM(compileState.dsl);
        if (opts?.restartRun) {
          const boot = stepClosedLoop(
            plantRef.current,
            solverRef.current,
            vmRef.current,
            {},
            HEADLESS_DT_MS,
            hmiBridgeRef.current ?? undefined,
          );
          lastOutputsRef.current = boot.plcOutputs;
          setWiringResult(boot.wiringPost);
          setPlantSnapshot(boot.plantSnapshot);
          const mem = vmRef.current.getMemorySnapshot();
          setPlcMemory(mem);
          if (hmiBridgeRef.current !== null) {
            setHmiPowered(boot.hmiPowered ?? hmiBridgeRef.current.isPowered());
            setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
          }
          if (!boot.wiringPost.shortCircuit) {
            setIsRunning(true);
            setIsPaused(opts.paused === true);
          }
          return;
        }
        const mem = vmRef.current.getMemorySnapshot();
        setPlcMemory(mem);
        if (hmiBridgeRef.current !== null) {
          setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
        }
      }
      const freshSolve = solverRef.current.solve(
        plantRef.current.getPhysicalInputs(),
        {},
      );
      setWiringResult(freshSolve);
      setPlantSnapshot(plantRef.current.getSnapshot());
    },
    [compileState.dsl],
  );

  const fastForwardMs = useCallback(
    (durationMs: number) => {
      if (compileState.dsl === null) {
        return {
          plantSnapshot: plantRef.current.getSnapshot(),
          plcMemory: vmRef.current?.getMemorySnapshot() ?? null,
          hmiSnapshot:
            hmiBridgeRef.current?.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null) ??
            null,
        };
      }
      if (vmRef.current === null) {
        vmRef.current = new PlcVM(compileState.dsl);
        lastOutputsRef.current = {};
      }
      const totalSteps = Math.max(0, Math.round(durationMs / HEADLESS_DT_MS));
      let latestWiring: WiringSolveResult | null = null;
      let latestHmiPowered: boolean | undefined;
      for (let i = 0; i < totalSteps; i += 1) {
        const tick = stepClosedLoop(
          plantRef.current,
          solverRef.current,
          vmRef.current,
          lastOutputsRef.current,
          HEADLESS_DT_MS,
          hmiBridgeRef.current ?? undefined,
        );
        latestWiring =
          tick.wiringPre.shortCircuit || !tick.wiringPre.ok
            ? tick.wiringPre
            : tick.wiringPost;
        latestHmiPowered = tick.hmiPowered;
        lastOutputsRef.current = tick.plcOutputs;
        if (latestWiring.shortCircuit) {
          setIsRunning(false);
          setIsPaused(false);
          break;
        }
      }
      const nextSnap = plantRef.current.getSnapshot();
      const nextMem = vmRef.current.getMemorySnapshot();
      const nextHmi = hmiBridgeRef.current?.readSnapshot(nextMem) ?? null;
      if (latestWiring !== null) setWiringResult(latestWiring);
      if (hmiBridgeRef.current !== null) {
        setHmiPowered(latestHmiPowered ?? hmiBridgeRef.current.isPowered());
        setHmiSnapshot(nextHmi);
      }
      setPlantSnapshot(nextSnap);
      setPlcMemory(nextMem);
      return { plantSnapshot: nextSnap, plcMemory: nextMem, hmiSnapshot: nextHmi };
    },
    [compileState.dsl],
  );

  const dispatchAction = useCallback(
    (
      action: PhysicalActionType,
      target: string,
      value?: string | boolean | number,
    ) => {
      // Phase 6.2：第 4 題確定性停電再復電（NFB OFF → vm.powerCycle(outageMs) 保留停電保持區與推進 RTC → NFB ON → 4 掃描完成冷重啟與首次 ADPRW）
      if (action === 'POWER_CYCLE_OUTAGE') {
        const outageMs = Math.max(
          HEADLESS_DT_MS,
          typeof value === 'number' ? value : Number(value) || 3000,
        );
        if (compileState.dsl !== null) {
          if (vmRef.current === null) {
            vmRef.current = new PlcVM(compileState.dsl);
          }
          plantRef.current.applyAction('SET_SWITCH', 'NFB', false);
          const offTick = stepClosedLoop(
            plantRef.current,
            solverRef.current,
            vmRef.current,
            lastOutputsRef.current,
            HEADLESS_DT_MS,
            hmiBridgeRef.current ?? undefined,
          );
          lastOutputsRef.current = offTick.plcOutputs;

          const remainingOutageMs = Math.max(0, outageMs - HEADLESS_DT_MS);
          vmRef.current.powerCycle(remainingOutageMs);
          hmiBridgeRef.current?.onPlcColdRestart();
          plantRef.current.applyAction('SET_SWITCH', 'NFB', true);

          let latestWiring = offTick.wiringPost;
          let latestHmiPowered = offTick.hmiPowered;
          for (let i = 0; i < 4; i += 1) {
            const bootTick = stepClosedLoop(
              plantRef.current,
              solverRef.current,
              vmRef.current,
              lastOutputsRef.current,
              HEADLESS_DT_MS,
              hmiBridgeRef.current ?? undefined,
            );
            latestWiring =
              bootTick.wiringPre.shortCircuit || !bootTick.wiringPre.ok
                ? bootTick.wiringPre
                : bootTick.wiringPost;
            latestHmiPowered = bootTick.hmiPowered;
            lastOutputsRef.current = bootTick.plcOutputs;
            if (latestWiring.shortCircuit) {
              setIsRunning(false);
              setIsPaused(false);
              break;
            }
          }

          const nextSnap = plantRef.current.getSnapshot();
          const nextMem = vmRef.current.getMemorySnapshot();
          setWiringResult(latestWiring);
          setPlantSnapshot(nextSnap);
          setPlcMemory(nextMem);
          if (hmiBridgeRef.current !== null) {
            setHmiPowered(latestHmiPowered ?? hmiBridgeRef.current.isPowered());
            setHmiSnapshot(hmiBridgeRef.current.readSnapshot(nextMem));
          }
        }
        return;
      }

      const handledByHmi =
        hmiBridgeRef.current?.applyAction(action, target, value) ?? false;
      if (!handledByHmi) {
        plantRef.current.applyAction(action, target, value);
        setPlantSnapshot(plantRef.current.getSnapshot());
      }
      if (hmiBridgeRef.current !== null) {
        setHmiSnapshot(
          hmiBridgeRef.current.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null),
        );
      }
      if (!isRunning || isPaused) {
        const res = solverRef.current.solve(
          plantRef.current.getPhysicalInputs(),
          lastOutputsRef.current,
        );
        setWiringResult(res);
      }
    },
    [compileState.dsl, isRunning, isPaused],
  );

  return {
    isRunning,
    isPaused,
    speedMultiplier,
    setSpeedMultiplier,
    startRun,
    pauseRun,
    resumeRun,
    togglePause,
    stopRun,
    resetMachine,
    fastForwardMs,
    dispatchAction,
    plantSnapshot,
    plcMemory,
    hmiSnapshot,
    hmiPowered,
    wiringResult,
    compiledDsl: compileState.dsl,
    dslText: compileState.text,
    compileError: compileState.error,
    buzzerSoundEnabled,
    setBuzzerSoundEnabled,
  };
}
