import type {
  PlantModel,
  Q1PlantSnapshot,
  Q3PlantSnapshot,
  Q4ModbusSlaveDevice,
  ServoMotionBridgeInput,
} from '@laddernet/core-plant';
import {
  CompileError,
  compileLadderToDsl,
  HmiRuntimeBridge,
  PlcVM,
  validateHmiConfig,
  type HmiScreenConfig,
  type LadderProgram,
  type PlcInstruction,
} from '@laddernet/core-plc';
import {
  createWiringSolver,
  type Netlist,
  type WiringSolveResult,
  type WiringSolver,
} from '@laddernet/core-wiring';
import { runComplianceChecks } from './compliance.js';
import { getQuestionCore } from './question-registry.js';
import {
  evaluateExtendedSignalWindow,
  type ExtendedSampleTick,
} from './signal-analyzer.js';
import type {
  CaseGradeResult,
  FailureReportItem,
  GradeOptions,
  GradeReport,
  TestStepExpect,
  TestbenchCase,
  TestbenchSuite,
} from './types.js';

interface ServoCapablePlant<TSnapshot> extends PlantModel<TSnapshot> {
  consumePendingMpgTicks(): number;
  syncContactorFeedback(
    plantLoads: Record<string, boolean>,
    servoWiring?: { sgGrounded: boolean; sonEnergized: boolean; opcPowered: boolean },
  ): boolean;
  stepServoMotion(
    plantLoads: Record<string, boolean>,
    bridge: ServoMotionBridgeInput | null,
    dtMs: number,
  ): void;
}

interface WeighingCapablePlant<TSnapshot> extends PlantModel<TSnapshot> {
  getModbusSlave(): Q4ModbusSlaveDevice;
  getDswValue(): number;
}

function isWeighingCapablePlant<TSnapshot>(
  plant: PlantModel<TSnapshot>,
): plant is WeighingCapablePlant<TSnapshot> {
  return 'getModbusSlave' in plant && 'getDswValue' in plant;
}

function isServoCapablePlant<TSnapshot>(
  plant: PlantModel<TSnapshot>,
): plant is ServoCapablePlant<TSnapshot> {
  return 'stepServoMotion' in plant && 'consumePendingMpgTicks' in plant;
}

function hasSlideSnapshot(snap: unknown): snap is Q3PlantSnapshot {
  return (
    typeof snap === 'object' &&
    snap !== null &&
    'slide' in snap &&
    typeof (snap as { slide?: unknown }).slide === 'object'
  );
}

/** Headless 批改強制鎖定步長（AGENT_RULES.md §2.4） */
export const HEADLESS_DT_MS = 20;

export interface ClosedLoopTickResult<TSnapshot = Q1PlantSnapshot> {
  wiringPre: WiringSolveResult;
  wiringPost: WiringSolveResult;
  plcOutputs: Record<string, boolean>;
  plantSnapshot: TSnapshot;
  /** 含 HMI 題目時回傳目前各 HMI 指示燈動作布林值（true=紅燈動作/異常，false=綠燈正常/熄滅） */
  hmiLampLoads?: Record<string, boolean>;
  /** HMI 是否受電線上（未接外掛 DC 24V 或 NFB OFF 時為 false） */
  hmiPowered?: boolean;
}

const MAX_CONTACTOR_CONVERGENCE_PASSES = 3;

/**
 * 單步三層閉迴路推進函式（供 Headless 批改與前端即時模擬共用，支援跨題泛化 PlantModel）：
 * 1. solveWiring #0（輸入取樣與安全／短路檢驗）
 * 2. NFB / AC 電源狀態判定：
 *    - 斷電中：呼叫 vm.powerOff()（停止掃描、強制 Y 全 OFF、熄滅 M8000）並歸零全部負載；
 *    - NFB OFF → ON 復電瞬間：自動呼叫 vm.powerCycle()（重觸發 M8002、保留積算計時器 T246–T255）
 * 3. PlcVM.step（嚴格三階段掃描）
 * 4. 動態接觸器收斂迴圈（最多 3 次不動點收斂）：同週期支援外部 MC 常閉互鎖與 PL 輔助接點指示
 * 5. plant.stepPhysics（推進物理模型狀態）
 */
