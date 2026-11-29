import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Vitest runs the Firestore emulator suites (tests/rules.test.ts,
 *  tests/smoke.test.ts — via `npm run test:rules` / `npm run test:smoke`
 *  against the emulator) and the pure AI-gateway limiter suite
 *  (tests/ai-limits.test.ts — `npm run test:ai`, no emulator needed).
 *  fileParallelism is off: the emulator suites share the one emulator
 *  project and the rules suite clears Firestore between its cases,
 *  which would wipe another suite's data mid-flight if files ran in
 *  parallel. */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
