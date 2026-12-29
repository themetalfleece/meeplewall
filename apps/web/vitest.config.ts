import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "#curated-collections": fileURLToPath(
        new URL("./curated-collections.json", import.meta.url)
      ),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // A build copies the sources under .next/standalone, which vitest would otherwise run twice.
    exclude: [...configDefaults.exclude, ".next/**"],
    // Each database suite creates and migrates its own throwaway database.
    hookTimeout: 30_000,
    // They share one real Postgres with every other suite, so a busy machine slows each query.
    testTimeout: 30_000,
  },
});
