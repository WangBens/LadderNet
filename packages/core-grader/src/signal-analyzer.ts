import type { Q3SlideTelemetry } from '@laddernet/core-plant';
import { parseDeviceAddress, toInt16, type PlcMemory } from '@laddernet/core-plc';
import type {
  FailureReportItem,
  FlashingExpectation,
  TestStepExpect,
} from './types.js';

export interface ExtendedSampleTick {
  loads: Record<string, boolean>;
  memory?: PlcMemory;
  slide?: Q3SlideTelemetry;
}

export interface SignalCheckContext {
  caseName: string;
  stepIndex: number;
  timeMs: number;
  tier: 'PRIMARY' | 'SECONDARY';
  failCode: string;
  errorMsg: string;
}

export interface SignalMetrics {
  sampleCount: number;
  trueCount: number;
  dutyCycle: number;
  transitions: number;
}

export function analyzeBooleanSeries(series: ReadonlyArray<boolean>): SignalMetrics {
  const sampleCount = series.length;
  if (sampleCount === 0) {
    return { sampleCount: 0, trueCount: 0, dutyCycle: 0, transitions: 0 };
  }
  let trueCount = 0;
  let transitions = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const cur = series[i] ?? false;
    if (cur) {
      trueCount += 1;
    }
    if (i > 0 && cur !== (series[i - 1] ?? false)) {
      transitions += 1;
    }
  }
  return {
    sampleCount,
    trueCount,
    dutyCycle: trueCount / sampleCount,
    transitions,
  };
}

function describeSeries(metrics: SignalMetrics): string {
  if (metrics.trueCount === metrics.sampleCount) {
    return '恆亮/常通 (ON 100%)';
  }
  if (metrics.trueCount === 0) {
    return '熄滅/斷開 (OFF 0%)';
  }
  const pct = Math.round(metrics.dutyCycle * 100);
  return `變動訊號 (ON 率 ${pct}%, 切換 ${metrics.transitions} 次)`;
}

function checkSingleFlashing(
  series: ReadonlyArray<boolean>,
  spec: FlashingExpectation,
  windowMs: number,
): { ok: boolean; metrics: SignalMetrics; reason?: string } {
  const metrics = analyzeBooleanSeries(series);
  const expectedTransitions = 2 * spec.hz * (windowMs / 1000);
  const minTransitions = Math.max(2, Math.floor(expectedTransitions) - 1);
  const maxTransitions = Math.ceil(expectedTransitions) + 2;

  if (metrics.transitions < minTransitions || metrics.transitions > maxTransitions) {
    return {
      ok: false,
      metrics,
      reason: `切換次數 ${metrics.transitions} 不在 ${spec.hz}Hz 容許範圍 [${minTransitions}, ${maxTransitions}]`,
    };
  }
  if (metrics.dutyCycle < 0.35 || metrics.dutyCycle > 0.65) {
    return {
      ok: false,
      metrics,
      reason: `占空比 ${Math.round(metrics.dutyCycle * 100)}% 超出 [35%, 65%]`,
    };
  }
  return { ok: true, metrics };
}

/**
 * 依據視窗內每 20ms 取樣的實體負載序列，驗證恆亮/熄滅、1Hz 閃爍與反相交互閃爍。
 */
