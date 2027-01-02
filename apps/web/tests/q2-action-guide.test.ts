import { HEADLESS_DT_MS, stepClosedLoop } from '@laddernet/core-grader';
import { Q2PlantModel, type PhysicalActionType } from '@laddernet/core-plant';
import {
  compileLadderToDsl,
  HmiRuntimeBridge,
  PlcVM,
} from '@laddernet/core-plc';
import { createWiringSolver } from '@laddernet/core-wiring';
import {
  q2GoldenHmi,
  q2GoldenLadderStl,
  q2GoldenNetlist,
  q2TestbenchSuite,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  Q2_OFFICIAL_RUBRIC_ITEMS,
  Q2_TUTORIAL_UNITS,
} from '../src/data/q2ActionGuideData.js';

describe('Phase 4.2: Q2 Action Guide 5 Interactive Units Headless Verification', () => {
  it('completes all 5 Q2 tutorial units with golden netlist, golden HMI and golden STL+CMP program', () => {
    const dsl = compileLadderToDsl(q2GoldenLadderStl);
    const solver = createWiringSolver(q2GoldenNetlist);

    for (const unit of Q2_TUTORIAL_UNITS) {
      const plant = new Q2PlantModel();
      const vm = new PlcVM(dsl);
      const hmi = new HmiRuntimeBridge(q2GoldenHmi);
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

      // 開機掃描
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
          `Q2 單元 ${unit.unitNumber} 步驟 ${step.id}（${step.title}）應順利達標`,
        ).toBe(true);
      }
    }
  });

  it('Hardening v5: Q2_OFFICIAL_RUBRIC_ITEMS secondaryWeight matches q2/testbench.json Single Source of Truth (total = 30, maxAllowed = 6)', () => {
    const uiTotal = Q2_OFFICIAL_RUBRIC_ITEMS.reduce((acc, item) => acc + item.secondaryWeight, 0);
    const tbTotal = q2TestbenchSuite.cases.reduce(
      (acc, tc) =>
        acc +
        tc.steps.reduce(
          (sAcc, st) => sAcc + (st.secondaryExpect !== undefined ? (st.secondaryWeight ?? 1) : 0),
          0,
        ),
      0,
    );
    expect(uiTotal).toBe(30);
    expect(tbTotal).toBe(30);
    expect(q2TestbenchSuite.secondaryMaxAllowed).toBe(6);

    for (const tc of q2TestbenchSuite.cases) {
      const uiItem = Q2_OFFICIAL_RUBRIC_ITEMS.find((i) => i.caseId === tc.caseId);
      expect(uiItem, `Missing Q2 rubric item for case ${tc.caseId}`).toBeDefined();
      const caseTbSum = tc.steps.reduce(
        (sAcc, st) => sAcc + (st.secondaryExpect !== undefined ? (st.secondaryWeight ?? 1) : 0),
        0,
      );
      expect(uiItem?.secondaryWeight).toBe(caseTbSum);
    }
  });
});
