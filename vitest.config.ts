import { defineConfig } from 'vitest/config';

/** Vitest is used only for the Firestore emulator suites
 *  (tests/rules.test.ts, tests/smoke.test.ts — run via `npm run
 *  test:rules` / `npm run test:smoke` against the emulator).
 *  fileParallelism is off: every suite shares the one emulator project
 *  and the rules suite clears Firestore between its cases, which would
 *  wipe another suite's data mid-flight if files ran in parallel. */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
