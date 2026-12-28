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
export type AnyPlantSnapshot = Q1PlantSnapshot | Q2PlantSnapshot;

export interface SimulationLoopOptions {
  /** 是否於掛載時自動啟動待機（供獨立「題目動作導覽」沙盒使用） */
  autoStart?: boolean;
  /** 含 HMI 題目（如第 2 題）傳入目前 HMI 畫面組態 */
  hmiConfig?: HmiScreenConfig | null;
}

export interface SimulationController {
  /** 模擬工作階段是否處於啟動中（包含活躍運轉與暫停定格） */
  isRunning: boolean;
  /** 是否處於手動／自動暫停定格狀態（不重置機台，凍結時間、工件／水位與計時器） */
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
   * 確保積算計時器、輸送帶物理位移與水塔水位 100% 精準一致（絕不單步傳入大 dt）。
   */
  fastForwardMs: (durationMs: number) => {
    plantSnapshot: AnyPlantSnapshot;
    plcMemory: PlcMemory | null;
    hmiSnapshot: HmiRuntimeSnapshot | null;
  };
  dispatchAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => void;
  plantSnapshot: AnyPlantSnapshot;
  hmiSnapshot: HmiRuntimeSnapshot | null;
  hmiPowered: boolean;
  plcMemory: PlcMemory | null;
  wiringResult: WiringSolveResult;
  compiledDsl: PlcInstruction[] | null;
  dslText: string;
  compileError: string | null;
  buzzerSoundEnabled: boolean;
  setBuzzerSoundEnabled: (enabled: boolean) => void;
}

