import { HEADLESS_DT_MS, stepClosedLoop } from '@laddernet/core-grader';
import { Q3PlantModel, type PhysicalActionType } from '@laddernet/core-plant';
import {
  compileLadderToDsl,
  HmiRuntimeBridge,
  PlcVM,
} from '@laddernet/core-plc';
import { createWiringSolver } from '@laddernet/core-wiring';
import {
  q3BuiltinHmi,
  q3GoldenLadderStl,
  q3GoldenNetlist,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  Q3_OFFICIAL_RUBRIC_ITEMS,
  Q3_TUTORIAL_UNITS,
} from '../src/data/q3ActionGuideData.js';

describe('Phase 5.2: Q3 Action Guide 7 Interactive Units & 107-Weight Rubric Verification', () => {
  it('sums Q3 rubric secondary weights to exact 107 points across all 9 official items', () => {
    expect(Q3_OFFICIAL_RUBRIC_ITEMS.length).toBe(9);
    const totalWeight = Q3_OFFICIAL_RUBRIC_ITEMS.reduce(
      (sum, item) => sum + item.secondaryWeight,
      0,
    );
    expect(totalWeight).toBe(107);
  });

  it('completes all 7 Q3 tutorial units with golden netlist, built-in dual-page HMI and 69-rung golden STL', () => {
    const dsl = compileLadderToDsl(q3GoldenLadderStl);
    const solver = createWiringSolver(q3GoldenNetlist);

    for (const unit of Q3_TUTORIAL_UNITS) {
      const plant = new Q3PlantModel();
      const vm = new PlcVM(dsl);
      const hmi = new HmiRuntimeBridge(q3BuiltinHmi);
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
            hmi,
          );
          prevOutputs = tick.plcOutputs;
        }
      };

      const dispatch = (
        action: PhysicalActionType,
        target: string,
        value?: string | boolean | number,
      ) => {
        if (!hmi.applyAction(action, target, value)) {
          plant.applyAction(action, target, value);
        }
      };

      // 開機首掃
      advance(40);

      // 單元前置設定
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
          advance(40);
        }

        const done = step.isCompleted(plant.getSnapshot(), vm.getMemorySnapshot());
        expect(
          done,
          `Q3 單元 ${unit.unitNumber} 步驟 ${step.id}（${step.title}）應順利達標`,
        ).toBe(true);
      }
    }
  });
});
