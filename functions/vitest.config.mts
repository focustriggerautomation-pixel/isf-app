import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/**/*.unit.test.ts'],
        },
      },
      {
        test: {
          // Backend handlers and RLS policies against an in-process Postgres
          // (PGlite) with the real migrations — no Docker or emulator needed.
          name: 'database',
          include: ['test/**/*.test.ts'],
          exclude: ['test/**/*.unit.test.ts'],
          setupFiles: ['test/support/setup.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
