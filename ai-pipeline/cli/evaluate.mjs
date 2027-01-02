#!/usr/bin/env node
/**
 * LadderNet Phase M2 Headless Batch Grader, 5-Layer Tutor Snapshot & STATE-DIFF CLI
 *
 * 支援全 6 題（Q1–Q6，含 Q2 hmiConfig 與 Q6 PNP/NPN 雙極性網表）：
 *   1. 單筆模式：node ai-pipeline/evaluate.mjs --input path/to/case.json [--max-stl-hops 2]
 *   2. 高速串流模式（NDJSON stdin -> stdout）：
 *      node ai-pipeline/evaluate.mjs --batch [--max-stl-hops 2]
 *
 * 執行前請先建置核心套件：`pnpm -r build`
 */
import fs from 'node:fs';
import readline from 'node:readline';
import {
  getQuestionCore,
  HEADLESS_DT_MS,
  runTestbench,
  stepClosedLoop,
  validateWiringStage,
} from '@laddernet/core-grader';
import {
  compileLadderToDsl,
  HmiRuntimeBridge,
  PlcVM,
} from '@laddernet/core-plc';
import {
  buildTutorContext,
  computeTutorStateDiff,
  normalizeTutorQuestionKey,
  sliceForFailure,
} from '@laddernet/core-slicer';
import { createWiringSolver } from '@laddernet/core-wiring';
import {
  q1TestbenchSuite,
  q2GoldenHmi,
  q2TestbenchSuite,
  q3BuiltinHmi,
  q3TestbenchSuite,
  q4BuiltinHmi,
  q4TestbenchSuite,
  q5TestbenchSuite,
  q6TestbenchSuite,
} from '@laddernet/questions';

/**
 * 與 apps/web/src/utils/tutorWhitelist.ts 100% 同源對齊之各題白名單規格：
 * 確保 Phase M2 產出與驗證之 laddernet-actions 按鈕在 Phase M1 前端 100% 合法跳轉。
 */
