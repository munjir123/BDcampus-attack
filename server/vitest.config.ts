import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@campus/shared': resolve(import.meta.dirname, '../shared/src/index.ts') } },
  test: { include: ['test/**/*.test.ts'], testTimeout: 20000, hookTimeout: 30000, env: { PGLITE_DIR: 'memory', NODE_ENV: 'test', SEED_SAMPLE_ACCOUNTS: '1', DATABASE_URL: process.env.TEST_DATABASE_URL ?? '' } },
});
