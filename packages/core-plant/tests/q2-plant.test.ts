import { describe, expect, it } from 'vitest';
import { Q2PlantModel } from '../src/index.js';

describe('Q2PlantModel (01300 Question 2 Dual-Pump Water Tower)', () => {
  it('models water tower dual-ball float switches (HIGH/MID/LOW) and pump filling dynamics', () => {
    const plant = new Q2PlantModel();
    expect(plant.isMainPowerOn()).toBe(true);

    // 預設滿水（100%）：LS1U=false, LS1D=false
    let snap = plant.getSnapshot();
    expect(snap.waterLevelPct).toBe(100);
    expect(snap.ls1uNotFull).toBe(false);
    expect(snap.ls1dLow).toBe(false);
    expect(plant.getPhysicalInputs().LS1U).toBe(false);
    expect(plant.getPhysicalInputs().LS1D).toBe(false);

    // 設為中水位（MID = 55%）：LS1U=true, LS1D=false
    plant.applyAction('SET_SWITCH', 'WATER_LEVEL', 'MID');
    snap = plant.getSnapshot();
    expect(snap.ls1uNotFull).toBe(true);
    expect(snap.ls1dLow).toBe(false);

    // 設為低水位（LOW = 10%）：LS1U=true, LS1D=true
    plant.applyAction('SET_SWITCH', 'WATER_LEVEL', 'LOW');
    snap = plant.getSnapshot();
    expect(snap.ls1uNotFull).toBe(true);
    expect(snap.ls1dLow).toBe(true);
    expect(plant.getPhysicalInputs().LS1D).toBe(true);
    expect(plant.getPhysicalInputs().LS1U).toBe(true);

    // 單機運轉 10 秒：水位上升 20%（10% -> 30%，脫離低水位但仍未滿水）
    for (let i = 0; i < 500; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false, BZ: false }, 20);
    }
    snap = plant.getSnapshot();
    expect(snap.waterLevelPct).toBeCloseTo(30, 1);
    expect(snap.ls1dLow).toBe(false);
    expect(snap.ls1uNotFull).toBe(true);
    expect(snap.currentReadoutA).toBe(7.8);

    // 雙機運轉 15 秒：再上升 60%（30% -> 90%，達滿水 LS1U=false）
    for (let i = 0; i < 750; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: true, BZ: false }, 20);
    }
    snap = plant.getSnapshot();
    expect(snap.waterLevelPct).toBeCloseTo(90, 1);
    expect(snap.ls1uNotFull).toBe(false);
    expect(snap.currentReadoutA).toBe(15.6);
  });

  it('models COS2 reservoir float, CB1/CB2 NC breaker trip, EMS latch, FORCE_MC2 and NFB power loss', () => {
    const plant = new Q2PlantModel();

    // 預設 COS2='2'（允許抽水 -> physicalInputs.COS2 = true）
    expect(plant.getPhysicalInputs().COS2).toBe(true);
    plant.applyAction('SET_SWITCH', 'COS2', '1');
    expect(plant.getPhysicalInputs().COS2).toBe(false);

    // CB1 / CB2 預設正常閉合（actuated = false）；跳開後 actuated = true
    expect(plant.getPhysicalInputs().CB1).toBe(false);
    plant.applyAction('TRIP', 'CB1');
    expect(plant.getPhysicalInputs().CB1).toBe(true);
    plant.applyAction('RESET', 'CB1');
    expect(plant.getPhysicalInputs().CB1).toBe(false);

    // EMS 急停自鎖與解除
    plant.applyAction('PRESS', 'EMS');
    expect(plant.getPhysicalInputs().EMS).toBe(true);
    plant.applyAction('RELEASE', 'EMS');
    expect(plant.getPhysicalInputs().EMS).toBe(false);

    // §7.4(1) FORCE_MC2 故障注入（即使 PLC 未輸出，MC2 輔點回饋仍為 true）
    plant.applyAction('SET_SWITCH', 'FORCE_MC2', true);
    expect(plant.getPhysicalInputs().MC2).toBe(true);
    plant.stepPhysics({ MC1: false, MC2: false, BZ: false }, 20);
    expect(plant.getSnapshot().pumps.M2.running).toBe(true);
    expect(plant.getSnapshot().currentReadoutA).toBe(7.8);

    // NFB 斷電 -> 電壓 0V、電流 0A、接觸器與主電源皆斷
    plant.applyAction('SET_SWITCH', 'NFB', false);
    expect(plant.isMainPowerOn()).toBe(false);
    plant.stepPhysics({ MC1: true, MC2: true, BZ: true }, 20);
    expect(plant.getSnapshot().voltageReadoutV).toBe(0);
    expect(plant.getSnapshot().currentReadoutA).toBe(0);
    expect(plant.getPhysicalInputs().MC2).toBe(false);
  });

  it('supports optional AUTO_DRAIN water consumption (defaults false for deterministic grading)', () => {
    const plant = new Q2PlantModel(undefined, 100);
    expect(plant.getSnapshot().controls.autoDrainEnabled).toBe(false);

    // 預設關閉自動用水：停泵 10 秒水位不變
    for (let i = 0; i < 500; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: false, BZ: false }, 20);
    }
    expect(plant.getSnapshot().waterLevelPct).toBe(100);

    // 開啟自動用水：停泵 10 秒水位下降 45%（100 -> 55%）
    plant.applyAction('SET_SWITCH', 'AUTO_DRAIN', true);
    expect(plant.getSnapshot().controls.autoDrainEnabled).toBe(true);
    for (let i = 0; i < 500; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: false, BZ: false }, 20);
    }
    expect(plant.getSnapshot().waterLevelPct).toBeCloseTo(55, 1);

    // 單機運轉 10 秒：淨增 (+2.0 - 0.4) * 10 = +16%（55 -> 71%）
    for (let i = 0; i < 500; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false, BZ: false }, 20);
    }
    expect(plant.getSnapshot().waterLevelPct).toBeCloseTo(71, 1);

    // 雙機運轉 5 秒：淨增 (+4.0 - 0.4) * 5 = +18%（71 -> 89%）
    for (let i = 0; i < 250; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: true, BZ: false }, 20);
    }
    expect(plant.getSnapshot().waterLevelPct).toBeCloseTo(89, 1);
  });
});