export function evaluateSignalWindow(
  samples: ReadonlyArray<Record<string, boolean>>,
  expect: TestStepExpect,
  dtMs: number,
  ctx: SignalCheckContext,
): FailureReportItem[] {
  const failures: FailureReportItem[] = [];
  if (samples.length === 0) {
    return failures;
  }

  // 恆亮檢查略過前 2 步（40ms）掃描傳播穩定時間
  const settleOffset = Math.min(2, Math.floor(samples.length / 4));
  const settledSamples = samples.slice(settleOffset);
  const fullWindowMs = samples.length * dtMs;

  if (expect.loads !== undefined) {
    for (const [componentId, expectedState] of Object.entries(expect.loads)) {
      const series = settledSamples.map((snap) => Boolean(snap[componentId]));
      const metrics = analyzeBooleanSeries(series);
      const passed = expectedState
        ? metrics.trueCount === metrics.sampleCount
        : metrics.trueCount === 0;

      if (!passed) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: ctx.errorMsg,
          failedComponent: componentId,
          expected: expectedState ? '恆亮/導通 (ON 100%)' : '熄滅/停止 (OFF 0%)',
          actual: describeSeries(metrics),
        });
      }
    }
  }

  if (expect.flashing !== undefined) {
    for (const [componentId, flashSpec] of Object.entries(expect.flashing)) {
      const series = samples.map((snap) => Boolean(snap[componentId]));
      const check = checkSingleFlashing(series, flashSpec, fullWindowMs);

      if (!check.ok) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: `${ctx.errorMsg}（${check.reason ?? '閃爍異常'}）`,
          failedComponent: componentId,
          expected: `${flashSpec.hz}Hz 閃爍/斷續 (占空比 50%)`,
          actual: describeSeries(check.metrics),
        });
        continue;
      }

      if (flashSpec.antiPhaseWith !== undefined) {
        const partnerId = flashSpec.antiPhaseWith;
        const partnerSeries = samples.map((snap) => Boolean(snap[partnerId]));
        const partnerCheck = checkSingleFlashing(partnerSeries, flashSpec, fullWindowMs);

        if (!partnerCheck.ok) {
          failures.push({
            caseName: ctx.caseName,
            stepIndex: ctx.stepIndex,
            timeMs: ctx.timeMs,
            tier: ctx.tier,
            failCode: ctx.failCode,
            errorMsg: `${ctx.errorMsg}（交互對象 ${partnerId} 未正確 ${flashSpec.hz}Hz 閃爍）`,
            failedComponent: partnerId,
            expected: `與 ${componentId} 交互 ${flashSpec.hz}Hz 閃爍`,
            actual: describeSeries(partnerCheck.metrics),
          });
          continue;
        }

        let diffCount = 0;
        for (let i = 0; i < series.length; i += 1) {
          if (series[i] !== partnerSeries[i]) {
            diffCount += 1;
          }
        }
        const antiPhaseRatio = diffCount / series.length;
        if (antiPhaseRatio < 0.9) {
          failures.push({
            caseName: ctx.caseName,
            stepIndex: ctx.stepIndex,
            timeMs: ctx.timeMs,
            tier: ctx.tier,
            failCode: ctx.failCode,
            errorMsg: `${ctx.errorMsg}（${componentId} 與 ${partnerId} 須呈 180° 反相交互閃爍，實際反相率僅 ${Math.round(antiPhaseRatio * 100)}%）`,
            failedComponent: componentId,
            expected: `與 ${partnerId} 反相交互閃爍 (反相率 >= 90%)`,
            actual: `反相率 ${Math.round(antiPhaseRatio * 100)}%（疑為同相閃爍）`,
          });
        }
      }
    }
  }

  return failures;
}

function readRegisterFromSnapshot(
  mem: PlcMemory,
  rawAddr: string,
  is32Bit: boolean,
): number {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null || parsed.family !== 'D') return 0;
  if (is32Bit) {
    const low = (mem.D[parsed.value] ?? 0) & 0xffff;
    const high = (mem.D[parsed.value + 1] ?? 0) & 0xffff;
    return (low | (high << 16)) | 0;
  }
  return toInt16(mem.D[parsed.value] ?? 0);
}

function readBitFromSnapshot(mem: PlcMemory, rawAddr: string): boolean {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null) return false;
  switch (parsed.family) {
    case 'X':
      return mem.X[parsed.normalized] ?? false;
    case 'Y':
      return mem.Y[parsed.normalized] ?? false;
    case 'M':
      return mem.M[parsed.value] ?? false;
    case 'S':
      return mem.S[parsed.value] ?? false;
    case 'T':
      return mem.T[parsed.value]?.done ?? false;
    case 'C':
      return mem.C[parsed.value]?.done ?? false;
    default:
      return false;
  }
}

/**
 * Phase 5.1 擴充視窗檢核器（向下完全相容 evaluateSignalWindow）：
 * 同步支援 loads / flashing、PLC 暫存器（registers）、伺服滑台實體位移／方向／轉速（slide）、
 * 以及 HMI 位元穩態（hmiBits）與閃爍（hmiFlashing，例如 M190–M193 1Hz 閃爍）。
 */