const QUESTION_WHITELIST_SPECS = {
  q1: {
    suite: q1TestbenchSuite,
    defaultHmi: null,
    hasHmi: false,
    fixedWiringNodes: ['plc_unit', 'ac_power_source', 'sr_unit', 'psu_unit'],
    catalogComponents: [
      'PB1', 'PB2', 'SR_13_14', 'TH1', 'TH2', 'TH3', 'COS', 'BZ',
      'MC1', 'MC2', 'MC3', 'SR_23_24', 'MC1_AUX', 'MC2_AUX', 'MC3_AUX',
      'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'SR',
    ],
    plantComponents: [
      'NFB', 'CB1', 'CB2', 'PB1', 'PB2', 'PB6', 'COS', 'VS',
      'TH1', 'TH1_TEST', 'TH1_RESET', 'TH2', 'TH2_TEST', 'TH2_RESET',
      'TH3', 'TH3_TEST', 'TH3_RESET',
      'MC1', 'MC2', 'MC3', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'BZ', 'SR',
    ],
    guideUnits: [
      'unit-1-power-cos', 'unit-2-normal-seq', 'unit-3-emo-retentive',
      'unit-4-overload-unlock', 'unit-5-safety-relay',
      '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖', '拾', '拾壹',
    ],
  },
  q2: {
    suite: q2TestbenchSuite,
    defaultHmi: q2GoldenHmi,
    hasHmi: true,
    fixedWiringNodes: ['plc_unit', 'ac_power_source', 'psu_unit', 'hmi_unit'],
    catalogComponents: [
      'LS1D', 'LS1U', 'COS2', 'EMS', 'MC1_AUX', 'MC2_AUX',
      'TH1', 'TH2', 'BZ', 'CB1', 'CB2', 'MC1', 'MC2',
    ],
    plantComponents: [
      'NFB', 'CB1', 'CB2', 'COS2', 'EMS', 'VS', 'AS', 'WATER_LEVEL', 'LS1D', 'LS1U',
      'TH1', 'TH1_TEST', 'TH1_RESET', 'TH2', 'TH2_TEST', 'TH2_RESET',
      'MC1', 'MC2', 'BZ', 'PB1', 'PB2', 'COS1', 'HMI_PB1', 'HMI_PB2', 'HMI_COS1',
      'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6',
    ],
    guideUnits: [
      'q2-unit-1', 'q2-unit-2', 'q2-unit-3', 'q2-unit-4', 'q2-unit-5',
      '一', '二', '三', '四', '五', '六', '七', '八', '九',
    ],
  },
  q3: {
    suite: q3TestbenchSuite,
    defaultHmi: q3BuiltinHmi,
    hasHmi: false,
    fixedWiringNodes: ['plc_unit', 'ac_power_source', 'psu_unit', 'hmi_unit', 'servo_drive'],
    catalogComponents: ['DOG', 'MPG', 'LSL', 'LSR', 'COS1', 'COS2', 'EMS', 'MC1'],
    plantComponents: [
      'NFB', 'EMS', 'COS1', 'COS2', 'VS', 'MPG', 'DOG', 'LSL', 'LSR',
      'START', 'STOP', 'HOME', 'SAVE', 'JOG+', 'JOG-', 'MOVE_STEP', 'MC1', 'SLIDE', 'SERVO',
    ],
    guideUnits: [
      'q3_u1_power_delay', 'q3_u2_jog_params', 'q3_u3_jog_feed',
      'q3_u4_home_dzrn', 'q3_u5_mpg_save_limit', 'q3_u6_single_step', 'q3_u7_auto_ems',
      '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖',
    ],
  },
  q4: {
    suite: q4TestbenchSuite,
    defaultHmi: q4BuiltinHmi,
    hasHmi: false,
    fixedWiringNodes: [
      'plc_unit', 'ac_power_source', 'psu_unit', 'hmi_unit',
      'loadcell_module', 'dsw_module',
    ],
    catalogComponents: [
      'LT1', 'LT2', 'LT3', 'COS4', 'COS5', 'PB1', 'PB2', 'PB3', 'PB4',
      'TH', 'BZ', 'PL1', 'PL2', 'PL3', 'MC1', 'MC2', 'DSW', 'LOADCELL',
    ],
    plantComponents: [
      'NFB', 'PB1', 'PB2', 'PB3', 'PB4', 'EMS', 'TH', 'TH_TEST', 'TH_RESET',
      'COS4', 'LT1', 'LT2', 'LT3', 'COS5', 'LS-G', 'DSW', 'LOADCELL', 'VR',
      'MC1', 'MC2', 'PL1', 'PL2', 'PL3', 'BZ',
    ],
    guideUnits: [
      'q4-u1-comp', 'q4-u2-manual', 'q4-u3-auto',
      'q4-u4-safety', 'q4-u5-outage-short', 'q4-u6-outage-long',
      '壹', '貳', '參', '肆', '伍',
    ],
  },
  q5: {
    suite: q5TestbenchSuite,
    defaultHmi: null,
    hasHmi: false,
    fixedWiringNodes: ['plc_unit', 'ac_power_source'],
    catalogComponents: [
      'COS', 'PB1', 'PB2', 'PB3', 'LS1', 'LS2', 'PH', 'MC1_FB', 'MC2_FB', 'TH',
      'BZ', 'MC1_NO2', 'MC1_NC2', 'PL1', 'MC2_NO2', 'MC2_NC2', 'PL2', 'PL3', 'PL4',
      'CB1', 'MC2_IL', 'MC1', 'CB2', 'MC1_IL', 'MC2',
    ],
    plantComponents: [
      'NFB', 'CB1', 'CB2', 'COS', 'PB1', 'PB2', 'PB3', 'TH', 'TH_TEST', 'TH_RESET',
      'PH', 'LS1', 'LS2', 'VS', 'AS', 'MC1', 'MC2', 'PL1', 'PL2', 'PL3', 'PL4', 'BZ',
    ],
    guideUnits: [
      'q5-u1-manual', 'q5-u2-midpower', 'q5-u3-auto10s', 'q5-u4-early-switch',
      'q5-u5-ph-th', 'q5-u6-boot-th', 'q5-u7-output-confirm',
      '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖', '拾', '拾壹', '拾貳',
    ],
  },
  q6: {
    suite: q6TestbenchSuite,
    defaultHmi: null,
    hasHmi: false,
    fixedWiringNodes: ['plc_unit', 'ac_power_source', 'smc_unit', 'inv_unit'],
    catalogComponents: [
      'COS', 'COS_1', 'COS_2', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PB6',
      'PXS1', 'PXS2', 'PXS3', 'PXS4', 'PXS5', 'PXS6',
      'BZ', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6',
      'MC1', 'MC2', 'SMC_BYPASS', 'SMC_OL', 'SMC_START', 'INV', 'INV_OL',
    ],
    plantComponents: [
      'NFB', 'COS', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PB6', 'EMS',
      'WATER_LEVEL', 'PXS1', 'PXS2', 'PXS3', 'PXS4', 'PXS5', 'PXS6',
      'SMC_OL', 'SMC_OL_TEST', 'SMC_OL_RESET', 'INV_OL', 'INV_OL_TEST', 'INV_OL_RESET',
      'MC1', 'MC2', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'SV', 'BZ',
    ],
    guideUnits: [
      'q6-u1-auto-rise', 'q6-u2-hysteresis', 'q6-u3-s5-alarm', 'q6-u4-ems',
      'q6-u5-manual', 'q6-u6-stop-m8034', 'q6-u7-dual-overload',
      '壹', '貳', '參', '肆', '伍', '陸', '柒',
    ],
  },
};

