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
      '@laddernet/questions/q1': resolve(__dirname, 'data/questions/src/q1.ts'),
      '@laddernet/questions/q2': resolve(__dirname, 'data/questions/src/q2.ts'),
      '@laddernet/questions/q3': resolve(__dirname, 'data/questions/src/q3.ts'),
      '@laddernet/questions/q4': resolve(__dirname, 'data/questions/src/q4.ts'),
      '@laddernet/questions/q5': resolve(__dirname, 'data/questions/src/q5.ts'),
      '@laddernet/questions/q6': resolve(__dirname, 'data/questions/src/q6.ts'),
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
    testTimeout: 20000,
    hookTimeout: 20000,
    teardownTimeout: 15000,
    pool: 'threads',
    poolOptions: {
      threads: {
        minThreads: 1,
        maxThreads: 4,
      },
    },
  },
});
