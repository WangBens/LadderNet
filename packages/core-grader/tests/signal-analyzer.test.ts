import { describe, expect, it } from 'vitest';
import { evaluateSignalWindow } from '../src/signal-analyzer.js';

describe('core-grader signal-analyzer (steady, 1Hz flash, anti-phase alternating)', () => {
  const make1HzWindow = (inPhase: boolean): Array<Record<string, boolean>> => {
    const samples: Array<Record<string, boolean>> = [];
    // 2000ms @ dtMs = 20ms => 100 samples, 500ms (25 samples) ON / 500ms OFF
    for (let i = 0; i < 100; i += 1) {
      const a = Math.floor((i * 20) / 500) % 2 === 0;
      const b = inPhase ? a : !a;
      samples.push({ PL1: a, PL4: b, BZ: a, STEADY: true });
    }
    return samples;
  };

  it('passes anti-phase 1Hz alternating lamps and rejects in-phase lamps', () => {
    const ctx = {
      caseName: 'test',
      stepIndex: 0,
      timeMs: 0,
      tier: 'SECONDARY' as const,
      failCode: 'ERR_FLASH',
      errorMsg: '交互閃爍測試',
    };

    const antiPhaseFailures = evaluateSignalWindow(
      make1HzWindow(false),
      { flashing: { PL1: { hz: 1, antiPhaseWith: 'PL4' } } },
      20,
      ctx,
    );
    expect(antiPhaseFailures).toHaveLength(0);

    const inPhaseFailures = evaluateSignalWindow(
      make1HzWindow(true),
      { flashing: { PL1: { hz: 1, antiPhaseWith: 'PL4' } } },
      20,
      ctx,
    );
    expect(inPhaseFailures.length).toBeGreaterThan(0);
    expect(inPhaseFailures[0]?.failedComponent).toBe('PL1');
  });

  it('distinguishes steady BZ ON from 1Hz intermittent BZ', () => {
    const ctx = {
      caseName: 'test',
      stepIndex: 0,
      timeMs: 0,
      tier: 'SECONDARY' as const,
      failCode: 'ERR_BZ',
      errorMsg: 'BZ 測試',
    };
    const samples = make1HzWindow(false);

    // 1Hz 斷續 BZ 應通過 flashing 1Hz，但在要求恆響 (loads: { BZ: true }) 時必失敗
    expect(
      evaluateSignalWindow(samples, { flashing: { BZ: { hz: 1 } } }, 20, ctx),
    ).toHaveLength(0);
    expect(
      evaluateSignalWindow(samples, { loads: { BZ: true } }, 20, ctx).length,
    ).toBeGreaterThan(0);

    // 恆亮 STEADY 應通過 loads: { STEADY: true }，但在要求 1Hz 閃爍時必失敗
    expect(
      evaluateSignalWindow(samples, { loads: { STEADY: true } }, 20, ctx),
    ).toHaveLength(0);
    expect(
      evaluateSignalWindow(samples, { flashing: { STEADY: { hz: 1 } } }, 20, ctx).length,
    ).toBeGreaterThan(0);
  });
});
