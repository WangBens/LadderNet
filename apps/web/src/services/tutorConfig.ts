export interface TutorEnvLike {
  readonly VITE_TUTOR_API_URL?: string;
  readonly VITE_TUTOR_MODEL?: string;
}

export interface TutorRuntimeConfig {
  /** 是否啟用自架／本機專屬 AI 助教多輪側邊抽屜（GitHub Pages 預設為 false） */
  enabled: boolean;
  /** OpenAI 相容串流聊天端點 URL（未啟用時必為空字串，絕不預設私有位址） */
  apiUrl: string;
  /** 模型名稱（未啟用時必為空字串） */
  model: string;
}

const DEFAULT_SELF_HOSTED_MODEL = 'mlx-community/Qwen3.5-9B-4bit';

/**
 * 嚴格隔離公開版（GitHub Pages）與自架版（Ubuntu BFF / Mac mini 本機測試）：
 * 僅當建置環境變數 VITE_TUTOR_API_URL 有非空值時才開啟專屬 AI 助教連線。
 */
export function resolveTutorConfig(
  env: TutorEnvLike = import.meta.env,
): TutorRuntimeConfig {
  const apiUrl = typeof env.VITE_TUTOR_API_URL === 'string'
    ? env.VITE_TUTOR_API_URL.trim()
    : '';
  if (!apiUrl) {
    return {
      enabled: false,
      apiUrl: '',
      model: '',
    };
  }
  const model =
    typeof env.VITE_TUTOR_MODEL === 'string' && env.VITE_TUTOR_MODEL.trim() !== ''
      ? env.VITE_TUTOR_MODEL.trim()
      : DEFAULT_SELF_HOSTED_MODEL;
  return {
    enabled: true,
    apiUrl,
    model,
  };
}