export function evaluateExtendedSignalWindow(
  ticks: ReadonlyArray<ExtendedSampleTick>,
  expect: TestStepExpect,
  dtMs: number,
  ctx: SignalCheckContext,
): FailureReportItem[] {
  const failures = evaluateSignalWindow(
    ticks.map((t) => t.loads),
    expect,
    dtMs,
    ctx,
  );
  if (ticks.length === 0) return failures;

  const fullWindowMs = ticks.length * dtMs;
  const settleOffset = Math.min(2, Math.floor(ticks.length / 4));
  const settledTicks = ticks.slice(settleOffset);
  const lastTick = ticks[ticks.length - 1]!;
  const firstTick = ticks[0]!;

  // 1. 暫存器數值檢核（於視窗結束點讀取，支援 16/32-bit 二補數與容差）
  if (expect.registers !== undefined && lastTick.memory !== undefined) {
    for (const [regAddr, regSpec] of Object.entries(expect.registers)) {
      const actual = readRegisterFromSnapshot(
        lastTick.memory,
        regAddr,
        regSpec.is32Bit === true,
      );
      const tol = regSpec.tolerance ?? 0;
      if (Math.abs(actual - regSpec.value) > tol) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: `${ctx.errorMsg}（暫存器 ${regAddr} 數值不符）`,
          failedComponent: regAddr,
          expected:
            tol > 0
              ? `${regAddr} = ${regSpec.value} ± ${tol}`
              : `${regAddr} = ${regSpec.value}`,
          actual: `${regAddr} = ${actual}`,
        });
      }
    }
  }

  // 2. HMI 位元穩態檢核（例如 M350/M351/M354 警報彈窗、M190–M193 停閃）
  if (expect.hmiBits !== undefined) {
    for (const [bitAddr, expectedVal] of Object.entries(expect.hmiBits)) {
      const series = settledTicks.map((t) =>
        t.memory !== undefined ? readBitFromSnapshot(t.memory, bitAddr) : false,
      );
      const metrics = analyzeBooleanSeries(series);
      const passed = expectedVal
        ? metrics.trueCount === metrics.sampleCount
        : metrics.trueCount === 0;
      if (!passed) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: `${ctx.errorMsg}（HMI 位元 ${bitAddr} 狀態不符）`,
          failedComponent: bitAddr,
          expected: expectedVal ? `${bitAddr} = ON` : `${bitAddr} = OFF`,
          actual: describeSeries(metrics),
        });
      }
    }
  }

  // 3. HMI 位元 1Hz 閃爍檢核（例如 A/B/C/D 對應之 M190–M193）
  if (expect.hmiFlashing !== undefined) {
    for (const [bitAddr, flashSpec] of Object.entries(expect.hmiFlashing)) {
      const series = ticks.map((t) =>
        t.memory !== undefined ? readBitFromSnapshot(t.memory, bitAddr) : false,
      );
      const check = checkSingleFlashing(series, flashSpec, fullWindowMs);
      if (!check.ok) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: `${ctx.errorMsg}（${bitAddr} 閃爍異常：${check.reason ?? '頻率不符'}）`,
          failedComponent: bitAddr,
          expected: `${bitAddr} ${flashSpec.hz}Hz 閃爍`,
          actual: describeSeries(check.metrics),
        });
      }
    }
  }

  // 4. 伺服滾珠螺桿滑台實體位置／方向／轉速檢核
  if (expect.slide !== undefined && lastTick.slide !== undefined) {
    const sExp = expect.slide;
    const endPos = lastTick.slide.positionMm;
    const startPos = firstTick.slide?.positionMm ?? endPos;

    if (sExp.targetPosMm !== undefined) {
      const tol = sExp.toleranceMm ?? 0.6;
      if (Math.abs(endPos - sExp.targetPosMm) > tol) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: `${ctx.errorMsg}（滑台實體位置未達目標）`,
          failedComponent: 'SLIDE',
          expected: `位置 ${sExp.targetPosMm.toFixed(1)} ± ${tol.toFixed(1)} mm`,
          actual: `實測位置 ${endPos.toFixed(2)} mm`,
        });
      }
    }

    if (sExp.minPosMm !== undefined && endPos < sExp.minPosMm) {
      failures.push({
        caseName: ctx.caseName,
        stepIndex: ctx.stepIndex,
        timeMs: ctx.timeMs,
        tier: ctx.tier,
        failCode: ctx.failCode,
        errorMsg: `${ctx.errorMsg}（滑台位置低於預期下限）`,
        failedComponent: 'SLIDE',
        expected: `位置 >= ${sExp.minPosMm.toFixed(1)} mm`,
        actual: `實測位置 ${endPos.toFixed(2)} mm`,
      });
    }

    if (sExp.maxPosMm !== undefined && endPos > sExp.maxPosMm) {
      failures.push({
        caseName: ctx.caseName,
        stepIndex: ctx.stepIndex,
        timeMs: ctx.timeMs,
        tier: ctx.tier,
        failCode: ctx.failCode,
        errorMsg: `${ctx.errorMsg}（滑台位置超出預期上限）`,
        failedComponent: 'SLIDE',
        expected: `位置 <= ${sExp.maxPosMm.toFixed(1)} mm`,
        actual: `實測位置 ${endPos.toFixed(2)} mm`,
      });
    }

    if (sExp.expectMoved === true && Math.abs(endPos - startPos) < 0.2) {
      failures.push({
        caseName: ctx.caseName,
        stepIndex: ctx.stepIndex,
        timeMs: ctx.timeMs,
        tier: ctx.tier,
        failCode: ctx.failCode,
        errorMsg: `${ctx.errorMsg}（滑台未發生實際實體位移，請檢查伺服 OPC 電源與脈波迴路）`,
        failedComponent: 'SLIDE',
        expected: '視窗內滑台產生有效實體位移 (>= 0.2 mm)',
        actual: `位移僅 ${(endPos - startPos).toFixed(2)} mm（停在 ${endPos.toFixed(2)} mm）`,
      });
    }

    if (sExp.direction !== undefined) {
      const movingTicks = ticks.filter(
        (t) => t.slide !== undefined && t.slide.direction !== 'STOP',
      );
      if (sExp.direction === 'STOP') {
        const settledMoving = settledTicks.filter(
          (t) => t.slide !== undefined && t.slide.direction !== 'STOP',
        );
        if (settledMoving.length > 0) {
          failures.push({
            caseName: ctx.caseName,
            stepIndex: ctx.stepIndex,
            timeMs: ctx.timeMs,
            tier: ctx.tier,
            failCode: ctx.failCode,
            errorMsg: `${ctx.errorMsg}（滑台應保持停止）`,
            failedComponent: 'SLIDE',
            expected: '滑台停止 (STOP)',
            actual: `仍偵測到 ${settledMoving.length} 步移動`,
          });
        }
      } else {
        const oppositeDir = sExp.direction === 'RIGHT' ? 'LEFT' : 'RIGHT';
        const matchDirCount = movingTicks.filter(
          (t) => t.slide?.direction === sExp.direction,
        ).length;
        const oppositeDirCount = movingTicks.filter(
          (t) => t.slide?.direction === oppositeDir,
        ).length;
        const isMajority =
          movingTicks.length > 0 && matchDirCount * 2 > movingTicks.length;
        if (movingTicks.length === 0 || oppositeDirCount > 0 || !isMajority) {
          failures.push({
            caseName: ctx.caseName,
            stepIndex: ctx.stepIndex,
            timeMs: ctx.timeMs,
            tier: ctx.tier,
            failCode: ctx.failCode,
            errorMsg: `${ctx.errorMsg}（滑台未穩定朝預期方向移動）`,
            failedComponent: 'SLIDE',
            expected: `移動方向 ${sExp.direction}（無反向且佔有效移動多數）`,
            actual:
              movingTicks.length === 0
                ? '全程靜止 (STOP)'
                : oppositeDirCount > 0
                  ? `偵測到 ${oppositeDirCount}/${movingTicks.length} 步反向移動 (${oppositeDir})`
                  : `預期方向僅佔 ${matchDirCount}/${movingTicks.length} 步`,
          });
        }
      }
    }

    if (sExp.rpm !== undefined) {
      const tol = sExp.rpmTolerance ?? 12;
      const movingRpms = ticks
        .map((t) => t.slide?.rpm ?? 0)
        .filter((r) => r > 0.5);
      const sortedRpms = [...movingRpms].sort((a, b) => a - b);
      const medianRpm =
        sortedRpms.length > 0 ? sortedRpms[Math.floor(sortedRpms.length / 2)]! : 0;
      const inTolCount = movingRpms.filter(
        (r) => Math.abs(r - sExp.rpm!) <= tol,
      ).length;
      const matchRatio =
        movingRpms.length > 0 ? inTolCount / movingRpms.length : 0;
      if (
        movingRpms.length === 0 ||
        Math.abs(medianRpm - sExp.rpm) > tol ||
        matchRatio < 0.5
      ) {
        failures.push({
          caseName: ctx.caseName,
          stepIndex: ctx.stepIndex,
          timeMs: ctx.timeMs,
          tier: ctx.tier,
          failCode: ctx.failCode,
          errorMsg: `${ctx.errorMsg}（滑台實測速度不符）`,
          failedComponent: 'SLIDE',
          expected: `實測速度中位數 ${sExp.rpm} ± ${tol} rpm（多數匹配）`,
          actual:
            movingRpms.length === 0
              ? '實測速度 0 rpm（未移動）'
              : `實測中位數 ${medianRpm.toFixed(1)} rpm（容差內占比 ${Math.round(matchRatio * 100)}%）`,
        });
      }
    }
  }

  return failures;
}
