import {
  HEADLESS_DT_MS,
  stepClosedLoop,
} from '@laddernet/core-grader';
import {
  Q1PlantModel,
  type PhysicalActionType,
  type Q1PlantSnapshot,
} from '@laddernet/core-plant';
import {
  CompileError,
  compileLadderToDsl,
  formatDslToText,
  PlcVM,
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

export interface SimulationLoopOptions {
  /** 是否於掛載時自動啟動待機（供獨立「題目動作導覽」沙盒使用） */
  autoStart?: boolean;
}

export interface SimulationController {
  /** 模擬工作階段是否處於啟動中（包含活躍運轉與暫停定格） */
  isRunning: boolean;
  /** Phase 3.3：是否處於手動／自動暫停定格狀態（不重置機台，凍結時間、工件與計時器） */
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
   * 確保積算計時器 T250–T254 與三段輸送帶物理位移 100% 精準一致（絕不單步傳入大 dt）。
   */
  fastForwardMs: (durationMs: number) => {
    plantSnapshot: Q1PlantSnapshot;
    plcMemory: PlcMemory | null;
  };
  dispatchAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => void;
  plantSnapshot: Q1PlantSnapshot;
  plcMemory: PlcMemory | null;
  wiringResult: WiringSolveResult;
  compiledDsl: PlcInstruction[] | null;
  dslText: string;
  compileError: string | null;
  buzzerSoundEnabled: boolean;
  setBuzzerSoundEnabled: (enabled: boolean) => void;
}

/**
 * 瀏覽器即時閉迴路模擬 Hook：
 * - 外層採用 requestAnimationFrame + performance.now()，並以固定 20ms 子步長累加器驅動 vm.step()
 *   （避免瀏覽器分頁降頻造成計時飄移與 M8012 混疊）。
 * - Phase 3.3 支援真正的 PAUSE / RESUME 定格（凍結時間累加器、T250–T254、工件座標並靜音蜂鳴器）、
 *   1x/2x/4x 倍速以及嚴格 20ms 步長 fastForwardMs()。
 */
export function useSimulationLoop(
  netlist: Netlist,
  program: LadderProgram,
  options?: SimulationLoopOptions,
): SimulationController {
  const autoStart = options?.autoStart === true;

  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<SimSpeedMultiplier>(1);
  const [buzzerSoundEnabled, setBuzzerSoundEnabled] = useState(false);

  const plantRef = useRef<Q1PlantModel>(new Q1PlantModel());
  const vmRef = useRef<PlcVM | null>(null);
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

  const [plantSnapshot, setPlantSnapshot] = useState<Q1PlantSnapshot>(() =>
    plantRef.current.getSnapshot(),
  );
  const [plcMemory, setPlcMemory] = useState<PlcMemory | null>(null);
  const [wiringResult, setWiringResult] = useState<WiringSolveResult>(() =>
    solverRef.current.solve(plantRef.current.getPhysicalInputs(), {}),
  );

  // Netlist 變更時立即重建編譯求解器並即時檢驗短路／極性
  useEffect(() => {
    const nextSolver = createWiringSolver(netlist);
    solverRef.current = nextSolver;
    const immediate = nextSolver.solve(
      plantRef.current.getPhysicalInputs(),
      lastOutputsRef.current,
    );
    setWiringResult(immediate);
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
    setPlcMemory(vmRef.current.getMemorySnapshot());
  }, [compileState.dsl]);

  // 選配 Web Audio API 蜂鳴器音效（暫停定格、停止或卸載時一律立刻靜音）
  useEffect(() => {
    const shouldBeep =
      buzzerSoundEnabled && isRunning && !isPaused && plantSnapshot.loads.BZ;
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
  }, [buzzerSoundEnabled, isRunning, isPaused, plantSnapshot.loads.BZ]);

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
      let trippedShort = false;

      // 每幀上限 20 個 20ms 子步長（400ms 模擬時間），維持瀏覽器流暢不卡頓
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
        );
        accumulatorMs -= HEADLESS_DT_MS;
        stepsThisFrame += 1;

        latestWiring =
          tick.wiringPre.shortCircuit || !tick.wiringPre.ok
            ? tick.wiringPre
            : tick.wiringPost;
        lastOutputsRef.current = tick.plcOutputs;

        if (latestWiring.shortCircuit) {
          trippedShort = true;
          break;
        }
      }

      if (latestWiring !== null) {
        setWiringResult(latestWiring);
        setPlantSnapshot(plantRef.current.getSnapshot());
        if (vmRef.current !== null) {
          setPlcMemory(vmRef.current.getMemorySnapshot());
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
      // 立即執行第 0 掃描週期讓待機燈（PL4）立刻點亮
      const boot = stepClosedLoop(
        plantRef.current,
        solverRef.current,
        vmRef.current,
        {},
        HEADLESS_DT_MS,
      );
      lastOutputsRef.current = boot.plcOutputs;
      setWiringResult(boot.wiringPost);
      setPlantSnapshot(boot.plantSnapshot);
      setPlcMemory(vmRef.current.getMemorySnapshot());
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
          );
          lastOutputsRef.current = boot.plcOutputs;
          setWiringResult(boot.wiringPost);
          setPlantSnapshot(boot.plantSnapshot);
          setPlcMemory(vmRef.current.getMemorySnapshot());
          if (!boot.wiringPost.shortCircuit) {
            setIsRunning(true);
            setIsPaused(opts.paused === true);
          }
          return;
        }
        setPlcMemory(vmRef.current.getMemorySnapshot());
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
        };
      }
      if (vmRef.current === null) {
        vmRef.current = new PlcVM(compileState.dsl);
        lastOutputsRef.current = {};
      }
      const totalSteps = Math.max(0, Math.round(durationMs / HEADLESS_DT_MS));
      let latestWiring: WiringSolveResult | null = null;
      for (let i = 0; i < totalSteps; i += 1) {
        const tick = stepClosedLoop(
          plantRef.current,
          solverRef.current,
          vmRef.current,
          lastOutputsRef.current,
          HEADLESS_DT_MS,
        );
        latestWiring =
          tick.wiringPre.shortCircuit || !tick.wiringPre.ok
            ? tick.wiringPre
            : tick.wiringPost;
        lastOutputsRef.current = tick.plcOutputs;
        if (latestWiring.shortCircuit) {
          setIsRunning(false);
          setIsPaused(false);
          break;
        }
      }
      const nextSnap = plantRef.current.getSnapshot();
      const nextMem = vmRef.current.getMemorySnapshot();
      if (latestWiring !== null) setWiringResult(latestWiring);
      setPlantSnapshot(nextSnap);
      setPlcMemory(nextMem);
      return { plantSnapshot: nextSnap, plcMemory: nextMem };
    },
    [compileState.dsl],
  );

  const dispatchAction = useCallback(
    (action: PhysicalActionType, target: string, value?: string | boolean) => {
      plantRef.current.applyAction(action, target, value);
      setPlantSnapshot(plantRef.current.getSnapshot());
      if (!isRunning || isPaused) {
        const res = solverRef.current.solve(
          plantRef.current.getPhysicalInputs(),
          lastOutputsRef.current,
        );
        setWiringResult(res);
      }
    },
    [isRunning, isPaused],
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
    wiringResult,
    compiledDsl: compileState.dsl,
    dslText: compileState.text,
    compileError: compileState.error,
    buzzerSoundEnabled,
    setBuzzerSoundEnabled,
  };
}