export function stepClosedLoop<TSnapshot = Q1PlantSnapshot>(
  plant: PlantModel<TSnapshot>,
  netlistOrSolver: Netlist | WiringSolver,
  vm: PlcVM,
  prevPlcOutputs: Record<string, boolean>,
  dtMs: number,
  hmiBridge?: HmiRuntimeBridge,
): ClosedLoopTickResult<TSnapshot> {
  const solver: WiringSolver =
    'solve' in netlistOrSolver
      ? netlistOrSolver
      : createWiringSolver(netlistOrSolver);

  const mainPowerOn = plant.isMainPowerOn();
  const preInputs = plant.getPhysicalInputs();
  const wiringPre = solver.solve(preInputs, prevPlcOutputs);
  const plcAcMissing = wiringPre.diagnostics.some(
    (d) => d.code === 'MISSING_PLC_AC_POWER',
  );
  const hmiDcMissing = wiringPre.diagnostics.some(
    (d) => d.code === 'MISSING_HMI_DC_POWER',
  );
  const hasOnlyPowerMissingDiags =
    wiringPre.diagnostics.length > 0 &&
    wiringPre.diagnostics.every(
      (d) =>
        d.code === 'MISSING_PLC_AC_POWER' || d.code === 'MISSING_HMI_DC_POWER',
    );

  if (wiringPre.shortCircuit || (!wiringPre.ok && !hasOnlyPowerMissingDiags)) {
    if (hmiBridge !== undefined) {
      hmiBridge.setPowered(false);
    }
    return {
      wiringPre,
      wiringPost: wiringPre,
      plcOutputs: prevPlcOutputs,
      plantSnapshot: plant.getSnapshot(),
      ...(hmiBridge !== undefined
        ? {
            hmiLampLoads: hmiBridge.readCanonicalLampBooleans(vm.getMemorySnapshot()),
            hmiPowered: false,
          }
        : {}),
    };
  }

  // 主斷路器 NFB OFF 或 PLC 失電：停止 PLC 掃描、強制全輸出與物理負載歸零（HMI 亦同步離線）
  const plcPowered = mainPowerOn && !plcAcMissing;
  if (!plcPowered) {
    const offOutputs = vm.powerOff(dtMs);
    if (hmiBridge !== undefined) {
      hmiBridge.setPowered(false);
    }
    plant.syncContactorFeedback({});
    plant.stepPhysics({}, dtMs);
    const zeroLoads: Record<string, boolean> = {};
    for (const k of Object.keys(wiringPre.plantLoads)) {
      zeroLoads[k] = false;
    }
    const zeroInputs: Record<string, boolean> = {};
    for (const k of Object.keys(wiringPre.plcInputs)) {
      zeroInputs[k] = false;
    }
    const wiringOff: WiringSolveResult = {
      ...wiringPre,
      plcInputs: zeroInputs,
      plantLoads: zeroLoads,
    };
    return {
      wiringPre: wiringOff,
      wiringPost: wiringOff,
      plcOutputs: offOutputs,
      plantSnapshot: plant.getSnapshot(),
      ...(hmiBridge !== undefined
        ? {
            hmiLampLoads: hmiBridge.readCanonicalLampBooleans(vm.getMemorySnapshot()),
            hmiPowered: false,
          }
        : {}),
    };
  }

  const hmiPowered = mainPowerOn && !hmiDcMissing;
  if (hmiBridge !== undefined) {
    hmiBridge.setPowered(hmiPowered);
  }

  // NFB OFF → ON（或 PLC 重新受電）：自動執行冷重啟，清非積算元件並重新觸發 M8002
  if (!vm.isPowered()) {
    vm.powerCycle();
    if (hmiBridge !== undefined) {
      hmiBridge.onPlcColdRestart();
    }
  }

  // 掃描前由 HMI 注入按鈕 / 三段開關 / 數值輸入至 PLC 記憶體
  if (hmiBridge !== undefined) {
    hmiBridge.injectToVm(vm);
  }

  // Phase 5.1：若為伺服機台且手搖輪 MPG 接線完整，將待送有號格數饋入 C253 高速計數器
  if (isServoCapablePlant(plant)) {
    const mpgTicks = plant.consumePendingMpgTicks();
    if (mpgTicks !== 0 && wiringPre.servoChannel?.mpgPowered === true) {
      vm.feedHscTicks(253, mpgTicks);
    }
  }

  // Phase 6.1：若為秤重機台，註冊 FBs-1HLC5 從站並同步 4 位指撥值與 RS-485／DSW 接線健康狀態
  if (isWeighingCapablePlant(plant)) {
    vm.registerModbusSlave(plant.getModbusSlave());
    vm.setDswValue(plant.getDswValue());
    if (wiringPre.commChannel !== undefined) {
      vm.setCommChannelStatus({
        modulePowered: wiringPre.commChannel.modulePowered,
        rs485Connected: wiringPre.commChannel.rs485Connected,
        polarityReversed: wiringPre.commChannel.polarityReversed,
        dswWired: wiringPre.commChannel.dswWired,
        dswDataStartX: wiringPre.commChannel.dswDataStartX,
        dswStrobeStartY: wiringPre.commChannel.dswStrobeStartY,
      });
    }
  }

  const plcOutputs = vm.step(wiringPre.plcInputs, dtMs);

  let outputsChanged = false;
  for (const k in plcOutputs) {
    if (Boolean(plcOutputs[k]) !== Boolean(prevPlcOutputs[k])) {
      outputsChanged = true;
      break;
    }
  }
  if (!outputsChanged) {
    for (const k in prevPlcOutputs) {
      if (Boolean(prevPlcOutputs[k]) !== Boolean(plcOutputs[k])) {
        outputsChanged = true;
        break;
      }
    }
  }

  let curWiring = outputsChanged ? solver.solve(preInputs, plcOutputs) : wiringPre;
  const curHasOnlyHmiMissing =
    curWiring.diagnostics.length > 0 &&
    curWiring.diagnostics.every((d) => d.code === 'MISSING_HMI_DC_POWER');
  if (curWiring.shortCircuit || (!curWiring.ok && !curHasOnlyHmiMissing)) {
    return {
      wiringPre,
      wiringPost: curWiring,
      plcOutputs,
      plantSnapshot: plant.getSnapshot(),
      ...(hmiBridge !== undefined
        ? {
            hmiLampLoads: hmiBridge.readCanonicalLampBooleans(vm.getMemorySnapshot()),
            hmiPowered,
          }
        : {}),
    };
  }

  // 泛化接觸器輔助接點與伺服 RDY 不動點收斂
  for (let pass = 0; pass < MAX_CONTACTOR_CONVERGENCE_PASSES; pass += 1) {
    const mcChanged = isServoCapablePlant(plant)
      ? plant.syncContactorFeedback(curWiring.plantLoads, curWiring.servoChannel)
      : plant.syncContactorFeedback(curWiring.plantLoads);
    if (!mcChanged) {
      break;
    }
    curWiring = solver.solve(plant.getPhysicalInputs(), plcOutputs);
    const passOnlyHmiMissing =
      curWiring.diagnostics.length > 0 &&
      curWiring.diagnostics.every((d) => d.code === 'MISSING_HMI_DC_POWER');
    if (curWiring.shortCircuit || (!curWiring.ok && !passOnlyHmiMissing)) {
      return {
        wiringPre,
        wiringPost: curWiring,
        plcOutputs,
        plantSnapshot: plant.getSnapshot(),
        ...(hmiBridge !== undefined
          ? {
              hmiLampLoads: hmiBridge.readCanonicalLampBooleans(vm.getMemorySnapshot()),
              hmiPowered,
            }
          : {}),
      };
    }
  }

  if (isServoCapablePlant(plant)) {
    const sc = curWiring.servoChannel;
    const axisTel =
      sc !== undefined && sc.pulseAxis !== null
        ? vm.getAxisTelemetry(sc.pulseAxis)
        : null;
    plant.stepServoMotion(
      curWiring.plantLoads,
      sc !== undefined
        ? {
            opcPowered: sc.opcPowered,
            sgGrounded: sc.sgGrounded,
            sonEnergized: sc.sonEnergized,
            pulseWired: sc.pulseWired,
            dirWired: sc.dirWired,
            pulsesDelta: axisTel?.pulsesDelta ?? 0,
            freqHz: axisTel?.freqHz ?? 0,
          }
        : null,
      dtMs,
    );
  } else {
    plant.stepPhysics(curWiring.plantLoads, dtMs);
  }

  return {
    wiringPre,
    wiringPost: curWiring,
    plcOutputs,
    plantSnapshot: plant.getSnapshot(),
    ...(hmiBridge !== undefined
      ? {
          hmiLampLoads: hmiBridge.readCanonicalLampBooleans(vm.getMemorySnapshot()),
          hmiPowered,
        }
      : {}),
  };
}

