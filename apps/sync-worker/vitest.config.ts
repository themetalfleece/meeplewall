import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The live BGG suites run only through `pnpm test:live` (vitest.live.config.ts), so no
    // ordinary test run sends a request to BGG, whatever .env.local holds.
    exclude: [...configDefaults.exclude, "**/*.e2e.test.ts"],
    // Each database suite creates and migrates its own throwaway database.
    hookTimeout: 30_000,
    // They share one real Postgres with every other suite, so a busy machine slows each query.
    testTimeout: 30_000,
  },
});
