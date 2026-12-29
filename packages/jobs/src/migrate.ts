import { Logger, runMigrations } from "graphile-worker";
import {
  forwardConnectionErrors,
  JOB_QUEUE_SCHEMA,
  type JobQueuePool,
} from "./runner.ts";

/**
 * Installs or upgrades the queue's own schema (`graphile_worker`) on `pgPool`. `migrateDatabase`
 * in `@meeplewall/db` calls it under its migration lock, after the app's migrations, so the web
 * app can enqueue before any worker has started.
 */
export async function migrateJobQueue({
  pgPool,
}: {
  pgPool: JobQueuePool;
}): Promise<void> {
  forwardConnectionErrors(pgPool);
  await runMigrations({
    pgPool,
    schema: JOB_QUEUE_SCHEMA,
    // A failed migration rejects; its progress lines would reach the console, outside the JSON logs.
    logger: new Logger(() => () => undefined),
  });
}