function parseArgs(argv) {
  const opts = {
    batch: false,
    input: null,
    maxStlHops: 2,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--batch') {
      opts.batch = true;
    } else if (arg === '--input' && i + 1 < argv.length) {
      opts.input = argv[++i];
    } else if (arg === '--max-stl-hops' && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        opts.maxStlHops = parsed;
      }
    }
  }
  return opts;
}

function resolveQuestionSpec(questionId) {
  const qKey = normalizeTutorQuestionKey(questionId || 'q1');
  const spec = QUESTION_WHITELIST_SPECS[qKey];
  if (!spec) {
    throw new Error(`Unsupported questionId: ${String(questionId)}`);
  }
  return { qKey, spec };
}

function buildSerializedWhitelist(qKey, spec, netlist, ladder, hmiConfig) {
  const wiringNodeSet = new Set(spec.fixedWiringNodes);
  for (const comp of spec.catalogComponents) {
    wiringNodeSet.add(comp);
    wiringNodeSet.add(`dev_${comp}`);
  }
  const wiringPinSet = new Set();
  for (const node of netlist?.nodes ?? []) {
    if (typeof node.id === 'string' && node.id.length > 0) {
      wiringPinSet.add(node.id);
    }
    if (typeof node.componentId === 'string' && node.componentId.length > 0) {
      wiringNodeSet.add(node.componentId);
      wiringNodeSet.add(`dev_${node.componentId}`);
    }
  }

  const hmiTargetSet = new Set();
  if (spec.hasHmi && hmiConfig && Array.isArray(hmiConfig.elements)) {
    for (const el of hmiConfig.elements) {
      if (typeof el.id === 'string' && el.id.length > 0) hmiTargetSet.add(el.id);
      if (typeof el.targetId === 'string' && el.targetId.length > 0) {
        hmiTargetSet.add(el.targetId);
      }
    }
  }

  const result = {
    questionId: qKey,
    rungCount: Array.isArray(ladder?.rungs) ? ladder.rungs.length : 0,
    wiringNodeIds: Array.from(wiringNodeSet).sort(),
    wiringPinIds: Array.from(wiringPinSet).sort(),
    plantComponentIds: [...spec.plantComponents],
    guideUnitIds: [...spec.guideUnits],
  };
  if (spec.hasHmi) {
    result.hmiTargetIds = Array.from(hmiTargetSet).sort();
  }
  return result;
}

