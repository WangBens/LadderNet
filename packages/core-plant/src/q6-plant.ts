import type {
  PhysicalActionType,
  PlantModel,
  Q6ControlInputs,
  Q6CosPosition,
  Q6LoadsState,
  Q6M1State,
  Q6M2SpeedMode,
  Q6PlantSnapshot,
  Q6WaterLevelMode,
} from './types.js';

/** 緩啟動器（SMC）預設啟動時間：3.0 秒（官方第 68 頁） */
export const Q6_SMC_RAMP_MS = 3000;
/** 變頻器高速 100% 額定頻率（Hz） */
export const Q6_INV_HIGH_HZ = 60;
/** 變頻器低速 40% 額定頻率（Hz） */
export const Q6_INV_LOW_HZ = 24;
/** 變頻器加速時間 3s（20 Hz/s）、減速時間 6s（10 Hz/s） */
export const Q6_INV_ACCEL_HZ_PER_SEC = 20;
export const Q6_INV_DECEL_HZ_PER_SEC = 10;

/** 6 顆水位近接開關觸發高度（%）：S1–S6 */
export const Q6_LEVEL_THRESHOLDS = {
  PXS1: 15,
  PXS2: 30,
  PXS3: 45,
  PXS4: 60,
  PXS5: 75,
  PXS6: 90,
} as const;

/** 對應水位訊息碼 0–6 之標準治具目標液位（%） */
export const Q6_LEVEL_PRESET_PCT: Readonly<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, number>> = {
  0: 5,
  1: 22,
  2: 37,
  3: 52,
  4: 67,
  5: 82,
  6: 96,
};

/** 流體模式（FLUID）進水／抽水速率（%/s） */
export const Q6_SV_INFLOW_PCT_PER_SEC = 9.5;
export const Q6_M1_OUTFLOW_PCT_PER_SEC = 6.0;
export const Q6_M2_LOW_OUTFLOW_PCT_PER_SEC = 2.8;
export const Q6_M2_HIGH_OUTFLOW_PCT_PER_SEC = 7.0;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createEmptyLoads(): Q6LoadsState {
  return {
    MC1: false,
    MC2: false,
    PL1: false,
    PL2: false,
    PL3: false,
    PL4: false,
    PL5: false,
    PL6: false,
    BZ: false,
    SMC_START: false,
    INV_FWD: false,
    INV_SPS: false,
  };
}

function createInitialControls(): Q6ControlInputs {
  return {
    nfbOn: true,
    cosPosition: '0',
    pb1Pressed: false,
    pb2Pressed: false,
    pb3Pressed: false,
    pb4Pressed: false,
    pb5Pressed: false,
    pb6EmsLatched: false,
    smcOverload: false,
    invOverload: false,
    waterLevelMode: 'JIG',
  };
}

/**
 * 01300 第一站第六題「污水池排放控制」（01300-10802106）確定性物理機台模型（純 TypeScript，零 DOM）：
 * - 支援連續液位（0..100%）與 PXS1–PXS6（S1–S6）感測，內建 JIG（測試治具定點）與 FLUID（進排水流體）雙模式；
 * - 緩啟動器 SMC 3.0 秒線性加速與啟動完成 SMC_BYPASS 閉合；
 * - 變頻器 INV 40% (24Hz) / 100% (60Hz) 切換（含 3s 加速 / 6s 減速視覺頻率）；
 * - 獨立 SMC_OL / INV_OL 過載跳脫復歸與 PB6 (EMS) 保持型急停鎖定。
 */
export class Q6PlantModel implements PlantModel<Q6PlantSnapshot> {
  private controls: Q6ControlInputs = createInitialControls();
  private loads: Q6LoadsState = createEmptyLoads();
  private mc1Closed = false;
  private mc2Closed = false;
  private waterLevelPct = Q6_LEVEL_PRESET_PCT[0];
  private smcElapsedMs = 0;
  private smcProgress = 0;
  private smcBypassClosed = false;
  private m1State: Q6M1State = 'STOP';
  private m2SpeedMode: Q6M2SpeedMode = 'STOP';
  private invTargetFreqHz = 0;
  private invActualFreqHz = 0;
  private m1AngleDeg = 0;
  private m2AngleDeg = 0;

