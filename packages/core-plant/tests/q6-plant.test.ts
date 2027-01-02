import { describe, expect, it } from 'vitest';
import {
  Q6_INV_HIGH_HZ,
  Q6_INV_LOW_HZ,
  Q6_SMC_RAMP_MS,
  Q6PlantModel,
} from '../src/index.js';

describe('Phase 8.1: Q6PlantModel (01300 Q6 Sewage Tank Discharge Control)', () => {
  it('maps waterLevelPct to PXS1–PXS6 thresholds (15/30/45/60/75/90%) and JIG presets 0..6', () => {
    const plant = new Q6PlantModel();

    for (let code = 0; code <= 6; code += 1) {
      plant.applyAction('SET_SWITCH', 'WATER_LEVEL', String(code));
      plant.stepPhysics({}, 20);
      const snap = plant.getSnapshot();
      const sw = plant.getPhysicalInputs();

      expect(snap.waterLevelCode).toBe(code);
      expect(sw['PXS1']).toBe(code >= 1);
      expect(sw['PXS2']).toBe(code >= 2);
      expect(sw['PXS3']).toBe(code >= 3);
      expect(sw['PXS4']).toBe(code >= 4);
      expect(sw['PXS5']).toBe(code >= 5);
      expect(sw['PXS6']).toBe(code >= 6);
    }

    // 精準百分比測試（59% -> S3, 60% -> S4）
    plant.applyAction('SET_SWITCH', 'WATER_LEVEL', 59);
    plant.stepPhysics({}, 20);
    expect(plant.getSnapshot().waterLevelCode).toBe(3);

    plant.applyAction('SET_SWITCH', 'WATER_LEVEL', 60);
    plant.stepPhysics({}, 20);
    expect(plant.getSnapshot().waterLevelCode).toBe(4);
  });

  it('models SMC 3.0s soft-start linear ramp, SMC_BYPASS closure, and reset on stop or SMC_OL', () => {
    const plant = new Q6PlantModel();
    const loads = { MC1: true, SMC_START: true };

    // 1.5s 中途：啟動中（M1_STARTING），SMC_BYPASS 尚未閉合
    for (let t = 0; t < 1500; t += 100) {
      plant.stepPhysics(loads, 100);
    }
    const mid = plant.getSnapshot();
    expect(mid.m1State).toBe('STARTING');
    expect(mid.smcProgress).toBeCloseTo(0.5, 2);
    expect(mid.smcBypassClosed).toBe(false);
    expect(plant.getPhysicalInputs()['SMC_BYPASS']).toBe(false);
    expect(plant.getDerivedLoads()['M1_STARTING']).toBe(true);
    expect(plant.getDerivedLoads()['M1_RUNNING']).toBe(false);

    // 再跑 1.5s（累計 3.0s = Q6_SMC_RAMP_MS）：啟動完成，M1_RUNNING + SMC_BYPASS 閉合
    for (let t = 0; t < Q6_SMC_RAMP_MS - 1500; t += 100) {
      plant.stepPhysics(loads, 100);
    }
    const done = plant.getSnapshot();
    expect(done.m1State).toBe('RUNNING');
    expect(done.smcProgress).toBe(1);
    expect(done.smcBypassClosed).toBe(true);
    expect(plant.getPhysicalInputs()['SMC_BYPASS']).toBe(true);
    expect(plant.getDerivedLoads()['M1_STARTING']).toBe(false);
    expect(plant.getDerivedLoads()['M1_RUNNING']).toBe(true);
    expect(plant.getDerivedLoads()['M1_ACTIVE']).toBe(true);

    // SMC_OL 跳脫：立即停止並重置 smcProgress 與 SMC_BYPASS
    plant.applyAction('TRIP', 'SMC_OL');
    plant.stepPhysics(loads, 100);
    expect(plant.getSnapshot().m1State).toBe('STOP');
    expect(plant.getSnapshot().smcProgress).toBe(0);
    expect(plant.getSnapshot().smcBypassClosed).toBe(false);
    expect(plant.getPhysicalInputs()['SMC_OL']).toBe(true);

    // 復歸 SMC_OL 並停機再重啟
    plant.applyAction('RESET', 'SMC_OL');
    plant.stepPhysics({}, 100);
    expect(plant.getPhysicalInputs()['SMC_OL']).toBe(false);
  });

  it('models INV 40% (FWD+SPS = 24Hz) / 100% (FWD only = 60Hz) speed switching, smooth accel/decel, and INV_OL trip', () => {
    const plant = new Q6PlantModel();

    // 低速 40%（MC2 + INV_FWD + INV_SPS=true → 24Hz）
    for (let t = 0; t < 2000; t += 100) {
      plant.stepPhysics({ MC2: true, INV_FWD: true, INV_SPS: true }, 100);
    }
    expect(plant.getSnapshot().m2SpeedMode).toBe('LOW_40');
    expect(plant.getSnapshot().invTargetFreqHz).toBe(Q6_INV_LOW_HZ);
    expect(plant.getSnapshot().invActualFreqHz).toBeCloseTo(Q6_INV_LOW_HZ, 2);
    expect(plant.getDerivedLoads()['M2_LOW']).toBe(true);
    expect(plant.getDerivedLoads()['M2_HIGH']).toBe(false);

    // 切換高速 100%（MC2 + INV_FWD, INV_SPS=false → 60Hz）
    for (let t = 0; t < 3000; t += 100) {
      plant.stepPhysics({ MC2: true, INV_FWD: true, INV_SPS: false }, 100);
    }
    expect(plant.getSnapshot().m2SpeedMode).toBe('HIGH_100');
    expect(plant.getSnapshot().invTargetFreqHz).toBe(Q6_INV_HIGH_HZ);
    expect(plant.getSnapshot().invActualFreqHz).toBeCloseTo(Q6_INV_HIGH_HZ, 2);
    expect(plant.getDerivedLoads()['M2_LOW']).toBe(false);
    expect(plant.getDerivedLoads()['M2_HIGH']).toBe(true);

    // 停機減速（6s 減速 60Hz -> 0Hz，跑 3s 應降至約 30Hz）
    for (let t = 0; t < 3000; t += 100) {
      plant.stepPhysics({ MC2: false, INV_FWD: false, INV_SPS: false }, 100);
    }
    expect(plant.getSnapshot().m2SpeedMode).toBe('STOP');
    expect(plant.getSnapshot().invActualFreqHz).toBeCloseTo(30, 1);

    // INV_OL 跳脫時強制歸零
    plant.applyAction('TRIP', 'INV_OL');
    plant.stepPhysics({ MC2: true, INV_FWD: true, INV_SPS: false }, 100);
    expect(plant.getSnapshot().m2SpeedMode).toBe('STOP');
    expect(plant.getPhysicalInputs()['INV_OL']).toBe(true);
  });

  it('integrates continuous water level in FLUID mode (SV inflow vs M1/M2 outflow) and handles PB6 EMS latch & NFB OFF', () => {
    const plant = new Q6PlantModel();
    plant.applyAction('SET_SWITCH', 'WATER_LEVEL_MODE', 'FLUID');
    plant.applyAction('SET_SWITCH', 'WATER_LEVEL', 20);

    // 開啟進水電磁閥（PL3=true）：水位上升
    for (let t = 0; t < 2000; t += 100) {
      plant.stepPhysics({ PL3: true }, 100);
    }
    const levelAfterInflow = plant.getSnapshot().waterLevelPct;
    expect(levelAfterInflow).toBeGreaterThan(35);
    expect(plant.getDerivedLoads()['SV']).toBe(true);

    // 關閉進水、開啟 M2 高速抽水（INV_SPS=false）：水位下降
    for (let t = 0; t < 2000; t += 100) {
      plant.stepPhysics({ PL3: false, MC2: true, INV_FWD: true, INV_SPS: false }, 100);
    }
    expect(plant.getSnapshot().waterLevelPct).toBeLessThan(levelAfterInflow - 10);

    // PB6 (EMS) 保持型急停與 NFB 斷電
    plant.applyAction('PRESS', 'PB6');
    expect(plant.getPhysicalInputs()['PB6']).toBe(true);
    expect(plant.getPhysicalInputs()['EMS']).toBe(true);
    plant.applyAction('RELEASE', 'PB6');
    expect(plant.getPhysicalInputs()['PB6']).toBe(false);

    plant.applyAction('SET_SWITCH', 'NFB', 'OFF');
    expect(plant.isMainPowerOn()).toBe(false);
    plant.stepPhysics({ MC1: true, SMC_START: true, MC2: true, INV_FWD: true }, 100);
    expect(plant.getSnapshot().m1State).toBe('STOP');
    expect(plant.getSnapshot().m2SpeedMode).toBe('STOP');
  });
});
