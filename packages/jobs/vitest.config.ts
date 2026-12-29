import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Each test file creates and migrates its own throwaway database.
    hookTimeout: 30_000,
    // They share one real Postgres with every other suite, so a busy machine slows each query.
    testTimeout: 30_000,
  },
});
