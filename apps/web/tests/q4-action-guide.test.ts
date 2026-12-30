import { HEADLESS_DT_MS, stepClosedLoop } from '@laddernet/core-grader';
import { Q4PlantModel, type PhysicalActionType } from '@laddernet/core-plant';
import {
  compileLadderToDsl,
  HmiRuntimeBridge,
  PlcVM,
} from '@laddernet/core-plc';
import { createWiringSolver } from '@laddernet/core-wiring';
import {
  q4BuiltinHmi,
  q4GoldenLadderStl,
  q4GoldenNetlist,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  Q4_OFFICIAL_RUBRIC_ITEMS,
  Q4_TUTORIAL_UNITS,
} from '../src/data/q4ActionGuideData.js';

describe('Phase 6.2: Q4 Action Guide 6 Interactive Units & 55-Weight Rubric Verification', () => {
  it('sums Q4 rubric secondary weights to exact 55 points across all 5 official items', () => {
    expect(Q4_OFFICIAL_RUBRIC_ITEMS.length).toBe(5);
    const totalWeight = Q4_OFFICIAL_RUBRIC_ITEMS.reduce(
      (sum, item) => sum + item.secondaryWeight,
      0,
    );
    expect(totalWeight).toBe(55);
    expect(Q4_TUTORIAL_UNITS.length).toBe(6);
  });

  it(
    'completes all 6 Q4 tutorial units (including 3s/10s POWER_CYCLE_OUTAGE) with golden netlist, built-in HMI and STL',
    { timeout: 15000 },
    () => {
      const dsl = compileLadderToDsl(q4GoldenLadderStl);
      const solver = createWiringSolver(q4GoldenNetlist);

      for (const unit of Q4_TUTORIAL_UNITS) {
        const plant = new Q4PlantModel();
        const vm = new PlcVM(dsl);
        const hmi = new HmiRuntimeBridge(q4BuiltinHmi);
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
          if (action === 'POWER_CYCLE_OUTAGE') {
            const outageMs = Math.max(
              HEADLESS_DT_MS,
              typeof value === 'number' ? value : Number(value) || 3000,
            );
            plant.applyAction('SET_SWITCH', 'NFB', false);
            advance(HEADLESS_DT_MS);
            vm.powerCycle(Math.max(0, outageMs - HEADLESS_DT_MS));
            hmi.onPlcColdRestart();
            plant.applyAction('SET_SWITCH', 'NFB', true);
            advance(HEADLESS_DT_MS * 4);
            return;
          }
          if (!hmi.applyAction(action, target, value)) {
            plant.applyAction(action, target, value);
          }
        };

        // 開機首掃（完成 M8002 冷重啟與首次 ADPRW Modbus 讀值）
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
            `Q4 單元 ${unit.unitNumber} 步驟 ${step.id}（${step.title}）應順利達標`,
          ).toBe(true);
        }
      }
    },
  );
});
