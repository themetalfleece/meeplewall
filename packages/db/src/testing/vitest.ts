import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import type { Database } from "../database.ts";
import {
  COMPOSE_DATABASE_URL,
  canReachPostgres,
  TestDatabase,
} from "./test-database.ts";

/**
 * The compose Postgres the database suites run against, or undefined when it
 * is not reachable, so the suites skip. CI must never skip them, so there an
 * unreachable server throws instead.
 */
export async function resolveTestServerUrl(): Promise<string | undefined> {
  if (await canReachPostgres(COMPOSE_DATABASE_URL)) {
    return COMPOSE_DATABASE_URL;
  }
  // CI is the runner's signal, not app config.
  const ci = process.env.CI;
  if (ci !== undefined && ci !== "" && ci !== "false") {
    throw new Error(
      "CI must run the database suites, but the compose Postgres on localhost:5433 is unreachable"
    );
  }

  return undefined;
}

/**
 * Gives the enclosing suite its own migrated database, emptied before each test.
 * Call it inside a `describe.skipIf(serverUrl === undefined)` block.
 */
export function useTestDatabase(serverUrl: string | undefined): () => Database {
  let testDatabase: TestDatabase | undefined;

  beforeAll(async () => {
    if (serverUrl === undefined) {
      throw new Error(
        "useTestDatabase ran without a server; wrap the suite in describe.skipIf"
      );
    }
    testDatabase = await TestDatabase.create({ serverUrl });
  });
  beforeEach(async () => {
    await testDatabase?.reset();
  });
  afterAll(async () => {
    await testDatabase?.destroy();
  });

  return () => {
    if (testDatabase === undefined) {
      throw new Error("The test database is only available inside a test");
    }
    return testDatabase.database;
  };
}

/**
 * Waits until `count` queries on this database are waiting for a lock, so a test of two
 * transactions goes on only once the second has reached the first's. Not the `object` lock, which
 * every commit that notifies takes for a moment across the whole server.
 */
export async function waitForBlockedQueries({
  database,
  count,
}: {
  database: Database;
  count: number;
}): Promise<void> {
  await expect
    .poll(
      async () => {
        const result = await database.execute(sql`
          select count(*)::int as blocked from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'
            and wait_event <> 'object'
        `);
        return result.rows[0]?.blocked;
      },
      { timeout: 5_000 }
    )
    .toBe(count);
}
