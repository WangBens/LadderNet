#!/usr/bin/env node
/**
 * LadderNet Phase 3 Headless Batch Grader & Program Slicer CLI
 *
 * 執行前請先建置核心套件：`pnpm -r build`
 *
 * 使用方式：
 *   1. 單筆模式：node ai-pipeline/cli/evaluate.mjs --input path/to/case.json [--max-stl-hops 2]
 *   2. 高速串流模式（NDJSON stdin -> stdout）：
 *      node ai-pipeline/cli/evaluate.mjs --batch [--max-stl-hops 2]
 */
import fs from 'node:fs';
import readline from 'node:readline';
import { runTestbench } from '@laddernet/core-grader';
import { sliceForFailure } from '@laddernet/core-slicer';
import { q1TestbenchSuite } from '@laddernet/questions';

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

function resolveSuite(questionId) {
  // Phase 3 鎖定第 1 題 01300-10802101；Phase 4 可依 questionId 擴充至第 2~6 題
  if (!questionId || questionId === 'q1' || questionId === q1TestbenchSuite.questionId) {
    return q1TestbenchSuite;
  }
  throw new Error(`Unsupported questionId: ${String(questionId)}`);
}

function pickKeyFailure(failures) {
  if (!Array.isArray(failures) || failures.length === 0) return null;
  // 優先挑選主要功能（PRIMARY）或 §4 合規失敗，其次取首項次要失敗
  const compliance = failures.find(
    (f) =>
      f.failCode === 'ERR_PL_DIRECT_PLC_DRIVE' ||
      f.failCode === 'ERR_EMO_DIRECT_TO_PLC' ||
      f.failCode === 'ERR_TH_NOT_FAILSAFE_NC',
  );
  if (compliance) return compliance;
  const primary = failures.find((f) => f.tier === 'PRIMARY');
  return primary ?? failures[0];
}

function evaluateCase(payload, maxStlHops) {
  const mutationId = payload.mutationId ?? 'single';
  try {
    const suite = resolveSuite(payload.questionId);
    const report = runTestbench(payload.netlist, payload.ladder, suite, {
      nowMs: () => performance.now(),
    });

    const failure = pickKeyFailure(report.failures);
    const slice =
      failure !== null
        ? sliceForFailure(payload.netlist, payload.ladder, failure, {
            questionId: suite.questionId,
            maxStlHops,
          })
        : null;

    return {
      mutationId,
      ok: true,
      questionId: suite.questionId,
      passed: report.passed,
      gradeSummary: {
        passed: report.passed,
        primaryTotal: report.primaryTotal,
        primaryFailed: report.primaryFailed,
        secondaryTotal: report.secondaryTotal,
        secondaryFailed: report.secondaryFailed,
        allFailuresCount: report.failures.length,
        elapsedWallMs: Math.round(report.elapsedWallMs),
      },
      failure,
      slice,
    };
  } catch (err) {
    return {
      mutationId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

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
    'Usage:\n  node ai-pipeline/cli/evaluate.mjs --input <file.json>\n  node ai-pipeline/cli/evaluate.mjs --batch\n',
  );
  process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
  process.exitCode = 1;
});