function countExpectItems(expect: TestStepExpect | undefined): number {
  if (expect === undefined) return 0;
  const loadCount = expect.loads !== undefined ? Object.keys(expect.loads).length : 0;
  const flashCount = expect.flashing !== undefined ? Object.keys(expect.flashing).length : 0;
  const regCount = expect.registers !== undefined ? Object.keys(expect.registers).length : 0;
  const bitCount = expect.hmiBits !== undefined ? Object.keys(expect.hmiBits).length : 0;
  const hmiFlashCount =
    expect.hmiFlashing !== undefined ? Object.keys(expect.hmiFlashing).length : 0;
  let slideCount = 0;
  if (expect.slide !== undefined) {
    if (expect.slide.targetPosMm !== undefined) slideCount += 1;
    if (expect.slide.minPosMm !== undefined) slideCount += 1;
    if (expect.slide.maxPosMm !== undefined) slideCount += 1;
    if (expect.slide.direction !== undefined) slideCount += 1;
    if (expect.slide.rpm !== undefined) slideCount += 1;
    if (expect.slide.expectMoved === true) slideCount += 1;
    if (slideCount === 0) slideCount = 1;
  }
  return loadCount + flashCount + regCount + bitCount + hmiFlashCount + slideCount;
}

function resolveWindowMs(
  primaryExpect?: TestStepExpect,
  secondaryExpect?: TestStepExpect,
): number {
  const hasFlash =
    (primaryExpect?.flashing !== undefined &&
      Object.keys(primaryExpect.flashing).length > 0) ||
    (secondaryExpect?.flashing !== undefined &&
      Object.keys(secondaryExpect.flashing).length > 0) ||
    (primaryExpect?.hmiFlashing !== undefined &&
      Object.keys(primaryExpect.hmiFlashing).length > 0) ||
    (secondaryExpect?.hmiFlashing !== undefined &&
      Object.keys(secondaryExpect.hmiFlashing).length > 0);
  const defaultMs = hasFlash ? 2000 : 200;
  return Math.max(
    primaryExpect?.windowMs ?? defaultMs,
    secondaryExpect?.windowMs ?? defaultMs,
  );
}

