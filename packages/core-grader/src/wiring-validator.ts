import { extractIoMapping, type Netlist } from '@laddernet/core-wiring';
import { validateQ1WiringStage } from './validators/q1-wiring.js';
import { validateQ2WiringStage } from './validators/q2-wiring.js';
import { validateQ3WiringStage } from './validators/q3-wiring.js';
import { validateQ4WiringStage } from './validators/q4-wiring.js';
import { validateQ5WiringStage } from './validators/q5-wiring.js';
import { validateQ6WiringStage } from './validators/q6-wiring.js';
import {
  getQuestionWiringPowerSpec,
  getSpecForQuestion,
  type QuestionWiringPowerSpec,
  type QuestionWiringSpec,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
} from './validators/shared.js';

export {
  getQuestionWiringPowerSpec,
  type QuestionWiringPowerSpec,
  type QuestionWiringSpec,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
};

/**
 * 第 1 關外部接線確定性審核引擎外觀入口（按題號派發至 validators/q1..q5，維持 100% 原公開 API）。
 */
export function validateWiringStage(
  netlist: Netlist,
  questionId = 'q1',
  powerSpecOverride?: Partial<QuestionWiringPowerSpec>,
): WiringStageValidationResult {
  const baseSpec = getSpecForQuestion(questionId);
  const powerSpec: QuestionWiringPowerSpec = {
    ...baseSpec.powerSpec,
    ...powerSpecOverride,
    loadPowerDomains: {
      ...baseSpec.powerSpec.loadPowerDomains,
      ...(powerSpecOverride?.loadPowerDomains ?? {}),
    },
  };
  const ioMapping = extractIoMapping(netlist);

  if (questionId === 'q6') {
    return validateQ6WiringStage(netlist, ioMapping, powerSpec);
  }
  if (questionId === 'q5') {
    return validateQ5WiringStage(netlist, ioMapping, baseSpec, powerSpec, questionId);
  }
  if (questionId === 'q4') {
    return validateQ4WiringStage(netlist, ioMapping, powerSpec);
  }
  if (powerSpec.requiresServoDrive === true || questionId === 'q3') {
    return validateQ3WiringStage(netlist, ioMapping, powerSpec);
  }
  if (questionId === 'q2') {
    return validateQ2WiringStage(netlist, ioMapping, baseSpec, powerSpec, questionId);
  }
  return validateQ1WiringStage(netlist, ioMapping, baseSpec, powerSpec, questionId);
}
