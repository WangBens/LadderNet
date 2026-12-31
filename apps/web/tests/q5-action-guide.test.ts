import { HEADLESS_DT_MS, stepClosedLoop } from '@laddernet/core-grader';
import { Q5PlantModel, type PhysicalActionType } from '@laddernet/core-plant';
import { compileLadderToDsl, PlcVM } from '@laddernet/core-plc';
import { createWiringSolver } from '@laddernet/core-wiring';
import { q5GoldenLadderStl, q5GoldenNetlist } from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  Q5_OFFICIAL_RUBRIC_ITEMS,
  Q5_TUTORIAL_UNITS,
} from '../src/data/q5ActionGuideData.js';

describe('Phase 7.2: Q5 Action Guide 7 Interactive Units & 101-Weight Official Rubric Verification', () => {
  it('sums Q5 rubric secondary weights to exact 101 points across all 12 official items', () => {
    expect(Q5_OFFICIAL_RUBRIC_ITEMS.length).toBe(12);
    const totalWeight = Q5_OFFICIAL_RUBRIC_ITEMS.reduce(
      (sum, item) => sum + item.secondaryWeight,
      0,
    );
    expect(totalWeight).toBe(101);
    expect(Q5_TUTORIAL_UNITS.length).toBe(7);
  });

  it(
    'completes all 7 Q5 tutorial units (including NFB OFF->ON door-position preservation, §6.4 and §6.5) with golden netlist & STL',
    { timeout: 15000 },
    () => {
      const dsl = compileLadderToDsl(q5GoldenLadderStl);
      const solver = createWiringSolver(q5GoldenNetlist);

      for (const unit of Q5_TUTORIAL_UNITS) {
        const plant = new Q5PlantModel();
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
            `Q5 單元 ${unit.unitNumber} 步驟 ${step.id}（${step.title}）應順利達標`,
          ).toBe(true);
        }
      }
    },
  );
});
