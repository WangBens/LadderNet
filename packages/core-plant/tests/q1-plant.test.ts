import { describe, expect, it } from 'vitest';
import { Q1PlantModel } from '../src/q1-plant.js';

describe('core-plant Q1PlantModel', () => {
  it('exposes physical inputs including SR safeReady and MC auxiliary feedback without PLC addresses', () => {
    const plant = new Q1PlantModel();
    expect(plant.getPhysicalInputs()).toMatchObject({
      NFB: true,
      CB1: false,
      CB2: true,
      PB1: false,
      PB2: false,
      PB6: false,
      COS: false,
      TH1: false,
      TH2: false,
      TH3: false,
      SR: true,
      MC1: false,
      MC2: false,
      MC3: false,
    });

    plant.applyAction('PRESS', 'PB2');
    plant.applyAction('SET_SWITCH', 'COS', '2');
    plant.applyAction('TRIP', 'TH1');
    plant.syncContactorFeedback({ MC1: true });

    expect(plant.getPhysicalInputs()).toMatchObject({
      PB2: true,
      COS: true,
      TH1: true,
      MC1: true,
    });
  });

  it('advances 3-segment conveyor items according to 5s / 10s / 5s travel durations and clears them sequentially', () => {
    const plant = new Q1PlantModel();

    // 啟動 M1 運行 100ms 讓第 1 顆工件進料
    plant.stepPhysics({ MC1: true, MC2: false, MC3: false }, 100);
    expect(plant.getSnapshot().items.length).toBe(1);
    expect(plant.getSnapshot().items[0]?.segment).toBe(1);

    // M1 停止，只開 M1+M2+M3 跑 5 秒：首顆工件應從段 1 進入段 2
    for (let i = 0; i < 250; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: true, MC3: true }, 20);
    }
    expect(plant.getSnapshot().items.some((it) => it.segment === 2)).toBe(true);

    // M1 停機，僅 M2+M3 跑 10 秒再僅 M3 跑 5 秒：段 2/3 上所有殘留工件應全數清離
    for (let i = 0; i < 500; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: true, MC3: true }, 20);
    }
    for (let i = 0; i < 250; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: false, MC3: true }, 20);
    }
    // 僅剩原本還在段 1 未進段 2 的工件（若有），段 2 與段 3 必清空
    const snap = plant.getSnapshot();
    expect(snap.items.filter((it) => it.segment >= 2)).toHaveLength(0);
  });

  it('reports 220V voltmeter readout when NFB is ON and VS selects a phase pair', () => {
    const plant = new Q1PlantModel();
    expect(plant.getSnapshot().voltageReadoutV).toBe(220);

    plant.applyAction('SET_SWITCH', 'VS', 'OFF');
    expect(plant.getSnapshot().voltageReadoutV).toBe(0);

    plant.applyAction('SET_SWITCH', 'VS', 'VST');
    expect(plant.getSnapshot().voltageReadoutV).toBe(220);

    plant.applyAction('SET_SWITCH', 'NFB', false);
    expect(plant.getSnapshot().voltageReadoutV).toBe(0);
  });

  it('Phase 2.10: stops spawning new items immediately on PB1 stop/clear even while M1 runs 5s, clears all belts to 0, and resumes only on PB2', () => {
    const plant = new Q1PlantModel();

    // 正常按 PB2 啟動並跑 3 秒讓 M1 進料 2 顆貨物
    plant.applyAction('PRESS', 'PB2');
    plant.applyAction('RELEASE', 'PB2');
    for (let i = 0; i < 150; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false, MC3: false }, 20);
    }
    const itemsBeforeStop = plant.getSnapshot().items;
    expect(itemsBeforeStop.length).toBeGreaterThanOrEqual(1);
    const maxIdBeforeStop = Math.max(...itemsBeforeStop.map((it) => it.id));

    // 按下 PB1 停止／清料：即使 M1 續跑 5 秒清料，也絕不可再產生任何新貨物
    plant.applyAction('PRESS', 'PB1');
    plant.applyAction('RELEASE', 'PB1');
    for (let i = 0; i < 250; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: true, MC3: true }, 20);
      const curIds = plant.getSnapshot().items.map((it) => it.id);
      for (const id of curIds) {
        expect(id).toBeLessThanOrEqual(maxIdBeforeStop);
      }
    }

    // 續跑 M2+M3 10 秒、M3 5 秒完成全線清料：三段輸送帶貨物必須完全歸零
    for (let i = 0; i < 500; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: true, MC3: true }, 20);
    }
    for (let i = 0; i < 250; i += 1) {
      plant.stepPhysics({ MC1: false, MC2: false, MC3: true }, 20);
    }
    expect(plant.getSnapshot().items).toHaveLength(0);

    // 停機清料後若僅再度啟動 M1（未按 PB2）仍保持停料；按 PB2 後才恢復進料
    plant.stepPhysics({ MC1: true, MC2: false, MC3: false }, 100);
    expect(plant.getSnapshot().items).toHaveLength(0);

    plant.applyAction('PRESS', 'PB2');
    plant.applyAction('RELEASE', 'PB2');
    for (let i = 0; i < 120; i += 1) {
      plant.stepPhysics({ MC1: true, MC2: false, MC3: false }, 20);
    }
    expect(plant.getSnapshot().items.length).toBeGreaterThanOrEqual(1);
  });
});
