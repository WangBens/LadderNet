import { HEADLESS_DT_MS, stepClosedLoop } from '@laddernet/core-grader';
import { Q6PlantModel, type PhysicalActionType } from '@laddernet/core-plant';
import { compileLadderToDsl, PlcVM } from '@laddernet/core-plc';
import { createWiringSolver } from '@laddernet/core-wiring';
import {
  q6GoldenLadderStl,
  q6GoldenNetlistNpn,
  q6GoldenNetlistPnp,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import { matchesGuideTargetControl } from '../src/components/ActionGuideView.js';
import {
  Q6_OFFICIAL_RUBRIC_ITEMS,
  Q6_TUTORIAL_UNITS,
} from '../src/data/q6ActionGuideData.js';

describe('Phase 8.2: Q6 Action Guide 7 Interactive Units & 69-Weight Official Rubric Verification', () => {
  it('sums Q6 rubric secondary weights to exact 69 points across all 7 official items (壹～柒)', () => {
    expect(Q6_OFFICIAL_RUBRIC_ITEMS.length).toBe(7);
    const totalWeight = Q6_OFFICIAL_RUBRIC_ITEMS.reduce(
      (sum, item) => sum + item.secondaryWeight,
      0,
    );
    expect(totalWeight).toBe(69);
    expect(Q6_TUTORIAL_UNITS.length).toBe(7);
  });

  it('Hardening v6 (B1): matchesGuideTargetControl and explicit isActionTriggered unblock all WATER_LEVEL and SMC_OL manual tutorial steps', () => {
    // 1. 通用目標比對函式須支援完整比對與去 _TEST / _RESET 後綴比對
    expect(matchesGuideTargetControl('WATER_LEVEL', 'WATER_LEVEL')).toBe(true);
    expect(matchesGuideTargetControl('SMC_OL_TEST', 'SMC_OL')).toBe(true);
    expect(matchesGuideTargetControl('SMC_OL_RESET', 'SMC_OL')).toBe(true);
    expect(matchesGuideTargetControl('INV_OL_TEST', 'INV_OL')).toBe(true);
    expect(matchesGuideTargetControl('TH1_TEST', 'TH1')).toBe(true);
    expect(matchesGuideTargetControl('HMI_PB1', 'PB1')).toBe(true);
    expect(matchesGuideTargetControl('WATER_LEVEL', 'PB1')).toBe(false);
    expect(matchesGuideTargetControl('SMC_OL_TEST', 'INV_OL')).toBe(false);
    expect(matchesGuideTargetControl(null, 'PB1')).toBe(false);

    // 2. 逐一檢查 Q6 7 個單元中所有 WATER_LEVEL / SMC_OL_TEST / SMC_OL_RESET 步驟皆具明確 isActionTriggered
    const waterAndOlSteps = Q6_TUTORIAL_UNITS.flatMap((u) => u.steps).filter(
      (s) =>
        s.targetControl === 'WATER_LEVEL' ||
        s.targetControl === 'SMC_OL_TEST' ||
        s.targetControl === 'SMC_OL_RESET',
    );
    expect(waterAndOlSteps.length).toBe(9);

    for (const step of waterAndOlSteps) {
      expect(step.isActionTriggered, `步驟 ${step.id} 缺少明確 isActionTriggered`).toBeDefined();
      if (step.targetControl === 'WATER_LEVEL') {
        expect(step.isActionTriggered!('SET_SWITCH', 'WATER_LEVEL', 40)).toBe(true);
        expect(step.isActionTriggered!('SET_SWITCH', 'WATER_LEVEL', '2')).toBe(true);
        expect(step.isActionTriggered!('PRESS', 'PB1')).toBe(false);
      } else if (step.targetControl === 'SMC_OL_TEST') {
        expect(step.isActionTriggered!('TRIP', 'SMC_OL')).toBe(true);
        expect(step.isActionTriggered!('RESET', 'SMC_OL')).toBe(false);
      } else if (step.targetControl === 'SMC_OL_RESET') {
        expect(step.isActionTriggered!('RESET', 'SMC_OL')).toBe(true);
        expect(step.isActionTriggered!('TRIP', 'SMC_OL')).toBe(false);
      }
    }
  });

  it('Phase 8 Polish (#8): Unit 4 (q6-u4-ems) guides PB6 latch -> PB6 release -> PB5 reset -> PB1 restart with 1:1 matching highlights and triggers', () => {
    const unit4 = Q6_TUTORIAL_UNITS.find((u) => u.id === 'q6-u4-ems');
    expect(unit4).toBeDefined();
    expect(unit4!.steps.map((s) => s.id)).toEqual([
      'q6-u4-s1',
      'q6-u4-s2',
      'q6-u4-s3',
      'q6-u4-s4',
    ]);
    expect(unit4!.steps.map((s) => s.targetControl)).toEqual([
      'PB6',
      'PB6',
      'PB5',
      'PB1',
    ]);

    const [s1, s2, s3, s4] = unit4!.steps;
    // s1：壓下 PB6 急停
    expect(s1!.isActionTriggered!('SET_SWITCH', 'PB6', true)).toBe(true);
    expect(s1!.isActionTriggered!('SET_SWITCH', 'PB6', 'LATCHED')).toBe(true);
    expect(s1!.isActionTriggered!('SET_SWITCH', 'PB6', false)).toBe(false);
    // s2：旋開釋放 PB6（不可錯高亮 PB5）
    expect(s2!.isActionTriggered!('SET_SWITCH', 'PB6', false)).toBe(true);
    expect(s2!.isActionTriggered!('SET_SWITCH', 'PB6', 'NORMAL')).toBe(true);
    expect(s2!.isActionTriggered!('SET_SWITCH', 'PB6', true)).toBe(false);
    expect(s2!.isActionTriggered!('PRESS', 'PB5')).toBe(false);
    // s3：按 PB5 故障復歸
    expect(s3!.isActionTriggered!('PRESS', 'PB5')).toBe(true);
    expect(s3!.isActionTriggered!('PRESS', 'PB1')).toBe(false);
    // s4：按 PB1 依 S3 續行
    expect(s4!.isActionTriggered!('PRESS', 'PB1')).toBe(true);
    expect(s4!.isActionTriggered!('PRESS', 'PB5')).toBe(false);
  });

  it(
    'completes all 7 Q6 tutorial units cleanly on BOTH PNP and NPN golden netlists with golden STL',
    { timeout: 20000 },
    () => {
      const dsl = compileLadderToDsl(q6GoldenLadderStl);

      for (const [label, netlist] of [
        ['PNP', q6GoldenNetlistPnp],
        ['NPN', q6GoldenNetlistNpn],
      ] as const) {
        const solver = createWiringSolver(netlist);

        for (const unit of Q6_TUTORIAL_UNITS) {
          const plant = new Q6PlantModel();
          const vm = new PlcVM(dsl);
          let prevOutputs: Record<string, boolean> = {};

          const advance = (ms: number) => {
            const steps = Math.max(1, Math.round(ms / HEADLESS_DT_MS));
            for (let i = 0; i < steps; i += 1) {
              const tick = stepClosedLoop(
                plant,
                solver,
                vm,
                prevOutputs,
                HEADLESS_DT_MS,
              );
              prevOutputs = tick.plcOutputs;
            }
          };

          const dispatch = (
            action: PhysicalActionType,
            target: string,
            value?: string | boolean | number,
          ) => {
            plant.applyAction(action, target, value);
          };

          // 開機首掃（M8002 → SET S0）
          advance(120);

          if (unit.setupActions) {
            for (const act of unit.setupActions) {
              dispatch(act.action, act.target, act.value);
              if (act.advanceMs && act.advanceMs > 0) {
                advance(act.advanceMs);
              }
            }
          }

          for (const step of unit.steps) {
            for (const act of step.autoDemoActions) {
              dispatch(act.action, act.target, act.value);
              advance(act.advanceMs ?? 40);
            }

            if (step.fastForwardMs) {
              let waited = 0;
              while (waited < step.fastForwardMs) {
                advance(100);
                waited += 100;
                if (step.isCompleted(plant.getSnapshot(), vm.getMemorySnapshot())) {
                  break;
                }
              }
            } else {
              advance(80);
            }

            const done = step.isCompleted(plant.getSnapshot(), vm.getMemorySnapshot());
            expect(
              done,
              `[${label}] Q6 動作導覽單元「${unit.shortTitle}」步驟「${step.title}」未達標`,
            ).toBe(true);
          }
        }
      }
    },
  );
});
