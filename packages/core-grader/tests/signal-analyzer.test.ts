import { describe, expect, it } from 'vitest';
import {
  evaluateExtendedSignalWindow,
  evaluateSignalWindow,
  type ExtendedSampleTick,
} from '../src/signal-analyzer.js';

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

  it('Hardening P1: slide.direction rejects reverse-direction ticks and slide.rpm rejects single-tick fluke', () => {
    const ctx = {
      caseName: 'slide-test',
      stepIndex: 0,
      timeMs: 0,
      tier: 'PRIMARY' as const,
      failCode: 'ERR_SLIDE',
      errorMsg: '滑台嚴格檢核',
    };

    const makeSlideTick = (
      posMm: number,
      dir: 'RIGHT' | 'LEFT' | 'STOP',
      rpm: number,
    ): ExtendedSampleTick => ({
      loads: {},
      slide: {
        positionMm: posMm,
        rpm,
        direction: dir,
        screwAngleDeg: 0,
        dogActive: false,
        lslActive: false,
        lsrActive: false,
        servoReady: true,
        servoMainPower: true,
        opcPowered: true,
      },
    });

    // 1. 方向視窗中只要混入反向移動 tick，即使有正向 tick 也必判失敗
    const mixedDirTicks: ExtendedSampleTick[] = [
      makeSlideTick(10, 'RIGHT', 75),
      makeSlideTick(11, 'RIGHT', 75),
      makeSlideTick(10.5, 'LEFT', 75),
      makeSlideTick(11.5, 'RIGHT', 75),
    ];
    const dirFailures = evaluateExtendedSignalWindow(
      mixedDirTicks,
      { slide: { direction: 'RIGHT' } },
      20,
      ctx,
    );
    expect(dirFailures.length).toBeGreaterThan(0);
    expect(dirFailures[0]?.actual).toContain('反向移動');

    // 2. 速度視窗若僅 1 個 tick 巧合命中 75rpm、其餘 9 個 tick 皆為 150rpm，中位數／多數匹配必判失敗
    const flukeRpmTicks: ExtendedSampleTick[] = [
      makeSlideTick(10, 'RIGHT', 75),
      ...Array.from({ length: 9 }, (_, i) => makeSlideTick(11 + i, 'RIGHT', 150)),
    ];
    const rpmFailures = evaluateExtendedSignalWindow(
      flukeRpmTicks,
      { slide: { direction: 'RIGHT', rpm: 75, rpmTolerance: 12 } },
      20,
      ctx,
    );
    expect(rpmFailures.length).toBeGreaterThan(0);
    expect(rpmFailures[0]?.actual).toContain('150.0');

    // 3. 穩定多數 75rpm（僅尾步減速 30rpm）應正常通過
    const steadyRpmTicks: ExtendedSampleTick[] = [
      ...Array.from({ length: 9 }, (_, i) => makeSlideTick(10 + i * 0.25, 'RIGHT', 75)),
      makeSlideTick(12.3, 'RIGHT', 30),
    ];
    expect(
      evaluateExtendedSignalWindow(
        steadyRpmTicks,
        { slide: { direction: 'RIGHT', rpm: 75, rpmTolerance: 12 } },
        20,
        ctx,
      ),
    ).toHaveLength(0);
  });
});
