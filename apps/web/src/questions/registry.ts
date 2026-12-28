import { Q1_UI_DEFINITION } from './q1Definition.js';
import { Q2_UI_DEFINITION } from './q2Definition.js';
import type { QuestionUiDefinition } from './types.js';

const uiRegistry = new Map<string, QuestionUiDefinition>([
  [Q1_UI_DEFINITION.questionId, Q1_UI_DEFINITION],
  [Q2_UI_DEFINITION.questionId, Q2_UI_DEFINITION],
]);

export function registerQuestionUi(def: QuestionUiDefinition): void {
  uiRegistry.set(def.questionId, def);
}

export function getQuestionUi(questionId = 'q1'): QuestionUiDefinition {
  return uiRegistry.get(questionId) ?? Q1_UI_DEFINITION;
}

export function listQuestionUiDefs(): QuestionUiDefinition[] {
  return Array.from(uiRegistry.values());
}
