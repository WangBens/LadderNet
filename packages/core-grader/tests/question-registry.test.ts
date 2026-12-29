import { describe, expect, it } from 'vitest';
import {
  getQuestionCore,
  listQuestionCoreIds,
  registerQuestionCore,
} from '../src/question-registry.js';
import { Q1PlantModel } from '@laddernet/core-plant';

describe('Phase 3.5: QuestionCoreRegistry plugin architecture', () => {
  it('registers q1 by default and instantiates isolated plant models', () => {
    expect(listQuestionCoreIds()).toContain('q1');
    const q1 = getQuestionCore('q1');
    expect(q1.questionId).toBe('q1');
    expect(q1.wiringSpec.requiredLoads).toContain('MC1');
    expect(q1.wiringSpec.plMcPairs).toHaveLength(3);

    const plantA = q1.createPlant();
    const plantB = q1.createPlant();
    expect(plantA).not.toBe(plantB);
    expect(plantA.isMainPowerOn()).toBe(true);
  });

  it('supports registering additional future questions without touching core runners', () => {
    registerQuestionCore({
      questionId: 'q2-mock',
      code: '01300-10802102',
      title: '第二題（註冊介面測試）',
      complianceClauseLabel: '§7 其他規定',
      functionalCaseCount: 9,
      wiringSpec: {
        ...getQuestionCore('q1').wiringSpec,
        powerSpec: {
          ...getQuestionCore('q1').wiringSpec.powerSpec,
          questionId: 'q2-mock',
        },
      },
      createPlant: () => new Q1PlantModel(),
    });

    expect(listQuestionCoreIds()).toContain('q2-mock');
    expect(getQuestionCore('q2-mock').code).toBe('01300-10802102');
  });
});
