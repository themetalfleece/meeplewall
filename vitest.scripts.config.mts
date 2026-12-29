import { defineConfig } from "vitest/config";

// The agent tree's scripts and the lint checks, which run in place.
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: [".agents/scripts/**/*.test.mts", "lint/**/*.test.mts"],
  },
});
