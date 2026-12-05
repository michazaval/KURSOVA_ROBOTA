import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['e2e/**/*.e2e.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 60_000,
    // Run Electron+Java E2E suites sequentially so each test owns clean processes and resources.
    fileParallelism: false,
  },
});
