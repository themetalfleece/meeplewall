import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrateJobQueue } from "@meeplewall/jobs/migrate";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Database } from "./database.ts";

// The package's src/migrations, from both src/ and dist/. Built with node:path because Turbopack
// reads `new URL(..., import.meta.url)` as an asset import and fails.
const MIGRATIONS_FOLDER = path.join(
  path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  "src",
  "migrations"
);

// An arbitrary key every process agrees on, held while it migrates.
const MIGRATION_LOCK_KEY = 4_118_652_201;

/** How long a migration's statement waits for a lock on a table another connection is using. */
const LOCK_TIMEOUT_MS = 10_000;

/**
 * Applies every migration that has not run yet, in order, then installs or upgrades the job
 * queue's schema (`graphile_worker`). Each worker calls it at startup, so it holds a Postgres
 * advisory lock: a second caller waits, then finds nothing left to apply. Its own subpath, so
 * apps/web, which never migrates, never loads graphile-worker.
 *
 * One of the app's own migrations gives up after `lockTimeoutMs` waiting for a table (the job
 * queue's run on the pool, with no such limit): every read of the site that
 * comes after it would queue behind that wait. It then rejects with nothing applied, and the
 * worker's next start tries again.
 */
export async function migrateDatabase(
  database: Database,
  { lockTimeoutMs = LOCK_TIMEOUT_MS }: { lockTimeoutMs?: number } = {}
): Promise<void> {
  const client = await database.$client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    // Set only now, as waiting for another process to finish migrating is no failure.
    await client.query("select set_config('lock_timeout', $1, false)", [
      `${lockTimeoutMs}ms`,
    ]);
    await migrate(drizzle({ client }), {
      migrationsFolder: MIGRATIONS_FOLDER,
    });
    await migrateJobQueue({ pgPool: database.$client });
  } finally {
    // Closing the connection drops the lock with it, even when the migration failed midway.
    client.release(true);
  }
}
