import { describe, expect, it } from 'vitest';
import {
  Q4_DEFAULT_DSW_VALUE,
  Q4_LOADCELL_FULL_SCALE,
  Q4_MAX_WEIGHT_KG,
  Q4PlantModel,
} from '../src/index.js';

describe('Phase 6.1: Q4PlantModel 粉料秤重機台與 FBs-1HLC5 從站模型', () => {
  it('初始化狀態、SET_DSW、SET_WEIGHT / VR 圈數與 FBs-1HLC5 42307 (K2306) 2-word 映射正確', () => {
    const plant = new Q4PlantModel();
    expect(plant.isMainPowerOn()).toBe(true);
    expect(plant.getDswValue()).toBe(Q4_DEFAULT_DSW_VALUE);
    expect(plant.getSnapshot().weightKg).toBe(0);
    expect(plant.getSnapshot().gateClosed).toBe(true);

    // 設指撥值 1254（125.4 kg）
    plant.applyAction('SET_DSW', 'DSW', 1254);
    expect(plant.getDswValue()).toBe(1254);

    // VR 順時針 3 圈 = 200.0 kg → 42307 顯示值 20000
    plant.applyAction('SET_WEIGHT', 'VR_TURNS', 3);
    expect(plant.getSnapshot().weightKg).toBeCloseTo(Q4_MAX_WEIGHT_KG, 2);
    expect(plant.getSnapshot().loadCellRaw).toBe(Q4_LOADCELL_FULL_SCALE);

    const slave = plant.getModbusSlave();
    expect(slave.stationId).toBe(1);
    expect(slave.baudRate).toBe(19200);
    const words = slave.readHoldingRegisters(2306, 2);
    expect(words).toEqual([20000, 0]);

    // 直接設定重量 88.5 kg → 8850
    plant.applyAction('SET_WEIGHT', 'VR', 88.5);
    expect(slave.readHoldingRegisters(2306, 2)).toEqual([8850, 0]);
  });

  it('M1 下料 (20 kg/s)、MC2 出料 (25 kg/s)、LS-G 機械連動與 FORCE_LS_G 強制覆寫', () => {
    const plant = new Q4PlantModel();

    // MC1 ON 運轉 1 秒 → +20 kg
    for (let i = 0; i < 50; i += 1) {
      plant.stepPhysics({ MC1: true, PL1: true }, 20);
    }
    expect(plant.getSnapshot().weightKg).toBeCloseTo(20.0, 1);
    expect(plant.getSnapshot().m1Running).toBe(true);
    expect(plant.getSnapshot().gateClosed).toBe(true);

    // MC2 ON 開閘出料 0.4 秒 → -10 kg（剩 10 kg），且 LS-G 連動為未動作 (gateClosed=false)
    for (let i = 0; i < 20; i += 1) {
      plant.syncContactorFeedback({ MC2: true, PL2: true });
      plant.stepPhysics({ MC2: true, PL2: true }, 20);
    }
    expect(plant.getSnapshot().weightKg).toBeCloseTo(10.0, 1);
    expect(plant.getSnapshot().gateClosed).toBe(false);
    expect(plant.getPhysicalInputs().COS5).toBe(false);

    // MC2 OFF → 閘門關回，LS-G 動作 (gateClosed=true)
    plant.syncContactorFeedback({ MC2: false });
    plant.stepPhysics({ MC2: false }, 20);
    expect(plant.getSnapshot().gateClosed).toBe(true);
    expect(plant.getPhysicalInputs().COS5).toBe(true);

    // 強制覆寫 FORCE_LS_G = false（模擬閘門未關妥卡住）
    plant.applyAction('SET_SWITCH', 'FORCE_LS_G', false);
    expect(plant.getSnapshot().gateClosed).toBe(false);
    expect(plant.getPhysicalInputs().COS5).toBe(false);

    // 恢復機械連動
    plant.applyAction('SET_SWITCH', 'FORCE_LS_G', 'AUTO');
    expect(plant.getSnapshot().gateClosed).toBe(true);
  });

  it('NFB 斷電強制所有實體負載歸零並維持重量記憶、TH 跳脫阻斷 M1 進料', () => {
    const plant = new Q4PlantModel();
    plant.applyAction('SET_WEIGHT', 'VR', 30);
    plant.applyAction('TRIP', 'TH');
    plant.stepPhysics({ MC1: true }, 200);
    expect(plant.getSnapshot().weightKg).toBeCloseTo(30, 1);
    expect(plant.getSnapshot().m1Running).toBe(false);

    plant.applyAction('RESET', 'TH');
    plant.applyAction('SET_SWITCH', 'NFB', false);
    expect(plant.isMainPowerOn()).toBe(false);
    plant.stepPhysics({ MC2: true, PL2: true }, 500);
    // 斷電期間不排料、重量保持 30 kg，閘門關閉
    expect(plant.getSnapshot().weightKg).toBeCloseTo(30, 1);
    expect(plant.getSnapshot().loads.MC2).toBe(false);
    expect(plant.getSnapshot().gateClosed).toBe(true);
  });
});
