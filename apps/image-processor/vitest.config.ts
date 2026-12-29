import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Each worker suite creates and migrates its own throwaway database.
    hookTimeout: 30_000,
    // Its jobs wait on Postgres and minio, which are slow while every suite runs.
    testTimeout: 30_000,
  },
});
