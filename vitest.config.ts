import { defineConfig } from 'vitest/config';

/** Vitest is used only for the Firestore rules suite in this phase
 *  (tests/rules.test.ts, run against the emulator via `npm run test:rules`
 *  wrapped in `firebase emulators:exec`). */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
