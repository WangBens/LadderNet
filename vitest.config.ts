import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@laddernet/core-wiring': resolve(__dirname, 'packages/core-wiring/src/index.ts'),
      '@laddernet/core-plc': resolve(__dirname, 'packages/core-plc/src/index.ts'),
      '@laddernet/core-plant': resolve(__dirname, 'packages/core-plant/src/index.ts'),
      '@laddernet/core-grader': resolve(__dirname, 'packages/core-grader/src/index.ts'),
      '@laddernet/core-slicer': resolve(__dirname, 'packages/core-slicer/src/index.ts'),
      '@laddernet/questions': resolve(__dirname, 'data/questions/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'packages/*/tests/**/*.test.ts',
      'apps/*/tests/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    globals: false,
  },
});
