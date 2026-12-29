import { defineConfig } from "drizzle-kit";

// Only `generate` uses this file, and it needs no database connection.
export default defineConfig({
  dialect: "postgresql",
  // Every source file in the folder (one per table, plus the enums and the column helpers), never
  // a test beside them: drizzle-kit loads each file it matches, and a test's Vitest import fails.
  schema: "./src/schema/!(*.test).ts",
  out: "./src/migrations",
});
