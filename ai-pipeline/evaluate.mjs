#!/usr/bin/env node
/**
 * LadderNet Phase M2 Headless Evaluator 薄封裝入口（轉發至 ai-pipeline/cli/evaluate.mjs）。
 */
import { runCli } from './cli/evaluate.mjs';

runCli().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
  process.exitCode = 1;
});
