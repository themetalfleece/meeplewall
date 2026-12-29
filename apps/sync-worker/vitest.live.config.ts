import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const APP_ROOT = fileURLToPath(new URL(".", import.meta.url));

/** The opt-in live run, `pnpm test:live`: only the suites that call BGG. */
export default defineConfig(({ mode }) => ({
  test: {
    include: ["src/**/*.e2e.test.ts"],
    // One file at a time, so the two live XMLAPI2 suites never send requests together.
    fileParallelism: false,
    // BGG_API_TOKEN comes from this app's .env.local, or from the shell.
    // Only the BGG_ variables: nothing else in these suites reads the environment.
    env: loadEnv(mode, APP_ROOT, "BGG_"),
  },
}));