/**
 * 瀏覽器即時閉迴路模擬 Hook（Phase 4.2 多題泛化支援 Q1 / Q2 + HmiRuntimeBridge）：
 * - 外層採用 requestAnimationFrame + performance.now()，固定 20ms 子步長累加器驅動 stepClosedLoop()；
 * - 透過 getQuestionCore(questionId).createPlant() 動態建立對應物理機台，切題時安全重建；
 * - 若傳入 options.hmiConfig，自動掛接 HmiRuntimeBridge 並在每一掃描前後注入／讀取 HMI 狀態。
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

  const plantRef = useRef<PlantModel>(
    getQuestionCore(questionId).createPlant(),
  );
  const plantQuestionIdRef = useRef<string>(questionId);
  const hmiBridgeRef = useRef<HmiRuntimeBridge | undefined>(
    hmiConfig !== null ? new HmiRuntimeBridge(hmiConfig) : undefined,
  );
  const vmRef = useRef<PlcVM | null>(null);
  const lastOutputsRef = useRef<Record<string, boolean>>({});
  const solverRef = useRef<WiringSolver>(createWiringSolver(netlist));
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const speedRef = useRef<SimSpeedMultiplier>(1);
  speedRef.current = speedMultiplier;

  // 若切換題目，同步重建對應實體機台模型（避免 Q1/Q2 snapshot 型別錯位）
  if (plantQuestionIdRef.current !== questionId) {
    plantQuestionIdRef.current = questionId;
    plantRef.current = getQuestionCore(questionId).createPlant();
    lastOutputsRef.current = {};
    hmiBridgeRef.current =
      hmiConfig !== null ? new HmiRuntimeBridge(hmiConfig) : undefined;
  }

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

  const [plantSnapshot, setPlantSnapshot] = useState<AnyPlantSnapshot>(
    () => plantRef.current.getSnapshot() as AnyPlantSnapshot,
  );
  const [plcMemory, setPlcMemory] = useState<PlcMemory | null>(null);
  const [wiringResult, setWiringResult] = useState<WiringSolveResult>(() =>
    solverRef.current.solve(plantRef.current.getPhysicalInputs(), {}),
  );
  const [hmiSnapshot, setHmiSnapshot] = useState<HmiRuntimeSnapshot | null>(
    () =>
      hmiBridgeRef.current !== undefined
        ? hmiBridgeRef.current.readSnapshot(null)
        : null,
  );
  const [hmiPowered, setHmiPowered] = useState<boolean>(false);

  const computeHmiPoweredFromWiring = useCallback(
    (wr: WiringSolveResult): boolean => {
      if (hmiConfig === null) return false;
      const missing = wr.diagnostics.some(
        (d) => d.code === 'MISSING_HMI_DC_POWER',
      );
      return plantRef.current.isMainPowerOn() && !missing && !wr.shortCircuit;
    },
    [hmiConfig],
  );

  // 題目 ID 變更時重置模擬狀態並刷新 snapshot
  useEffect(() => {
    setIsRunning(false);
    setIsPaused(false);
    const snap = plantRef.current.getSnapshot() as AnyPlantSnapshot;
    setPlantSnapshot(snap);
    const freshSolve = solverRef.current.solve(
      plantRef.current.getPhysicalInputs(),
      {},
    );
    setWiringResult(freshSolve);
    const pwr = computeHmiPoweredFromWiring(freshSolve);
    setHmiPowered(pwr);
    if (hmiBridgeRef.current !== undefined) {
      hmiBridgeRef.current.setPowered(pwr);
      setHmiSnapshot(hmiBridgeRef.current.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null));
    } else {
      setHmiSnapshot(null);
    }
  }, [questionId, computeHmiPoweredFromWiring]);

  // HMI 組態更新時重建 HmiRuntimeBridge
  useEffect(() => {
    if (hmiConfig === null) {
      hmiBridgeRef.current = undefined;
      setHmiSnapshot(null);
      setHmiPowered(false);
      return;
    }
    const bridge = new HmiRuntimeBridge(hmiConfig);
    const pwr = computeHmiPoweredFromWiring(
      solverRef.current.solve(
        plantRef.current.getPhysicalInputs(),
        lastOutputsRef.current,
      ),
    );
    bridge.setPowered(pwr);
    hmiBridgeRef.current = bridge;
    setHmiPowered(pwr);
    setHmiSnapshot(bridge.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null));
  }, [hmiConfig, computeHmiPoweredFromWiring]);

  // Netlist 變更時立即重建編譯求解器並即時檢驗短路／極性／HMI 受電
  useEffect(() => {
    const nextSolver = createWiringSolver(netlist);
    solverRef.current = nextSolver;
    const immediate = nextSolver.solve(
      plantRef.current.getPhysicalInputs(),
      lastOutputsRef.current,
    );
    setWiringResult(immediate);
    const pwr = computeHmiPoweredFromWiring(immediate);
    setHmiPowered(pwr);
    if (hmiBridgeRef.current !== undefined) {
      hmiBridgeRef.current.setPowered(pwr);
      setHmiSnapshot(
        hmiBridgeRef.current.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null),
      );
    }
    if (immediate.shortCircuit) {
      setIsRunning(false);
      setIsPaused(false);
    }
  }, [netlist, computeHmiPoweredFromWiring]);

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
    if (hmiBridgeRef.current !== undefined) {
      setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
    }
  }, [compileState.dsl]);

  // 選配 Web Audio API 蜂鳴器音效（暫停定格、停止或卸載時一律立刻靜音）
  const buzzerActive = Boolean(plantSnapshot.loads.BZ);
  useEffect(() => {
    const shouldBeep = buzzerSoundEnabled && isRunning && !isPaused && buzzerActive;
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
  }, [buzzerSoundEnabled, isRunning, isPaused, buzzerActive]);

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

        const tick = stepClosedLoop<AnyPlantSnapshot>(
          plantRef.current as PlantModel<AnyPlantSnapshot>,
          solverRef.current,
          vm,
          lastOutputsRef.current,
          HEADLESS_DT_MS,
          hmiBridgeRef.current,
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
        setPlantSnapshot(plantRef.current.getSnapshot() as AnyPlantSnapshot);
        const mem = vmRef.current?.getMemorySnapshot() ?? null;
        if (mem !== null) {
          setPlcMemory(mem);
        }
        if (hmiBridgeRef.current !== undefined) {
          if (latestHmiPowered !== undefined) {
            setHmiPowered(latestHmiPowered);
          }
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
      if (hmiBridgeRef.current !== undefined) {
        hmiBridgeRef.current.onPlcColdRestart();
      }
      const boot = stepClosedLoop<AnyPlantSnapshot>(
        plantRef.current as PlantModel<AnyPlantSnapshot>,
        solverRef.current,
        vmRef.current,
        {},
        HEADLESS_DT_MS,
        hmiBridgeRef.current,
      );
      lastOutputsRef.current = boot.plcOutputs;
      const mem = vmRef.current.getMemorySnapshot();
      setWiringResult(boot.wiringPost);
      setPlantSnapshot(boot.plantSnapshot);
      setPlcMemory(mem);
      if (hmiBridgeRef.current !== undefined) {
        setHmiPowered(Boolean(boot.hmiPowered));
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
    setPlantSnapshot(plantRef.current.getSnapshot() as AnyPlantSnapshot);
    if (hmiBridgeRef.current !== undefined) {
      hmiBridgeRef.current.setPowered(false);
      setHmiPowered(false);
      setHmiSnapshot(hmiBridgeRef.current.readSnapshot(null));
    }
  }, []);

  const resetMachine = useCallback(
    (opts?: { restartRun?: boolean; paused?: boolean }) => {
      setIsRunning(false);
      setIsPaused(false);
      plantRef.current.reset();
      lastOutputsRef.current = {};
      if (hmiConfig !== null) {
        hmiBridgeRef.current = new HmiRuntimeBridge(hmiConfig);
      }
      if (compileState.dsl !== null) {
        vmRef.current = new PlcVM(compileState.dsl);
        if (opts?.restartRun) {
          const boot = stepClosedLoop<AnyPlantSnapshot>(
            plantRef.current as PlantModel<AnyPlantSnapshot>,
            solverRef.current,
            vmRef.current,
            {},
            HEADLESS_DT_MS,
            hmiBridgeRef.current,
          );
          lastOutputsRef.current = boot.plcOutputs;
          const mem = vmRef.current.getMemorySnapshot();
          setWiringResult(boot.wiringPost);
          setPlantSnapshot(boot.plantSnapshot);
          setPlcMemory(mem);
          if (hmiBridgeRef.current !== undefined) {
            setHmiPowered(Boolean(boot.hmiPowered));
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
        if (hmiBridgeRef.current !== undefined) {
          const fresh = solverRef.current.solve(
            plantRef.current.getPhysicalInputs(),
            {},
          );
          const pwr = computeHmiPoweredFromWiring(fresh);
          hmiBridgeRef.current.setPowered(pwr);
          setHmiPowered(pwr);
          setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
        }
      }
      const freshSolve = solverRef.current.solve(
        plantRef.current.getPhysicalInputs(),
        {},
      );
      setWiringResult(freshSolve);
      setPlantSnapshot(plantRef.current.getSnapshot() as AnyPlantSnapshot);
    },
    [compileState.dsl, hmiConfig, computeHmiPoweredFromWiring],
  );

  const fastForwardMs = useCallback(
    (durationMs: number) => {
      if (compileState.dsl === null) {
        return {
          plantSnapshot: plantRef.current.getSnapshot() as AnyPlantSnapshot,
          plcMemory: vmRef.current?.getMemorySnapshot() ?? null,
          hmiSnapshot: hmiBridgeRef.current?.readSnapshot(null) ?? null,
        };
      }
      if (vmRef.current === null) {
        vmRef.current = new PlcVM(compileState.dsl);
        lastOutputsRef.current = {};
      }
      const totalSteps = Math.max(0, Math.round(durationMs / HEADLESS_DT_MS));
      let latestWiring: WiringSolveResult | null = null;
      let latestHmiPwr: boolean | undefined;
      for (let i = 0; i < totalSteps; i += 1) {
        const tick = stepClosedLoop<AnyPlantSnapshot>(
          plantRef.current as PlantModel<AnyPlantSnapshot>,
          solverRef.current,
          vmRef.current,
          lastOutputsRef.current,
          HEADLESS_DT_MS,
          hmiBridgeRef.current,
        );
        latestWiring =
          tick.wiringPre.shortCircuit || !tick.wiringPre.ok
            ? tick.wiringPre
            : tick.wiringPost;
        latestHmiPwr = tick.hmiPowered;
        lastOutputsRef.current = tick.plcOutputs;
        if (latestWiring.shortCircuit) {
          setIsRunning(false);
          setIsPaused(false);
          break;
        }
      }
      const nextSnap = plantRef.current.getSnapshot() as AnyPlantSnapshot;
      const nextMem = vmRef.current.getMemorySnapshot();
      const nextHmi = hmiBridgeRef.current?.readSnapshot(nextMem) ?? null;
      if (latestWiring !== null) setWiringResult(latestWiring);
      if (latestHmiPwr !== undefined) setHmiPowered(latestHmiPwr);
      setPlantSnapshot(nextSnap);
      setPlcMemory(nextMem);
      setHmiSnapshot(nextHmi);
      return { plantSnapshot: nextSnap, plcMemory: nextMem, hmiSnapshot: nextHmi };
    },
    [compileState.dsl],
  );

  const dispatchAction = useCallback(
    (action: PhysicalActionType, target: string, value?: string | boolean) => {
      // 先嘗試由 HmiRuntimeBridge 處理（PB1 / PB2 / COS1）
      const handledByHmi =
        hmiBridgeRef.current !== undefined &&
        hmiBridgeRef.current.applyAction(action, target, value);

      if (handledByHmi) {
        const mem = vmRef.current?.getMemorySnapshot() ?? null;
        if (hmiBridgeRef.current !== undefined) {
          setHmiSnapshot(hmiBridgeRef.current.readSnapshot(mem));
        }
        return;
      }

      plantRef.current.applyAction(action, target, value);
      setPlantSnapshot(plantRef.current.getSnapshot() as AnyPlantSnapshot);
      if (!isRunning || isPaused) {
        const res = solverRef.current.solve(
          plantRef.current.getPhysicalInputs(),
          lastOutputsRef.current,
        );
        setWiringResult(res);
        const pwr = computeHmiPoweredFromWiring(res);
        setHmiPowered(pwr);
        if (hmiBridgeRef.current !== undefined) {
          hmiBridgeRef.current.setPowered(pwr);
          setHmiSnapshot(
            hmiBridgeRef.current.readSnapshot(vmRef.current?.getMemorySnapshot() ?? null),
          );
        }
      }
    },
    [isRunning, isPaused, computeHmiPoweredFromWiring],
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
    hmiSnapshot,
    hmiPowered,
    plcMemory,
    wiringResult,
    compiledDsl: compileState.dsl,
    dslText: compileState.text,
    compileError: compileState.error,
    buzzerSoundEnabled,
    setBuzzerSoundEnabled,
  };
}