const COMPLIANCE_PREFIXES = [
  'ERR_PL_',
  'ERR_MC_',
  'ERR_EMO_',
  'ERR_TH_',
  'ERR_SERVO_',
  'ERR_LIMIT_',
  'ERR_DOG_',
  'ERR_HMI_',
  'MPG_',
  'PROX_',
  'RS485_',
  'LOADCELL_',
  'MISSING_',
  'SHORT_CIRCUIT',
  'AC_SHORT_CIRCUIT',
  'AC_DC_MIXED',
  'DC_SOURCE_CONFLICT',
];

function isComplianceFailureCode(code) {
  if (typeof code !== 'string') return false;
  return COMPLIANCE_PREFIXES.some((prefix) => code.startsWith(prefix));
}

function pickKeyFailure(failures) {
  if (!Array.isArray(failures) || failures.length === 0) return null;
  const compliance = failures.find((f) => isComplianceFailureCode(f.failCode));
  if (compliance) return compliance;
  const primary = failures.find((f) => f.tier === 'PRIMARY');
  return primary ?? failures[0];
}

function serializeTutorContext(ctx) {
  return {
    questionKey: ctx.questionKey,
    stage: ctx.stage,
    text: ctx.text,
    sections: ctx.sections,
    estimatedTokens: ctx.estimatedTokens,
    truncated: ctx.truncated,
    snapshotHash: ctx.fingerprints.snapshotHash,
  };
}

function summarizeReport(report) {
  return {
    passed: report.passed,
    primaryTotal: report.primaryTotal,
    primaryFailed: report.primaryFailed,
    secondaryTotal: report.secondaryTotal,
    secondaryFailed: report.secondaryFailed,
    secondaryMaxAllowed: report.secondaryMaxAllowed,
    allFailuresCount: report.failures.length,
    elapsedWallMs: Math.round(report.elapsedWallMs),
  };
}

function runSingleGradeEvaluation({
  qKey,
  spec,
  netlist,
  ladder,
  hmiConfig,
  q6PlcInputType,
  stage,
  activeRungIndex,
  maxStlHops,
}) {
  const effectiveHmi = hmiConfig !== undefined ? hmiConfig : spec.defaultHmi;
  const q6Override = qKey === 'q6' ? { plcInputType: q6PlcInputType ?? 'PNP' } : undefined;

  const wiringResult = createWiringSolver(netlist).solve({}, {});
  const wiringAudit = validateWiringStage(netlist, qKey, q6Override);

  const report = runTestbench(netlist, ladder, spec.suite, {
    nowMs: () => performance.now(),
    ...(effectiveHmi !== null && effectiveHmi !== undefined ? { hmiConfig: effectiveHmi } : {}),
  });

  const failure = pickKeyFailure(report.failures);
  const slice =
    failure !== null
      ? sliceForFailure(netlist, ladder, failure, {
          questionId: spec.suite.questionId,
          maxStlHops,
          hmiConfig: effectiveHmi,
        })
      : null;

  const tutorContextRaw = buildTutorContext({
    questionId: qKey,
    stage: stage ?? 'simulate',
    netlist,
    wiringResult,
    program: ladder,
    hmiConfig: effectiveHmi,
    gradeReport: report,
    focusedFailure: failure,
    q6PlcInputType: qKey === 'q6' ? (q6PlcInputType ?? 'PNP') : undefined,
    activeRungIndex: typeof activeRungIndex === 'number' ? activeRungIndex : undefined,
  });

  const whitelist = buildSerializedWhitelist(qKey, spec, netlist, ladder, effectiveHmi);

  return {
    wiringAuditSummary: {
      passed: wiringAudit.passed,
      passedCount: wiringAudit.passedCount,
      totalCount: wiringAudit.totalCount,
      failedCheckIds: wiringAudit.checks.filter((c) => !c.passed).map((c) => c.id),
    },
    report,
    gradeSummary: summarizeReport(report),
    failure,
    slice,
    tutorContextRaw,
    tutorContext: serializeTutorContext(tutorContextRaw),
    whitelist,
  };
}

