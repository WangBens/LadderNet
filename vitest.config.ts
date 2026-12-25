import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@laddernet/core-wiring': resolve(__dirname, 'packages/core-wiring/src/index.ts'),
      '@laddernet/core-plc': resolve(__dirname, 'packages/core-plc/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'packages/*/tests/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    globals: false,
  },
});
