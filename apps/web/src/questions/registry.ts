import type { QuestionUiDefinition } from './types.js';

const uiRegistry = new Map<string, QuestionUiDefinition>();
const pendingLoads = new Map<string, Promise<QuestionUiDefinition>>();

const QUESTION_UI_LOADERS: Record<
  string,
  () => Promise<QuestionUiDefinition>
> = {
  q1: async () => (await import('./q1Definition.js')).Q1_UI_DEFINITION,
  q2: async () => (await import('./q2Definition.js')).Q2_UI_DEFINITION,
  q3: async () => (await import('./q3Definition.js')).Q3_UI_DEFINITION,
  q4: async () => (await import('./q4Definition.js')).Q4_UI_DEFINITION,
  q5: async () => (await import('./q5Definition.js')).Q5_UI_DEFINITION,
  q6: async () => (await import('./q6Definition.js')).Q6_UI_DEFINITION,
};

export function registerQuestionUi(def: QuestionUiDefinition): void {
  uiRegistry.set(def.questionId, def);
}

export function isQuestionUiLoaded(questionId: string): boolean {
  return uiRegistry.has(questionId);
}

/**
 * 按題號非同步動態載入該題 UI 定義、黃金示範與評分表（Phase 5.1 按題 Code Splitting）：
 * 進入題庫大廳時零預載任何題目 JSON 與重型編輯器，點選題目時才按需載入並快取。
 */
export async function loadQuestionUi(
  questionId = 'q1',
): Promise<QuestionUiDefinition> {
  const cached = uiRegistry.get(questionId);
  if (cached !== undefined) return cached;
  const inflight = pendingLoads.get(questionId);
  if (inflight !== undefined) return inflight;
  const loader = QUESTION_UI_LOADERS[questionId];
  if (loader === undefined) {
    throw new Error(`尚未註冊題目 UI 定義：${questionId}`);
  }
  const promise = loader()
    .then((def) => {
      uiRegistry.set(def.questionId, def);
      pendingLoads.delete(questionId);
      return def;
    })
    .catch((err: unknown) => {
      pendingLoads.delete(questionId);
      throw err;
    });
  pendingLoads.set(questionId, promise);
  return promise;
}

export function getQuestionUi(questionId = 'q1'): QuestionUiDefinition {
  const cached = uiRegistry.get(questionId) ?? uiRegistry.get('q1');
  if (cached === undefined) {
    throw new Error(
      `題目 UI 定義「${questionId}」尚未載入，請先呼叫 await loadQuestionUi('${questionId}')`,
    );
  }
  return cached;
}

export function listQuestionUiDefs(): QuestionUiDefinition[] {
  return Array.from(uiRegistry.values());
}