function runFreeSimEvaluation(payload, qKey, spec) {
  const effectiveHmi =
    payload.hmiConfig !== undefined ? payload.hmiConfig : spec.defaultHmi;
  const q6InputType = qKey === 'q6' ? (payload.q6PlcInputType ?? 'PNP') : undefined;
  const netlist = payload.netlist;
  const ladder = payload.ladder;

  const plant = getQuestionCore(qKey).createPlant();
  const solver = createWiringSolver(netlist);
  const dsl = compileLadderToDsl(ladder);
  const vm = new PlcVM(dsl);
  const hmiBridge =
    effectiveHmi !== null && effectiveHmi !== undefined
      ? new HmiRuntimeBridge(effectiveHmi)
      : null;

  let lastOutputs = {};
  let latestWiring = solver.solve(plant.getPhysicalInputs(), {});

  const advance = (ms) => {
    const steps = Math.max(1, Math.round(ms / HEADLESS_DT_MS));
    for (let i = 0; i < steps; i += 1) {
      const tick = stepClosedLoop(
        plant,
        solver,
        vm,
        lastOutputs,
        HEADLESS_DT_MS,
        hmiBridge ?? undefined,
      );
      lastOutputs = tick.plcOutputs;
      latestWiring =
        tick.wiringPre.shortCircuit || !tick.wiringPre.ok
          ? tick.wiringPre
          : tick.wiringPost;
      if (latestWiring.shortCircuit) break;
    }
  };

  // 開機基礎掃描
  advance(200);

  const actions = Array.isArray(payload.simActions) ? payload.simActions : [];
  for (const act of actions) {
    if (act.action && act.target) {
      const handledByHmi =
        hmiBridge !== null && hmiBridge.applyAction(act.action, act.target, act.value);
      if (!handledByHmi) {
        plant.applyAction(act.action, act.target, act.value);
      }
    }
    if (typeof act.advanceMs === 'number' && act.advanceMs > 0) {
      advance(act.advanceMs);
    }
  }

  const plcMemory = vm.getMemorySnapshot();
  const plantSnapshot = plant.getSnapshot();

  const tutorContextRaw = buildTutorContext({
    questionId: qKey,
    stage: payload.stage ?? 'simulate',
    netlist,
    wiringResult: latestWiring,
    program: ladder,
    hmiConfig: effectiveHmi,
    plcMemory,
    plantSnapshot,
    gradeReport: null,
    focusedFailure: null,
    q6PlcInputType: q6InputType,
    activeRungIndex:
      typeof payload.activeRungIndex === 'number' ? payload.activeRungIndex : undefined,
  });

  const whitelist = buildSerializedWhitelist(qKey, spec, netlist, ladder, effectiveHmi);

  return {
    mutationId: payload.mutationId ?? 'free_sim',
    ok: true,
    mode: 'FREE_SIM',
    questionKey: qKey,
    questionId: spec.suite.questionId,
    tutorContext: serializeTutorContext(tutorContextRaw),
    whitelist,
    liveElapsedMs: plcMemory.elapsedMs,
    liveScanCount: plcMemory.scanCount,
  };
}