  public reset(): void {
    this.controls = createInitialControls();
    this.loads = createEmptyLoads();
    this.mc1Closed = false;
    this.mc2Closed = false;
    this.waterLevelPct = Q6_LEVEL_PRESET_PCT[0];
    this.smcElapsedMs = 0;
    this.smcProgress = 0;
    this.smcBypassClosed = false;
    this.m1State = 'STOP';
    this.m2SpeedMode = 'STOP';
    this.invTargetFreqHz = 0;
    this.invActualFreqHz = 0;
    this.m1AngleDeg = 0;
    this.m2AngleDeg = 0;
  }

  public isMainPowerOn(): boolean {
    return this.controls.nfbOn;
  }

  public applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ): void {
    const key = target.trim().toUpperCase();

    if (action === 'PRESS' || action === 'RELEASE') {
      const pressed = action === 'PRESS';
      switch (key) {
        case 'PB1':
          this.controls.pb1Pressed = pressed;
          return;
        case 'PB2':
          this.controls.pb2Pressed = pressed;
          return;
        case 'PB3':
          this.controls.pb3Pressed = pressed;
          return;
        case 'PB4':
          this.controls.pb4Pressed = pressed;
          return;
        case 'PB5':
          this.controls.pb5Pressed = pressed;
          return;
        case 'PB6':
        case 'EMS':
        case 'EMO':
          this.controls.pb6EmsLatched = pressed;
          return;
      }
      return;
    }

    if (action === 'TRIP' || action === 'RESET') {
      const tripped = action === 'TRIP';
      switch (key) {
        case 'SMC_OL':
        case 'SMC':
          this.controls.smcOverload = tripped;
          return;
        case 'INV_OL':
        case 'INV':
          this.controls.invOverload = tripped;
          return;
        case 'PB6':
        case 'EMS':
        case 'EMO':
          this.controls.pb6EmsLatched = tripped;
          return;
      }
      return;
    }

    if (action === 'SET_SWITCH') {
      if (key === 'NFB') {
        this.controls.nfbOn =
          typeof value === 'boolean' ? value : String(value).toUpperCase() !== 'OFF';
        return;
      }
      if (key === 'COS') {
        const str = String(value);
        if (str === '0' || str === '1' || str === '2') {
          this.controls.cosPosition = str as Q6CosPosition;
        }
        return;
      }
      if (key === 'PB6' || key === 'EMS' || key === 'EMO') {
        this.controls.pb6EmsLatched =
          typeof value === 'boolean'
            ? value
            : String(value).toUpperCase() === 'LATCHED' ||
              String(value).toUpperCase() === 'ON' ||
              String(value) === '1';
        return;
      }
      if (key === 'WATER_LEVEL_MODE') {
        const mode = String(value).toUpperCase();
        if (mode === 'JIG' || mode === 'FLUID') {
          this.controls.waterLevelMode = mode as Q6WaterLevelMode;
        }
        return;
      }
      if (key === 'WATER_LEVEL') {
        if (typeof value === 'number' && Number.isFinite(value)) {
          this.waterLevelPct = clamp(value, 0, 100);
          return;
        }
        const raw = String(value ?? '').trim().toUpperCase();
        const codeStr = raw.startsWith('S') ? raw.slice(1) : raw;
        const codeNum = Number(codeStr);
        if (
          Number.isInteger(codeNum) &&
          codeNum >= 0 &&
          codeNum <= 6 &&
          codeStr !== ''
        ) {
          this.waterLevelPct = Q6_LEVEL_PRESET_PCT[codeNum as 0 | 1 | 2 | 3 | 4 | 5 | 6];
        } else if (Number.isFinite(codeNum)) {
          this.waterLevelPct = clamp(codeNum, 0, 100);
        }
        return;
      }
    }
  }

  private computePxsActive(): Record<
    'PXS1' | 'PXS2' | 'PXS3' | 'PXS4' | 'PXS5' | 'PXS6',
    boolean
  > {
    const lvl = this.waterLevelPct;
    return {
      PXS1: lvl >= Q6_LEVEL_THRESHOLDS.PXS1,
      PXS2: lvl >= Q6_LEVEL_THRESHOLDS.PXS2,
      PXS3: lvl >= Q6_LEVEL_THRESHOLDS.PXS3,
      PXS4: lvl >= Q6_LEVEL_THRESHOLDS.PXS4,
      PXS5: lvl >= Q6_LEVEL_THRESHOLDS.PXS5,
      PXS6: lvl >= Q6_LEVEL_THRESHOLDS.PXS6,
    };
  }

  private computeLevelCode(
    pxs: Record<'PXS1' | 'PXS2' | 'PXS3' | 'PXS4' | 'PXS5' | 'PXS6', boolean>,
  ): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
    if (pxs.PXS6) return 6;
    if (pxs.PXS5) return 5;
    if (pxs.PXS4) return 4;
    if (pxs.PXS3) return 3;
    if (pxs.PXS2) return 2;
    if (pxs.PXS1) return 1;
    return 0;
  }

  public getPhysicalInputs(): Record<string, boolean> {
    const pxs = this.computePxsActive();
    return {
      NFB: this.controls.nfbOn,
      COS_1: this.controls.cosPosition === '1',
      COS_2: this.controls.cosPosition === '2',
      PB1: this.controls.pb1Pressed,
      PB2: this.controls.pb2Pressed,
      PB3: this.controls.pb3Pressed,
      PB4: this.controls.pb4Pressed,
      PB5: this.controls.pb5Pressed,
      PB6: this.controls.pb6EmsLatched,
      EMS: this.controls.pb6EmsLatched,
      SMC_OL: this.controls.smcOverload,
      INV_OL: this.controls.invOverload,
      SMC_BYPASS: this.smcBypassClosed,
      PXS1: pxs.PXS1,
      PXS2: pxs.PXS2,
      PXS3: pxs.PXS3,
      PXS4: pxs.PXS4,
      PXS5: pxs.PXS5,
      PXS6: pxs.PXS6,
      MC1: this.mc1Closed,
      MC2: this.mc2Closed,
    };
  }

  public syncContactorFeedback(plantLoads: Record<string, boolean>): boolean {
    const nextMc1 = this.controls.nfbOn && Boolean(plantLoads.MC1);
    const nextMc2 = this.controls.nfbOn && Boolean(plantLoads.MC2);
    const changed = nextMc1 !== this.mc1Closed || nextMc2 !== this.mc2Closed;
    this.mc1Closed = nextMc1;
    this.mc2Closed = nextMc2;
    return changed;
  }

  public getDerivedLoads(): Record<string, boolean> {
    return {
      M1_STARTING: this.m1State === 'STARTING',
      M1_RUNNING: this.m1State === 'RUNNING',
      M1_ACTIVE: this.m1State !== 'STOP',
      M2_LOW: this.m2SpeedMode === 'LOW_40',
      M2_HIGH: this.m2SpeedMode === 'HIGH_100',
      M2_ACTIVE: this.m2SpeedMode !== 'STOP',
      SV: this.loads.PL3,
    };
  }

  public stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void {
    const safeDtMs = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    const dtSec = safeDtMs / 1000;

    if (!this.controls.nfbOn) {
      this.loads = createEmptyLoads();
      this.mc1Closed = false;
      this.mc2Closed = false;
      this.smcElapsedMs = 0;
      this.smcProgress = 0;
      this.smcBypassClosed = false;
      this.m1State = 'STOP';
      this.m2SpeedMode = 'STOP';
      this.invTargetFreqHz = 0;
      this.invActualFreqHz = 0;
      return;
    }

    this.loads = {
      MC1: Boolean(plantLoads.MC1),
      MC2: Boolean(plantLoads.MC2),
      PL1: Boolean(plantLoads.PL1),
      PL2: Boolean(plantLoads.PL2),
      PL3: Boolean(plantLoads.PL3),
      PL4: Boolean(plantLoads.PL4),
      PL5: Boolean(plantLoads.PL5),
      PL6: Boolean(plantLoads.PL6),
      BZ: Boolean(plantLoads.BZ),
      SMC_START: Boolean(plantLoads.SMC_START),
      INV_FWD: Boolean(plantLoads.INV_FWD),
      INV_SPS: Boolean(plantLoads.INV_SPS),
    };
    this.mc1Closed = this.loads.MC1;
    this.mc2Closed = this.loads.MC2;

    // 1. 緩啟動器 SMC（3.0s 線性緩啟動 → 閉合 SMC_BYPASS）與 M1 泵
    const m1Commanded =
      this.loads.MC1 && this.loads.SMC_START && !this.controls.smcOverload;
    if (m1Commanded) {
      this.smcElapsedMs = Math.min(Q6_SMC_RAMP_MS, this.smcElapsedMs + safeDtMs);
      this.smcProgress = this.smcElapsedMs / Q6_SMC_RAMP_MS;
      this.smcBypassClosed = this.smcElapsedMs >= Q6_SMC_RAMP_MS;
      this.m1State = this.smcBypassClosed ? 'RUNNING' : 'STARTING';
      const speedFactor = 0.25 + 0.75 * this.smcProgress;
      this.m1AngleDeg = (this.m1AngleDeg + 360 * speedFactor * dtSec) % 360;
    } else {
      this.smcElapsedMs = 0;
      this.smcProgress = 0;
      this.smcBypassClosed = false;
      this.m1State = 'STOP';
    }

    // 2. 變頻器 INV（40% 24Hz / 100% 60Hz）與 M2 泵
    const m2Commanded =
      this.loads.MC2 && this.loads.INV_FWD && !this.controls.invOverload;
    if (m2Commanded) {
      this.m2SpeedMode = this.loads.INV_SPS ? 'LOW_40' : 'HIGH_100';
      this.invTargetFreqHz =
        this.m2SpeedMode === 'HIGH_100' ? Q6_INV_HIGH_HZ : Q6_INV_LOW_HZ;
    } else {
      this.m2SpeedMode = 'STOP';
      this.invTargetFreqHz = 0;
    }

    if (this.invActualFreqHz < this.invTargetFreqHz) {
      this.invActualFreqHz = Math.min(
        this.invTargetFreqHz,
        this.invActualFreqHz + Q6_INV_ACCEL_HZ_PER_SEC * dtSec,
      );
    } else if (this.invActualFreqHz > this.invTargetFreqHz) {
      this.invActualFreqHz = Math.max(
        this.invTargetFreqHz,
        this.invActualFreqHz - Q6_INV_DECEL_HZ_PER_SEC * dtSec,
      );
    }

    if (this.m2SpeedMode !== 'STOP') {
      const m2SpeedFactor = this.invTargetFreqHz / Q6_INV_HIGH_HZ;
      this.m2AngleDeg = (this.m2AngleDeg + 360 * m2SpeedFactor * dtSec) % 360;
    }

    // 3. 流體模式（FLUID）：SV(PL3) 進水 vs M1 / M2 抽水積分連續液位
    if (this.controls.waterLevelMode === 'FLUID' && dtSec > 0) {
      const inflow = this.loads.PL3 ? Q6_SV_INFLOW_PCT_PER_SEC : 0;
      const outM1 = m1Commanded
        ? Q6_M1_OUTFLOW_PCT_PER_SEC * Math.max(0.25, this.smcProgress)
        : 0;
      const outM2 =
        this.m2SpeedMode === 'HIGH_100'
          ? Q6_M2_HIGH_OUTFLOW_PCT_PER_SEC
          : this.m2SpeedMode === 'LOW_40'
            ? Q6_M2_LOW_OUTFLOW_PCT_PER_SEC
            : 0;
      this.waterLevelPct = clamp(
        this.waterLevelPct + (inflow - outM1 - outM2) * dtSec,
        0,
        100,
      );
    }
  }

  public getSnapshot(): Q6PlantSnapshot {
    const pxs = this.computePxsActive();
    return {
      controls: { ...this.controls },
      loads: { ...this.loads },
      waterLevelPct: Number(this.waterLevelPct.toFixed(2)),
      waterLevelCode: this.computeLevelCode(pxs),
      pxsActive: pxs,
      smcProgress: Number(this.smcProgress.toFixed(4)),
      smcBypassClosed: this.smcBypassClosed,
      m1State: this.m1State,
      m2SpeedMode: this.m2SpeedMode,
      invTargetFreqHz: this.invTargetFreqHz,
      invActualFreqHz: Number(this.invActualFreqHz.toFixed(1)),
      m1AngleDeg: this.m1AngleDeg,
      m2AngleDeg: this.m2AngleDeg,
    };
  }
}
