import { randomUUID } from "node:crypto";
import { COMPOSE_DATABASE_URL } from "@meeplewall/db/testing";
import { defineConfig } from "@playwright/test";
import type { E2eOptions } from "./e2e/browser";
import {
  MARKED_GAME_ID,
  REMOVED_USERNAME,
  REPORTING_DATABASE_PORT,
  REPORTING_ORIGIN,
  REPORTING_PORT,
  SEEDED_ORIGIN,
  SEEDED_PORT,
  SENTRY_INGEST_PORT,
  STUB_SENTRY_DSN,
  serverEnvironment,
  UNREACHABLE_DATABASE_PORT,
  UNREACHABLE_ORIGIN,
  UNREACHABLE_PORT,
  UNSYNCED_USERNAME,
} from "./e2e/fixtures";

// Where the runner hands the seeded database's address to its workers, which load this file anew.
const SEEDED_DATABASE_VARIABLE = "MEEPLEWALL_E2E_SEEDED_DATABASE_URL";

/**
 * A database of this run's own on the compose Postgres, which the server script creates and drops.
 * The runner names it and passes it on in the environment its workers start with, so the tests
 * reach the database the server uses; a worker never names one of its own.
 */
function seededDatabaseUrlOfRun(): URL {
  const fromRunner = process.env[SEEDED_DATABASE_VARIABLE];
  if (process.env.TEST_WORKER_INDEX !== undefined && fromRunner !== undefined) {
    return new URL(fromRunner);
  }
  const url = new URL(COMPOSE_DATABASE_URL);
  url.pathname = `/meeplewall_test_e2e_${randomUUID().replaceAll("-", "")}`;
  process.env[SEEDED_DATABASE_VARIABLE] = url.toString();

  return url;
}

const seededDatabaseUrl = seededDatabaseUrlOfRun();

const unreachableDatabaseUrl = new URL(COMPOSE_DATABASE_URL);
unreachableDatabaseUrl.port = String(UNREACHABLE_DATABASE_PORT);

const reportingDatabaseUrl = new URL(COMPOSE_DATABASE_URL);
reportingDatabaseUrl.port = String(REPORTING_DATABASE_PORT);

// Long enough for the server script to stop the server and drop its database.
const SHUTDOWN_MILLISECONDS = 15_000;

/** The suites that open every page in every state: accessibility, viewports and what crawlers get. */
export const COVERAGE_SPECS = "coverage-*.e2e.ts";

/** The project that stores what the coverage suites open, once, before them. */
export const COVERAGE_DATA_PROJECT = {
  name: "coverage-data",
  testMatch: "coverage-data.setup.ts",
};

/**
 * Browser and HTTP checks against the standalone build. Run `pnpm build` first, with the compose
 * Postgres up: the seeded server's database lives there.
 */
export default defineConfig<E2eOptions>({
  testDir: "e2e",
  forbidOnly: true,
  reporter: "list",
  use: {
    baseURL: SEEDED_ORIGIN,
    seededDatabaseUrl: seededDatabaseUrl.toString(),
    // No channel: Playwright's bundled Chromium, never Edge. See the testing skill.
  },
  projects: [
    { name: "flows", testMatch: "*.e2e.ts", testIgnore: COVERAGE_SPECS },
    COVERAGE_DATA_PROJECT,
    {
      name: "coverage",
      testMatch: COVERAGE_SPECS,
      dependencies: [COVERAGE_DATA_PROJECT.name],
      // Each test only reads the pages, so a file's tests run side by side.
      fullyParallel: true,
    },
  ],
  // Every home page is prerendered, so each answers once its server is up.
  webServer: [
    {
      command: `node e2e/serve-standalone.ts seeded ${seededDatabaseUrl} ${REMOVED_USERNAME} ${MARKED_GAME_ID} ${UNSYNCED_USERNAME}`,
      url: SEEDED_ORIGIN,
      env: serverEnvironment({
        port: SEEDED_PORT,
        databaseUrl: seededDatabaseUrl.toString(),
      }),
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SHUTDOWN_MILLISECONDS },
    },
    {
      command: `node e2e/serve-standalone.ts unreachable ${UNREACHABLE_DATABASE_PORT}`,
      url: UNREACHABLE_ORIGIN,
      env: serverEnvironment({
        port: UNREACHABLE_PORT,
        databaseUrl: unreachableDatabaseUrl.toString(),
      }),
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SHUTDOWN_MILLISECONDS },
    },
    {
      command: `node e2e/serve-standalone.ts reporting ${REPORTING_DATABASE_PORT} ${SENTRY_INGEST_PORT}`,
      url: REPORTING_ORIGIN,
      env: serverEnvironment({
        port: REPORTING_PORT,
        databaseUrl: reportingDatabaseUrl.toString(),
        sentryDsn: STUB_SENTRY_DSN,
      }),
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: SHUTDOWN_MILLISECONDS },
    },
  ],
});