function evaluateCase(payload, maxStlHops) {
  const mutationId = payload.mutationId ?? 'single';
  try {
    const { qKey, spec } = resolveQuestionSpec(payload.questionId);
    const mode = typeof payload.mode === 'string' ? payload.mode.toUpperCase() : 'GRADE';

    if (mode === 'FREE_SIM') {
      return runFreeSimEvaluation(payload, qKey, spec);
    }

    const beforeEval = runSingleGradeEvaluation({
      qKey,
      spec,
      netlist: payload.netlist,
      ladder: payload.ladder,
      hmiConfig: payload.hmiConfig,
      q6PlcInputType: payload.q6PlcInputType,
      stage: payload.stage ?? 'simulate',
      activeRungIndex: payload.activeRungIndex,
      maxStlHops,
    });

    const output = {
      mutationId,
      ok: true,
      mode: 'GRADE',
      questionKey: qKey,
      questionId: spec.suite.questionId,
      passed: beforeEval.report.passed,
      wiringAuditSummary: beforeEval.wiringAuditSummary,
      gradeSummary: beforeEval.gradeSummary,
      failure: beforeEval.failure,
      slice: beforeEval.slice,
      tutorContext: beforeEval.tutorContext,
      whitelist: beforeEval.whitelist,
    };

    // 修正前後雙快照模式：直接計算 M1 computeTutorStateDiff() 供多輪修改複查樣本使用
    if (payload.after && typeof payload.after === 'object') {
      const afterNetlist = payload.after.netlist ?? payload.netlist;
      const afterLadder = payload.after.ladder ?? payload.ladder;
      const afterHmi =
        payload.after.hmiConfig !== undefined
          ? payload.after.hmiConfig
          : payload.hmiConfig;
      const afterQ6Polarity =
        payload.after.q6PlcInputType ?? payload.q6PlcInputType;

      const afterEval = runSingleGradeEvaluation({
        qKey,
        spec,
        netlist: afterNetlist,
        ladder: afterLadder,
        hmiConfig: afterHmi,
        q6PlcInputType: afterQ6Polarity,
        stage: payload.after.stage ?? payload.stage ?? 'simulate',
        activeRungIndex: payload.after.activeRungIndex ?? payload.activeRungIndex,
        maxStlHops,
      });

      const stateDiff = computeTutorStateDiff(
        beforeEval.tutorContextRaw,
        afterEval.tutorContextRaw,
      );
      const fixOutcome =
        afterEval.report.failures.length === 0 && afterEval.wiringAuditSummary.passed
          ? 'FIXED'
          : afterEval.report.primaryFailed < beforeEval.report.primaryFailed ||
              afterEval.report.failures.length < beforeEval.report.failures.length
            ? 'PARTIAL'
            : 'STILL_FAILING';

      output.stateDiff = stateDiff;
      output.fixOutcome = fixOutcome;
      output.afterGradeSummary = afterEval.gradeSummary;
      output.afterFailure = afterEval.failure;
      output.afterTutorContext = afterEval.tutorContext;
      output.afterWhitelist = afterEval.whitelist;
    }

    return output;
  } catch (err) {
    return {
      mutationId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runCli(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);

  if (opts.batch) {
    const rl = readline.createInterface({
      input: process.stdin,
      crlfDelay: Infinity,
    });
    for await (const rawLine of rl) {
      const line = rawLine.trim();
      if (!line) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch (err) {
        process.stdout.write(
          `${JSON.stringify({
            mutationId: 'parse_error',
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          })}\n`,
        );
        continue;
      }
      const res = evaluateCase(parsed, opts.maxStlHops);
      process.stdout.write(`${JSON.stringify(res)}\n`);
    }
    return;
  }

  if (opts.input) {
    const text = fs.readFileSync(opts.input, 'utf8');
    const parsed = JSON.parse(text);
    const res = evaluateCase(parsed, opts.maxStlHops);
    process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    return;
  }

  process.stderr.write(
    'Usage:\n  node ai-pipeline/evaluate.mjs --input <file.json>\n  node ai-pipeline/evaluate.mjs --batch\n',
  );
  process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
    process.exitCode = 1;
  });
}
