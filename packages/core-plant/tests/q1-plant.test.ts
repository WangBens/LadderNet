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
});
