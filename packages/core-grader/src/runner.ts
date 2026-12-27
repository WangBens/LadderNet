import { Q1PlantModel, type Q1PlantSnapshot } from '@laddernet/core-plant';
import {
  CompileError,
  compileLadderToDsl,
  PlcVM,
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
import { evaluateSignalWindow } from './signal-analyzer.js';
import type {
  CaseGradeResult,
  FailureReportItem,
  GradeOptions,
  GradeReport,
  TestStepExpect,
  TestbenchCase,
  TestbenchSuite,
} from './types.js';

/** Headless 批改強制鎖定步長（AGENT_RULES.md §2.4） */
export const HEADLESS_DT_MS = 20;

export interface ClosedLoopTickResult {
  wiringPre: WiringSolveResult;
  wiringPost: WiringSolveResult;
  plcOutputs: Record<string, boolean>;
  plantSnapshot: Q1PlantSnapshot;
}

/**
 * 單步三層閉迴路推進函式（供 Headless 批改與前端即時模擬共用）：
 * 1. solveWiring #0（輸入取樣）
 * 2. PlcVM.step（嚴格三階段掃描）
 * 3. solveWiring #1（計算 MC 線圈激磁）
 * 4. plant.syncContactorFeedback（單週期內同步 MC 輔助接點狀態）
 * 5. solveWiring #2（收斂 PL1~PL3 最終燈號）
 * 6. plant.stepPhysics（推進馬達與三段輸送帶物理狀態）
 */
export function stepClosedLoop(
  plant: Q1PlantModel,
  netlistOrSolver: Netlist | WiringSolver,
  vm: PlcVM,
  prevPlcOutputs: Record<string, boolean>,
  dtMs: number,
): ClosedLoopTickResult {
  const solver: WiringSolver =
    'solve' in netlistOrSolver
      ? netlistOrSolver
      : createWiringSolver(netlistOrSolver);

  const preInputs = plant.getPhysicalInputs();
  const wiringPre = solver.solve(preInputs, prevPlcOutputs);
  if (wiringPre.shortCircuit || !wiringPre.ok) {
    return {
      wiringPre,
      wiringPost: wiringPre,
      plcOutputs: prevPlcOutputs,
      plantSnapshot: plant.getSnapshot(),
    };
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

  const postPass1 = outputsChanged ? solver.solve(preInputs, plcOutputs) : wiringPre;
  if (postPass1.shortCircuit || !postPass1.ok) {
    return {
      wiringPre,
      wiringPost: postPass1,
      plcOutputs,
      plantSnapshot: plant.getSnapshot(),
    };
  }

  // 同步 MC1~MC3 輔助接點；僅在接觸器狀態變更時才需第二次求解，確保同週期收斂且零浪費
  const mcChanged =
    Boolean(postPass1.plantLoads.MC1) !== Boolean(preInputs.MC1) ||
    Boolean(postPass1.plantLoads.MC2) !== Boolean(preInputs.MC2) ||
    Boolean(postPass1.plantLoads.MC3) !== Boolean(preInputs.MC3);

  plant.syncContactorFeedback(postPass1.plantLoads);
  const wiringPost = mcChanged
    ? solver.solve(plant.getPhysicalInputs(), plcOutputs)
    : postPass1;
  if (wiringPost.shortCircuit || !wiringPost.ok) {
    return {
      wiringPre,
      wiringPost,
      plcOutputs,
      plantSnapshot: plant.getSnapshot(),
    };
  }

  plant.stepPhysics(wiringPost.plantLoads, dtMs);

  return {
    wiringPre,
    wiringPost,
    plcOutputs,
    plantSnapshot: plant.getSnapshot(),
  };
}

function countExpectItems(expect: TestStepExpect | undefined): number {
  if (expect === undefined) return 0;
  const loadCount = expect.loads !== undefined ? Object.keys(expect.loads).length : 0;
  const flashCount = expect.flashing !== undefined ? Object.keys(expect.flashing).length : 0;
  return loadCount + flashCount;
}

function resolveWindowMs(
  primaryExpect?: TestStepExpect,
  secondaryExpect?: TestStepExpect,
): number {
  const hasFlash =
    (primaryExpect?.flashing !== undefined &&
      Object.keys(primaryExpect.flashing).length > 0) ||
    (secondaryExpect?.flashing !== undefined &&
      Object.keys(secondaryExpect.flashing).length > 0);
  const defaultMs = hasFlash ? 2000 : 200;
  return Math.max(
    primaryExpect?.windowMs ?? defaultMs,
    secondaryExpect?.windowMs ?? defaultMs,
  );
}

function runSingleCase(
  solver: WiringSolver,
  instructions: ReadonlyArray<PlcInstruction>,
  testCase: TestbenchCase,
): { result: CaseGradeResult; simulatedMs: number } {
  const plant = new Q1PlantModel();
  const vm = new PlcVM(instructions);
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
  ): { samples: Array<Record<string, boolean>>; fatal?: FailureReportItem } => {
    const ticks = Math.max(1, Math.round(ms / HEADLESS_DT_MS));
    const samples: Array<Record<string, boolean>> = [];

    for (let t = 0; t < ticks; t += 1) {
      const preInputs = plant.getPhysicalInputs();
      const wiringPre = solver.solve(preInputs, lastPlcOutputs);
      if (wiringPre.shortCircuit || !wiringPre.ok) {
        const diag = wiringPre.diagnostics[0];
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

      const plcOutputs = vm.step(wiringPre.plcInputs, HEADLESS_DT_MS);

      let outputsChanged = false;
      for (const k in plcOutputs) {
        if (Boolean(plcOutputs[k]) !== Boolean(lastPlcOutputs[k])) {
          outputsChanged = true;
          break;
        }
      }
      if (!outputsChanged) {
        for (const k in lastPlcOutputs) {
          if (Boolean(lastPlcOutputs[k]) !== Boolean(plcOutputs[k])) {
            outputsChanged = true;
            break;
          }
        }
      }

      const postPass1 = outputsChanged ? solver.solve(preInputs, plcOutputs) : wiringPre;
      if (postPass1.shortCircuit || !postPass1.ok) {
        const diag = postPass1.diagnostics[0];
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

      const mcChanged =
        Boolean(postPass1.plantLoads.MC1) !== Boolean(preInputs.MC1) ||
        Boolean(postPass1.plantLoads.MC2) !== Boolean(preInputs.MC2) ||
        Boolean(postPass1.plantLoads.MC3) !== Boolean(preInputs.MC3);

      plant.syncContactorFeedback(postPass1.plantLoads);
      const wiringPost = mcChanged
        ? solver.solve(plant.getPhysicalInputs(), plcOutputs)
        : postPass1;
      if (wiringPost.shortCircuit || !wiringPost.ok) {
        const diag = wiringPost.diagnostics[0];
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

      plant.stepPhysics(wiringPost.plantLoads, HEADLESS_DT_MS);
      virtualTimeMs += HEADLESS_DT_MS;
      lastPlcOutputs = plcOutputs;

      if (collectSamples) {
        samples.push({
          MC1: wiringPost.plantLoads.MC1 === true,
          MC2: wiringPost.plantLoads.MC2 === true,
          MC3: wiringPost.plantLoads.MC3 === true,
          PL1: wiringPost.plantLoads.PL1 === true,
          PL2: wiringPost.plantLoads.PL2 === true,
          PL3: wiringPost.plantLoads.PL3 === true,
          PL4: wiringPost.plantLoads.PL4 === true,
          PL5: wiringPost.plantLoads.PL5 === true,
          BZ: wiringPost.plantLoads.BZ === true,
        });
      }
    }

    return { samples };
  };

  for (let stepIdx = 0; stepIdx < testCase.steps.length; stepIdx += 1) {
    const step = testCase.steps[stepIdx];
    if (step === undefined) continue;

    // 1. 執行實體操作動作
    if (step.action !== undefined && step.target !== undefined) {
      plant.applyAction(step.action, step.target, step.value);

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
          plant.applyAction('RELEASE', step.target);
        }
      } else {
        // 推進 2 個掃描週期（40ms）讓瞬時事件進入 PLC 與負載刷新
        const pulseRes = advanceTicks(HEADLESS_DT_MS * 2, false);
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
    const checkStartTimeMs = virtualTimeMs;
    const sampleRes = advanceTicks(windowMs, true);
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
      const pFailures = evaluateSignalWindow(
        sampleRes.samples,
        primaryExpect,
        HEADLESS_DT_MS,
        {
          caseName: testCase.caseName,
          stepIndex: stepIdx,
          timeMs: checkStartTimeMs,
          tier: 'PRIMARY',
          failCode: step.failCode ?? 'ERR_PRIMARY_MISMATCH',
          errorMsg: step.errorMsg ?? '主要功能（馬達狀態）不符合官方規範',
        },
      );
      primaryFailed += pFailures.length;
      failures.push(...pFailures);
    }

    if (secondaryExpect !== undefined) {
      const rawSecChecks = Math.max(1, countExpectItems(secondaryExpect));
      const secWeight = step.secondaryWeight ?? rawSecChecks;
      secondaryTotal += secWeight;
      const sFailures = evaluateSignalWindow(
        sampleRes.samples,
        secondaryExpect,
        HEADLESS_DT_MS,
        {
          caseName: testCase.caseName,
          stepIndex: stepIdx,
          timeMs: checkStartTimeMs,
          tier: 'SECONDARY',
          failCode: step.failCode ?? 'ERR_SECONDARY_MISMATCH',
          errorMsg: step.errorMsg ?? '次要功能（燈號／閃爍／蜂鳴器／計時）不符合官方規範',
        },
      );
      if (sFailures.length > 0) {
        // 以實際出錯項數為準，上限不超過該步驟配重（確保扣分精準合理）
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

  // 1. 先執行 §4 其它規定硬體與接線合規檢核
  const compliance = runComplianceChecks(netlist, suite.complianceChecks);
  if (compliance.total > 0) {
    primaryTotal += compliance.total;
    primaryFailed += compliance.failures.length;
    allFailures.push(...compliance.failures);
    caseResults.push({
      caseId: '合規',
      caseName: '硬體與接線合規檢核（§4 其它規定）',
      passed: compliance.failures.length === 0,
      primaryTotal: compliance.total,
      primaryFailed: compliance.failures.length,
      secondaryTotal: 0,
      secondaryFailed: 0,
      failures: compliance.failures,
    });
  }

  // 2. 預編譯一次 Netlist 求解器，並依序執行所有 TestbenchCase（各案以全新 Plant + VM 隔離）
  const sharedSolver = createWiringSolver(netlist);
  for (const testCase of suite.cases) {
    const { result, simulatedMs } = runSingleCase(sharedSolver, instructions, testCase);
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