function runSingleCase(
  questionId: string,
  solver: WiringSolver,
  instructions: ReadonlyArray<PlcInstruction>,
  testCase: TestbenchCase,
  hmiConfig?: HmiScreenConfig,
): { result: CaseGradeResult; simulatedMs: number } {
  const questionCore = getQuestionCore(questionId);
  const plant = questionCore.createPlant();
  const vm = new PlcVM(instructions);
  if (testCase.initialRtcClock !== undefined) {
    vm.setRtcClock(
      testCase.initialRtcClock.hour,
      testCase.initialRtcClock.minute,
      testCase.initialRtcClock.second,
    );
  }
  const hmiBridge =
    hmiConfig !== undefined ? new HmiRuntimeBridge(hmiConfig) : undefined;
  let lastPlcOutputs: Record<string, boolean> = {};
  let virtualTimeMs = 0;

  let primaryTotal = 0;
  let primaryFailed = 0;
  let secondaryTotal = 0;
  let secondaryFailed = 0;
  const failures: FailureReportItem[] = [];

  const advanceTicks = (
    ms: number,
    collectSamples: boolean,
    needsMemoryOrSlide = false,
  ): { samples: ExtendedSampleTick[]; fatal?: FailureReportItem } => {
    const ticks = Math.max(1, Math.round(ms / HEADLESS_DT_MS));
    const samples: ExtendedSampleTick[] = [];

    for (let t = 0; t < ticks; t += 1) {
      const tick = stepClosedLoop(
        plant,
        solver,
        vm,
        lastPlcOutputs,
        HEADLESS_DT_MS,
        hmiBridge,
      );
      const errWiring =
        tick.wiringPre.shortCircuit || !tick.wiringPre.ok
          ? tick.wiringPre
          : tick.wiringPost.shortCircuit || !tick.wiringPost.ok
            ? tick.wiringPost
            : null;
      if (errWiring !== null) {
        const diag = errWiring.diagnostics[0];
        return {
          samples,
          fatal: {
            caseName: testCase.caseName,
            stepIndex: -1,
            timeMs: virtualTimeMs + HEADLESS_DT_MS,
            tier: 'PRIMARY',
            failCode: diag?.code ?? 'WIRING_ERROR',
            errorMsg: diag?.message ?? '外部接線異常，模擬中止',
            failedComponent: diag?.involvedNodeIds?.[0] ?? 'WIRING',
            expected: '控制迴路無短路且極性正確',
            actual: diag?.code ?? 'WIRING_ERROR',
          },
        };
      }

      virtualTimeMs += HEADLESS_DT_MS;
      lastPlcOutputs = tick.plcOutputs;

      if (collectSamples) {
        const sample: ExtendedSampleTick = {
          loads: {
            ...tick.wiringPost.plantLoads,
            ...(plant.getDerivedLoads?.() ?? {}),
            ...(tick.hmiLampLoads ?? {}),
          },
        };
        if (needsMemoryOrSlide) {
          sample.memory = vm.getMemorySnapshot();
          if (hasSlideSnapshot(tick.plantSnapshot)) {
            sample.slide = tick.plantSnapshot.slide;
          }
        }
        samples.push(sample);
      }
    }

    return { samples };
  };

  for (let stepIdx = 0; stepIdx < testCase.steps.length; stepIdx += 1) {
    const step = testCase.steps[stepIdx];
    if (step === undefined) continue;

    // 1. 執行實體或 HMI 操作動作（特例：SET_RTC / POWER_CYCLE_OUTAGE）
    if (step.action === 'SET_RTC') {
      if (step.rtcClock !== undefined) {
        vm.setRtcClock(
          step.rtcClock.hour,
          step.rtcClock.minute,
          step.rtcClock.second,
        );
      } else if (typeof step.value === 'string') {
        const parts = step.value.split(':').map((p) => Number(p));
        if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
          vm.setRtcClock(parts[0]!, parts[1]!, parts[2]!);
        }
      }
    } else if (step.action === 'POWER_CYCLE_OUTAGE') {
      const rawOutage = typeof step.value === 'number' ? step.value : Number(step.value ?? 0);
      const outageMs = Number.isFinite(rawOutage) && rawOutage > 0 ? rawOutage : 0;
      plant.applyAction('SET_SWITCH', 'NFB', false);
      const offRes = advanceTicks(HEADLESS_DT_MS, false);
      if (offRes.fatal !== undefined) {
        offRes.fatal.stepIndex = stepIdx;
        primaryTotal += 1;
        primaryFailed += 1;
        failures.push(offRes.fatal);
        break;
      }
      // 扣除剛才斷電 1 步（20ms）已推進的 RTC，避免雙重計算
      const remainingOutageMs = Math.max(0, outageMs - HEADLESS_DT_MS);
      vm.powerCycle(remainingOutageMs);
      virtualTimeMs += remainingOutageMs;
      if (hmiBridge !== undefined) {
        hmiBridge.onPlcColdRestart();
      }
      plant.applyAction('SET_SWITCH', 'NFB', true);
      // 推進 4 個掃描（80ms）讓 M8002 冷重啟與首次 ADPRW Modbus 讀值（M21）完成
      const bootRes = advanceTicks(HEADLESS_DT_MS * 4, false);
      if (bootRes.fatal !== undefined) {
        bootRes.fatal.stepIndex = stepIdx;
        primaryTotal += 1;
        primaryFailed += 1;
        failures.push(bootRes.fatal);
        break;
      }
    } else if (step.action !== undefined && step.target !== undefined) {
      const handledByHmi =
        hmiBridge?.applyAction(step.action, step.target, step.value) ?? false;
      if (!handledByHmi) {
        plant.applyAction(step.action, step.target, step.value);
      }

      if (step.durationMs !== undefined && step.durationMs > 0) {
        const holdRes = advanceTicks(step.durationMs, false);
        if (holdRes.fatal !== undefined) {
          holdRes.fatal.stepIndex = stepIdx;
          primaryTotal += 1;
          primaryFailed += 1;
          failures.push(holdRes.fatal);
          break;
        }
        if (step.action === 'PRESS') {
          if (handledByHmi) {
            hmiBridge?.applyAction('RELEASE', step.target);
          } else {
            plant.applyAction('RELEASE', step.target);
          }
        }
      } else {
        // 推進 2~3 個掃描週期讓瞬時事件／ADPRW 通訊輪詢完成進入 PLC 與負載刷新
        const settleTicks =
          step.action === 'SET_WEIGHT' || step.action === 'SET_DSW' ? 3 : 2;
        const pulseRes = advanceTicks(HEADLESS_DT_MS * settleTicks, false);
        if (pulseRes.fatal !== undefined) {
          pulseRes.fatal.stepIndex = stepIdx;
          primaryTotal += 1;
          primaryFailed += 1;
          failures.push(pulseRes.fatal);
          break;
        }
      }
    }

    // 2. 推進等待時間
    if (step.waitMs !== undefined && step.waitMs > 0) {
      const waitRes = advanceTicks(step.waitMs, false);
      if (waitRes.fatal !== undefined) {
        waitRes.fatal.stepIndex = stepIdx;
        primaryTotal += 1;
        primaryFailed += 1;
        failures.push(waitRes.fatal);
        break;
      }
    }

    // 3. 解析主要 / 次要檢核條件（同時相容單軌 expect 與雙軌 primaryExpect/secondaryExpect）
    const primaryExpect =
      step.primaryExpect ??
      (step.expect !== undefined && (step.tier ?? 'PRIMARY') === 'PRIMARY'
        ? step.expect
        : undefined);
    const secondaryExpect =
      step.secondaryExpect ??
      (step.expect !== undefined && step.tier === 'SECONDARY'
        ? step.expect
        : undefined);

    if (primaryExpect === undefined && secondaryExpect === undefined) {
      continue;
    }

    const windowMs = resolveWindowMs(primaryExpect, secondaryExpect);
    const needsMemoryOrSlide =
      primaryExpect?.registers !== undefined ||
      primaryExpect?.slide !== undefined ||
      primaryExpect?.hmiBits !== undefined ||
      primaryExpect?.hmiFlashing !== undefined ||
      secondaryExpect?.registers !== undefined ||
      secondaryExpect?.slide !== undefined ||
      secondaryExpect?.hmiBits !== undefined ||
      secondaryExpect?.hmiFlashing !== undefined;
    const checkStartTimeMs = virtualTimeMs;
    const sampleRes = advanceTicks(windowMs, true, needsMemoryOrSlide);
    if (sampleRes.fatal !== undefined) {
      sampleRes.fatal.stepIndex = stepIdx;
      primaryTotal += 1;
      primaryFailed += 1;
      failures.push(sampleRes.fatal);
      break;
    }

    if (primaryExpect !== undefined) {
      const pCount = Math.max(1, countExpectItems(primaryExpect));
      primaryTotal += pCount;
      const pFailures = evaluateExtendedSignalWindow(
        sampleRes.samples,
        primaryExpect,
        HEADLESS_DT_MS,
        {
          caseName: testCase.caseName,
          stepIndex: stepIdx,
          timeMs: checkStartTimeMs,
          tier: 'PRIMARY',
          failCode: step.failCode ?? 'ERR_PRIMARY_MISMATCH',
          errorMsg: step.errorMsg ?? '主要功能（馬達／滑台定位）不符合官方規範',
        },
      );
      primaryFailed += pFailures.length;
      failures.push(...pFailures);
    }

    if (secondaryExpect !== undefined) {
      const rawSecChecks = Math.max(1, countExpectItems(secondaryExpect));
      const secWeight = step.secondaryWeight ?? rawSecChecks;
      secondaryTotal += secWeight;
      const sFailures = evaluateExtendedSignalWindow(
        sampleRes.samples,
        secondaryExpect,
        HEADLESS_DT_MS,
        {
          caseName: testCase.caseName,
          stepIndex: stepIdx,
          timeMs: checkStartTimeMs,
          tier: 'SECONDARY',
          failCode: step.failCode ?? 'ERR_SECONDARY_MISMATCH',
          errorMsg: step.errorMsg ?? '次要功能（燈號／閃爍／HMI 顯示／計時）不符合官方規範',
        },
      );
      if (sFailures.length > 0) {
        secondaryFailed += Math.min(secWeight, sFailures.length);
        failures.push(...sFailures);
      }
    }
  }

  return {
    simulatedMs: virtualTimeMs,
    result: {
      caseId: testCase.caseId ?? testCase.caseName,
      caseName: testCase.caseName,
      passed: primaryFailed === 0 && secondaryFailed === 0,
      primaryTotal,
      primaryFailed,
      secondaryTotal,
      secondaryFailed,
      failures,
    },
  };
}

