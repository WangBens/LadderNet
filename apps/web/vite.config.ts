import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/LadderNet/',
  plugins: [react()],
  server: {
    // 僅於本機 vite dev 生效（絕不進入 GitHub Pages 靜態建置產物）：
    // 將同源 /api/tutor/chat 轉發至本機 Mac mini mlx_lm.server，免除瀏覽器跨 Port CORS 預檢問題
    proxy: {
      '/api/tutor/chat': {
        target: process.env.TUTOR_DEV_PROXY_TARGET ?? 'http://127.0.0.1:8080',
        changeOrigin: true,
        rewrite: () => '/v1/chat/completions',
      },
      '/api/tutor/v1': {
        target: process.env.TUTOR_DEV_PROXY_TARGET ?? 'http://127.0.0.1:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/tutor/, ''),
      },
    },
  },
  resolve: {
    alias: [
      { find: '@laddernet/core-wiring', replacement: resolve(__dirname, '../../packages/core-wiring/src/index.ts') },
      { find: '@laddernet/core-plc', replacement: resolve(__dirname, '../../packages/core-plc/src/index.ts') },
      { find: '@laddernet/core-plant', replacement: resolve(__dirname, '../../packages/core-plant/src/index.ts') },
      { find: '@laddernet/core-grader', replacement: resolve(__dirname, '../../packages/core-grader/src/index.ts') },
      { find: '@laddernet/core-slicer', replacement: resolve(__dirname, '../../packages/core-slicer/src/index.ts') },
      { find: '@laddernet/questions/q1', replacement: resolve(__dirname, '../../data/questions/src/q1.ts') },
      { find: '@laddernet/questions/q2', replacement: resolve(__dirname, '../../data/questions/src/q2.ts') },
      { find: '@laddernet/questions/q3', replacement: resolve(__dirname, '../../data/questions/src/q3.ts') },
      { find: '@laddernet/questions/q4', replacement: resolve(__dirname, '../../data/questions/src/q4.ts') },
      { find: '@laddernet/questions/q5', replacement: resolve(__dirname, '../../data/questions/src/q5.ts') },
      { find: '@laddernet/questions/q6', replacement: resolve(__dirname, '../../data/questions/src/q6.ts') },
      { find: '@laddernet/questions', replacement: resolve(__dirname, '../../data/questions/src/index.ts') },
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(rawId) {
          const id = rawId.replace(/\\/g, '/');
          if (id.includes('node_modules')) {
            if (id.includes('@xyflow')) {
              return 'vendor-reactflow';
            }
            if (id.includes('@tabler/icons-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('/graphology') ||
              id.includes('/immer/') ||
              id.includes('/zustand/') ||
              id.includes('/zundo/')
            ) {
              return 'vendor-state';
            }
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/') ||
              id.includes('/use-sync-external-store/')
            ) {
              return 'vendor-react';
            }
            return undefined;
          }
          if (id.includes('/packages/core-wiring/src/')) {
            return 'core-wiring';
          }
          if (id.includes('/packages/core-plc/src/')) {
            return 'core-plc';
          }
          if (id.includes('/packages/core-plant/src/')) {
            return 'core-plant';
          }
          if (id.includes('/packages/core-grader/src/')) {
            return 'core-grader';
          }
          if (id.includes('/packages/core-slicer/src/')) {
            return 'core-slicer';
          }
          return undefined;
        },
      },
    },
  },
});
