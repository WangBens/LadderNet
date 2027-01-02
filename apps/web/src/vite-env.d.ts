/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TUTOR_API_URL?: string;
  readonly VITE_TUTOR_MODEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