/**
 * 執行整份題目 TestbenchSuite（含 §4 硬體合規探測與雙軌評分結算）。
 */
export function runTestbench(
  netlist: Netlist,
  program: LadderProgram,
  suite: TestbenchSuite,
  options?: GradeOptions,
): GradeReport {
  const startWall = options?.nowMs ? options.nowMs() : 0;

  let instructions: PlcInstruction[];
  try {
    instructions = compileLadderToDsl(program);
  } catch (err) {
    const message =
      err instanceof CompileError
        ? err.message
        : err instanceof Error
          ? err.message
          : String(err);
    const compileFailure: FailureReportItem = {
      caseName: 'PLC 程式編譯檢查',
      stepIndex: 0,
      timeMs: 0,
      tier: 'PRIMARY',
      failCode: 'ERR_COMPILE_FAILED',
      errorMsg: `階梯圖編譯失敗：${message}`,
      failedComponent: 'PLC_PROGRAM',
      expected: '合法的階梯圖 AST 與三菱 FX 八進位軟元件',
      actual: message,
    };
    const endWall = options?.nowMs ? options.nowMs() : 0;
    return {
      questionId: suite.questionId,
      passed: false,
      primaryTotal: 1,
      primaryPassed: 0,
      primaryFailed: 1,
      secondaryTotal: 0,
      secondaryPassed: 0,
      secondaryFailed: 0,
      secondaryMaxAllowed: suite.secondaryMaxAllowed,
      elapsedWallMs: Math.max(0, endWall - startWall),
      simulatedVirtualMs: 0,
      caseResults: [
        {
          caseId: '編譯',
          caseName: 'PLC 程式編譯檢查',
          passed: false,
          primaryTotal: 1,
          primaryFailed: 1,
          secondaryTotal: 0,
          secondaryFailed: 0,
          failures: [compileFailure],
        },
      ],
      failures: [compileFailure],
    };
  }

  const caseResults: CaseGradeResult[] = [];
  const allFailures: FailureReportItem[] = [];
  let primaryTotal = 0;
  let primaryFailed = 0;
  let secondaryTotal = 0;
  let secondaryFailed = 0;
  let simulatedVirtualMs = 0;

  // 1. 先執行各題硬體與接線合規檢核（Q1 §4 / Q2 §7 / Q3 §9）
  const questionCore = getQuestionCore(suite.questionId);
  const complianceConfig =
    suite.complianceChecks !== undefined
      ? {
          clauseLabel: questionCore.complianceClauseLabel,
          ...suite.complianceChecks,
        }
      : undefined;
  const compliance = runComplianceChecks(netlist, complianceConfig);
  if (compliance.total > 0) {
    primaryTotal += compliance.total;
    primaryFailed += compliance.failures.length;
    allFailures.push(...compliance.failures);
    caseResults.push({
      caseId: '合規',
      caseName: compliance.caseName,
      passed: compliance.failures.length === 0,
      primaryTotal: compliance.total,
      primaryFailed: compliance.failures.length,
      secondaryTotal: 0,
      secondaryFailed: 0,
      failures: compliance.failures,
    });
  }

  // 1B. 若為須考驗考生自繪 HMI 之題目（第 2 題），執行靜態 HMI 合規檢查（第 3 題內建 HMI 無須此關卡檢核）
  if (options?.hmiConfig !== undefined && suite.questionId === 'q2') {
    const hmiAudit = validateHmiConfig(options.hmiConfig, suite.questionId);
    const hmiFailures: FailureReportItem[] = hmiAudit.checks
      .filter((c) => !c.passed)
      .map((c, idx) => ({
        caseName: '人機介面（HMI）畫面與元件合規檢核',
        stepIndex: idx,
        timeMs: 0,
        tier: 'PRIMARY',
        failCode: `ERR_HMI_${c.id}`,
        errorMsg: `${c.title}：${c.detail}`,
        failedComponent: 'HMI',
        expected: '符合官方人機介面規格（14 處文字、紅綠配色、7 燈 2 鈕 1 切換開關）',
        actual: c.detail,
      }));
    primaryTotal += hmiAudit.totalCount;
    primaryFailed += hmiFailures.length;
    allFailures.push(...hmiFailures);
    caseResults.push({
      caseId: 'HMI',
      caseName: '人機介面（HMI）畫面與元件合規檢核',
      passed: hmiFailures.length === 0,
      primaryTotal: hmiAudit.totalCount,
      primaryFailed: hmiFailures.length,
      secondaryTotal: 0,
      secondaryFailed: 0,
      failures: hmiFailures,
    });
  }

  // 2. 預編譯一次 Netlist 求解器，並依序執行所有 TestbenchCase（各案以全新 Plant + VM 隔離）
  const sharedSolver = createWiringSolver(netlist);
  for (const testCase of suite.cases) {
    const { result, simulatedMs } = runSingleCase(
      suite.questionId,
      sharedSolver,
      instructions,
      testCase,
      options?.hmiConfig,
    );
    simulatedVirtualMs += simulatedMs;
    primaryTotal += result.primaryTotal;
    primaryFailed += result.primaryFailed;
    secondaryTotal += result.secondaryTotal;
    secondaryFailed += result.secondaryFailed;
    caseResults.push(result);
    allFailures.push(...result.failures);
  }

  const endWall = options?.nowMs ? options.nowMs() : 0;
  const passed =
    primaryFailed === 0 && secondaryFailed <= suite.secondaryMaxAllowed;

  return {
    questionId: suite.questionId,
    passed,
    primaryTotal,
    primaryPassed: Math.max(0, primaryTotal - primaryFailed),
    primaryFailed,
    secondaryTotal,
    secondaryPassed: Math.max(0, secondaryTotal - secondaryFailed),
    secondaryFailed,
    secondaryMaxAllowed: suite.secondaryMaxAllowed,
    elapsedWallMs: Math.max(0, endWall - startWall),
    simulatedVirtualMs,
    caseResults,
    failures: allFailures,
  };
}
