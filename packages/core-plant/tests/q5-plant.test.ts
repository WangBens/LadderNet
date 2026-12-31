import { describe, expect, it } from 'vitest';
import {
  Q5_DOOR_SPEED_PCT_PER_SEC,
  Q5_MOTOR_CURRENT_A,
  Q5PlantModel,
} from '../src/q5-plant.js';

describe('Q5PlantModel 自動門物理模型（01300-10802105）', () => {
  it('初始為全閉狀態（doorPosition=0%、LS2 ON、LS1 OFF），且 VS/AS 儀表正常讀值', () => {
    const plant = new Q5PlantModel();
    const snap = plant.getSnapshot();
    expect(snap.door.doorPosition).toBe(0);
    expect(snap.ls2Active).toBe(true);
    expect(snap.ls1Active).toBe(false);
    expect(snap.voltageReadoutV).toBe(220);
    expect(snap.currentReadoutA).toBe(0);

    const inputs = plant.getPhysicalInputs();
    expect(inputs.NFB).toBe(true);
    expect(inputs.COS).toBe(false); // 1 手動
    expect(inputs.LS1).toBe(false);
    expect(inputs.LS2).toBe(true);
    expect(inputs.CB1).toBe(false); // NC 正常閉合 -> actuated=false（與 Q2 一致）
    expect(inputs.CB2).toBe(false);

    plant.applyAction('SET_SWITCH', 'VS', 'OFF');
    expect(plant.getSnapshot().voltageReadoutV).toBe(0);
  });

  it('MC1 正轉以 +25%/s 4 秒全開至 LS1 ON，MC2 反轉以 -25%/s 4 秒全閉至 LS2 ON', () => {
    const plant = new Q5PlantModel();
    expect(Q5_DOOR_SPEED_PCT_PER_SEC).toBe(25);

    // 開門 2 秒 -> 50%（LS1/LS2 皆 OFF），電流顯示額定電流
    for (let i = 0; i < 100; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false }, 20);
    }
    let snap = plant.getSnapshot();
    expect(snap.door.doorPosition).toBeCloseTo(50, 1);
    expect(snap.door.direction).toBe('OPENING');
    expect(snap.ls1Active).toBe(false);
    expect(snap.ls2Active).toBe(false);
    expect(snap.currentReadoutA).toBe(Q5_MOTOR_CURRENT_A);

    // 再開 2 秒 -> 100%（LS1 ON）
    for (let i = 0; i < 100; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false }, 20);
    }
    snap = plant.getSnapshot();
    expect(snap.door.doorPosition).toBe(100);
    expect(snap.ls1Active).toBe(true);
    expect(snap.ls2Active).toBe(false);

    // 反轉關門 4 秒 -> 0%（LS2 ON）
    for (let i = 0; i < 200; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: true }, 20);
    }
    snap = plant.getSnapshot();
    expect(snap.door.doorPosition).toBe(0);
    expect(snap.ls2Active).toBe(true);
    expect(snap.ls1Active).toBe(false);
  });

  it('NFB OFF 停電期間精確保留 doorPosition（支援項次 參／陸 中途停電復電）', () => {
    const plant = new Q5PlantModel();
    for (let i = 0; i < 100; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false }, 20);
    }
    expect(plant.getSnapshot().door.doorPosition).toBe(50);

    plant.applyAction('SET_SWITCH', 'NFB', false);
    for (let i = 0; i < 50; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false }, 20);
    }
    const offSnap = plant.getSnapshot();
    expect(offSnap.door.doorPosition).toBe(50);
    expect(offSnap.door.motorRunning).toBe(false);
    expect(offSnap.voltageReadoutV).toBe(0);
    expect(offSnap.currentReadoutA).toBe(0);

    plant.applyAction('SET_SWITCH', 'NFB', true);
    const onSnap = plant.getSnapshot();
    expect(onSnap.door.doorPosition).toBe(50);
    expect(onSnap.ls1Active).toBe(false);
    expect(onSnap.ls2Active).toBe(false);
  });

  it('MC1 與 MC2 同時激磁時立即觸發 interlockFault 錯誤鎖定並停止門體移動', () => {
    const plant = new Q5PlantModel(undefined, 40);
    plant.stepPhysics({ MC1: true, MC2: true }, 20);
    const snap = plant.getSnapshot();
    expect(snap.door.interlockFault).toBe(true);
    expect(snap.door.motorRunning).toBe(false);
    expect(snap.door.doorPosition).toBe(40);

    // 錯誤鎖定後單獨送 MC1 仍不可移動，須 reset 解除
    plant.stepPhysics({ MC1: true, MC2: false }, 1000);
    expect(plant.getSnapshot().door.doorPosition).toBe(40);
  });

  it('CB1/CB2 跳開極性與第二題一致，FORCE_MC1/FORCE_MC2 正確反饋至實體輸入', () => {
    const plant = new Q5PlantModel();
    plant.applyAction('TRIP', 'CB1');
    plant.applyAction('SET_SWITCH', 'CB2', 'OFF');
    expect(plant.getPhysicalInputs().CB1).toBe(true);
    expect(plant.getPhysicalInputs().CB2).toBe(true);

    plant.applyAction('RESET', 'CB1');
    plant.applyAction('RESET', 'CB2');
    expect(plant.getPhysicalInputs().CB1).toBe(false);
    expect(plant.getPhysicalInputs().CB2).toBe(false);

    plant.applyAction('PRESS', 'FORCE_MC1');
    expect(plant.getPhysicalInputs().MC1).toBe(true);
    plant.applyAction('RELEASE', 'FORCE_MC1');
    expect(plant.getPhysicalInputs().MC1).toBe(false);
  });
});
