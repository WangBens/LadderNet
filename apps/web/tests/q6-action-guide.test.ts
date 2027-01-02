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
