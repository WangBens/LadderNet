import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/LadderNet/',
  plugins: [react()],
  resolve: {
    alias: {
      '@laddernet/core-wiring': resolve(__dirname, '../../packages/core-wiring/src/index.ts'),
      '@laddernet/core-plc': resolve(__dirname, '../../packages/core-plc/src/index.ts'),
      '@laddernet/core-plant': resolve(__dirname, '../../packages/core-plant/src/index.ts'),
      '@laddernet/core-grader': resolve(__dirname, '../../packages/core-grader/src/index.ts'),
      '@laddernet/questions': resolve(__dirname, '../../data/questions/src/index.ts'),
    },
  },
});
