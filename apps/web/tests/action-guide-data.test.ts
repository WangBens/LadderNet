import { q1TestbenchSuite } from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  Q1_OFFICIAL_RUBRIC_ITEMS,
  Q1_OTHER_DEFECT_RULES,
  Q1_RUBRIC_BY_ID,
  Q1_TUTORIAL_UNITS,
} from '../src/data/q1ActionGuideData.js';

describe('Phase 3.3: Q1 Action Guide official rubric & interactive tutorial data integrity', () => {
  it('matches official testbench secondary weight total (65) and 11 rubric cases exactly', () => {
    expect(Q1_OFFICIAL_RUBRIC_ITEMS).toHaveLength(11);

    const rubricSecondaryTotal = Q1_OFFICIAL_RUBRIC_ITEMS.reduce(
      (sum, item) => sum + item.secondaryWeight,
      0,
    );
    expect(rubricSecondaryTotal).toBe(65);

    const testbenchSecondaryTotal = q1TestbenchSuite.cases.reduce(
      (sum, c) =>
        sum +
        c.steps.reduce(
          (s, st) => s + (st.secondaryExpect ? (st.secondaryWeight ?? 1) : 0),
          0,
        ),
      0,
    );
    expect(rubricSecondaryTotal).toBe(testbenchSecondaryTotal);

    const rubricPrimaryTotal = Q1_OFFICIAL_RUBRIC_ITEMS.reduce(
      (sum, item) => sum + item.primaryChecksCount,
      0,
    );
    // 150 step-level motor assertions + 7 §4 compliance assertions = 157 total primary checks
    expect(rubricPrimaryTotal).toBe(150);
    expect(Q1_OTHER_DEFECT_RULES.length).toBeGreaterThanOrEqual(4);
  });

  it('covers all 11 official rubric items across the 5 interactive tutorial units with valid quizzes', () => {
    expect(Q1_TUTORIAL_UNITS).toHaveLength(5);

    const coveredRubrics = new Set<string>();
    let totalSteps = 0;

    for (const unit of Q1_TUTORIAL_UNITS) {
      expect(unit.steps.length).toBeGreaterThan(0);
      for (const rid of unit.rubricIds) {
        expect(Q1_RUBRIC_BY_ID[rid]).toBeDefined();
        coveredRubrics.add(rid);
      }
      for (const step of unit.steps) {
        totalSteps += 1;
        expect(Q1_RUBRIC_BY_ID[step.rubricCaseId]).toBeDefined();
        expect(step.autoDemoActions.length).toBeGreaterThan(0);
        expect(step.factoryQuiz.options.length).toBeGreaterThanOrEqual(2);
        expect(step.factoryQuiz.correctIndex).toBeGreaterThanOrEqual(0);
        expect(step.factoryQuiz.correctIndex).toBeLessThan(step.factoryQuiz.options.length);
        expect(step.factoryQuiz.explanation.length).toBeGreaterThan(10);
      }
    }

    expect(coveredRubrics.size).toBe(11);
    expect(totalSteps).toBeGreaterThanOrEqual(12);
  });
});
