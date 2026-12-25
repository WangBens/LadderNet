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

export interface SimulationController {
  isRunning: boolean;
  startRun: () => void;
  stopRun: () => void;
  resetMachine: () => void;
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
 * - 任何接線變更皆即時執行 solveWiring()，短路時立刻鎖定中止。
 */
export function useSimulationLoop(
  netlist: Netlist,
  program: LadderProgram,
): SimulationController {
  const [isRunning, setIsRunning] = useState(false);
  const [buzzerSoundEnabled, setBuzzerSoundEnabled] = useState(false);

  const plantRef = useRef<Q1PlantModel>(new Q1PlantModel());
  const vmRef = useRef<PlcVM | null>(null);
  const lastOutputsRef = useRef<Record<string, boolean>>({});
  const solverRef = useRef<WiringSolver>(createWiringSolver(netlist));
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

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
    }
  }, [netlist]);

  // 程式變更時同步更新 VM（若正在 RUN 則安全切換回 STOP 避免熱置換不一致）
  useEffect(() => {
    if (compileState.dsl === null) {
      vmRef.current = null;
      setIsRunning(false);
      return;
    }
    vmRef.current = new PlcVM(compileState.dsl);
    lastOutputsRef.current = {};
    setPlcMemory(vmRef.current.getMemorySnapshot());
  }, [compileState.dsl]);

  // 選配 Web Audio API 蜂鳴器音效
  useEffect(() => {
    const shouldBeep = buzzerSoundEnabled && isRunning && plantSnapshot.loads.BZ;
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
  }, [buzzerSoundEnabled, isRunning, plantSnapshot.loads.BZ]);

  useEffect(() => {
    return () => {
      try {
        oscRef.current?.stop();
        void audioCtxRef.current?.close();
      } catch {
        // ignore audio teardown errors
      }
    };
  }, []);

  // 主模擬迴圈：requestAnimationFrame + performance.now() + 固定 20ms 子步長累加器
  useEffect(() => {
    if (!isRunning || compileState.dsl === null) {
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
      // 限制單幀最大時間差為 100ms（防分頁休眠回復暴衝）
      const rawDt = Math.max(0, Math.min(now - lastTimestamp, 100));
      lastTimestamp = now;
      accumulatorMs += rawDt;

      let latestWiring: WiringSolveResult | null = null;
      let trippedShort = false;

      while (accumulatorMs >= HEADLESS_DT_MS) {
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
        return;
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, compileState.dsl]);

  const startRun = useCallback(() => {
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
    }
  }, [compileState.dsl]);

  const stopRun = useCallback(() => {
    setIsRunning(false);
    lastOutputsRef.current = {};
    plantRef.current.stepPhysics({}, 0);
    setPlantSnapshot(plantRef.current.getSnapshot());
  }, []);

  const resetMachine = useCallback(() => {
    setIsRunning(false);
    plantRef.current.reset();
    lastOutputsRef.current = {};
    if (compileState.dsl !== null) {
      vmRef.current = new PlcVM(compileState.dsl);
      setPlcMemory(vmRef.current.getMemorySnapshot());
    }
    const freshSolve = solverRef.current.solve(
      plantRef.current.getPhysicalInputs(),
      {},
    );
    setWiringResult(freshSolve);
    setPlantSnapshot(plantRef.current.getSnapshot());
  }, [compileState.dsl]);

  const dispatchAction = useCallback(
    (action: PhysicalActionType, target: string, value?: string | boolean) => {
      plantRef.current.applyAction(action, target, value);
      setPlantSnapshot(plantRef.current.getSnapshot());
      if (!isRunning) {
        const res = solverRef.current.solve(
          plantRef.current.getPhysicalInputs(),
          lastOutputsRef.current,
        );
        setWiringResult(res);
      }
    },
    [isRunning],
  );

  return {
    isRunning,
    startRun,
    stopRun,
    resetMachine,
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
