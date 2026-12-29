import { createBggCollectionClient } from "@meeplewall/boardgamegeek/collection";
import { createPoliteHttpClient } from "@meeplewall/boardgamegeek/http";
import { createBggThingClient } from "@meeplewall/boardgamegeek/thing";
import { createBggUserClient } from "@meeplewall/boardgamegeek/user";
import { CollectionSyncService } from "@meeplewall/collection-sync/collection-sync-service";
import { COLLECTION_JOB, THING_JOB } from "@meeplewall/collection-sync/jobs";
import {
  CLEANUP_JOB,
  PRUNE_JOB,
  pruneSpentSyncJobs,
  RETENTION_JOB,
  runCleanup,
  runRetention,
  SYNC_WORKER_JOB_NAMES,
} from "@meeplewall/collection-sync/maintenance";
import {
  enqueueBoxSizeRecomputeIfDue,
  RECOMPUTE_BOX_SIZES_JOB,
  runBoxSizeRecompute,
} from "@meeplewall/collection-sync/recompute-box-sizes";
import {
  enqueueOutdatedGamesRefresh,
  REFRESH_OUTDATED_GAMES_JOB,
} from "@meeplewall/collection-sync/refresh-outdated-games";
import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { acquireSessionLock } from "@meeplewall/db/locks";
import { migrateDatabase } from "@meeplewall/db/migrate";
import { defineTask, JobWorker } from "@meeplewall/jobs/runner";
import { describeError } from "@meeplewall/worker-runtime/logger";
import { createRevalidate } from "@meeplewall/worker-runtime/revalidate";
import {
  logIdleConnectionErrors,
  runWorkerProcess,
} from "@meeplewall/worker-runtime/worker-process";
import { loadWorkerConfig } from "./env.ts";
import { releaseGoneWorkersJobs } from "./gone-workers.ts";
import { LockHoldingWorker, STOP_GRACE_MILLISECONDS } from "./worker.ts";

/**
 * One XMLAPI2 request every 2 seconds, never two at once. BGG limits the token, not the
 * endpoint, so the collection, `thing` and `user` requests share this one throttle, and the job runner
 * takes one BGG job at a time.
 */
const XMLAPI_REQUESTS_PER_SECOND = 0.5;
const BGG_JOB_CONCURRENCY = 1;
/**
 * The session advisory lock only one sync worker holds. A second one, from an overlapping
 * deploy or a scaled service, waits here before taking any job.
 */
const SYNC_WORKER_LOCK_KEY = 4_118_652_202;
/**
 * How long after taking the lock a job locked just before is left alone, and the box size recompute
 * waits: the worker that lost the
 * lock may still be finishing it, for up to its stop grace period. The 30 seconds are a margin.
 */
const RELEASE_GRACE_MILLISECONDS = STOP_GRACE_MILLISECONDS + 30_000;
/**
 * When the maintenance runs, in UTC: retention and the prune daily at night, the cleanup hourly.
 * Off the hour, away from other schedules on the server.
 */
const RETENTION_SCHEDULE = "17 3 * * *";
const PRUNE_SCHEDULE = "37 3 * * *";
const CLEANUP_SCHEDULE = "7 * * * *";

// Exits rather than waits for the event loop to empty, so nothing left open, such as a socket to an
// unanswering Sentry, keeps a crashed worker alive past its exit code.
const exitCode = await runWorkerProcess({
  name: "Sync worker",
  stoppingMessage: "Stopping after the current job",
  loadConfig: loadWorkerConfig,
  start: async ({ config, logger, reportError, onStandby }) => {
    const database = createDatabase({ connectionString: config.databaseUrl });
    logIdleConnectionErrors({ pool: database.$client, logger, reportError });
    await migrateDatabase(database);

    const ping = () => database.$client.query("select 1");
    // Healthy while it waits, so a deploy that starts it before stopping the old worker goes on to
    // stop that one, which frees the lock.
    onStandby(ping);
    logger.info("Waiting for the sync worker lock", {
      lockKey: SYNC_WORKER_LOCK_KEY,
    });
    const lock = await acquireSessionLock(database, {
      key: SYNC_WORKER_LOCK_KEY,
    });
    // Holding the lock, this is the only process that runs BGG jobs, so any still locked were left
    // by a worker that is gone: released, they run again instead of after 4 hours.
    const goneWorkersRelease = await releaseGoneWorkersJobs({
      database,
      logger,
      tasks: SYNC_WORKER_JOB_NAMES,
      lockedAt: lock.acquiredAt,
      graceMilliseconds: RELEASE_GRACE_MILLISECONDS,
    });

    // Holding the lock, so one worker decides: a change to the estimate table since the last
    // recompute queues it again, and so does a game it changed that still waits for its pages to
    // be re-rendered. Due once a worker that just lost the lock can no longer be finishing a job, so
    // no size or mark it writes comes after the recompute read past it.
    const recomputeAt = new Date(
      lock.acquiredAt.getTime() + RELEASE_GRACE_MILLISECONDS
    );
    if (await enqueueBoxSizeRecomputeIfDue(database, { runAt: recomputeAt })) {
      logger.info("Box size recompute queued");
    }
    // A release that stores a new field raises the data version, so its first start queues this.
    if (await enqueueOutdatedGamesRefresh(database)) {
      logger.info("Refresh of outdated games queued");
    }

    // Aborted on stop, so the box size recompute, which can run for minutes, and a `thing` job's
    // re-renders end within the grace.
    const stopping = new AbortController();
    const revalidate = createRevalidate({
      webInternalUrl: config.webInternalUrl,
      secret: config.revalidateSecret,
    });
    const http = createPoliteHttpClient({
      userAgent: config.bggUserAgent,
      requestsPerSecond: XMLAPI_REQUESTS_PER_SECOND,
    });
    const service = new CollectionSyncService({
      database,
      bgg: createBggThingClient({ http, token: config.bggApiToken }),
      provider: createBggCollectionClient({ http, token: config.bggApiToken }),
      users: createBggUserClient({ http, token: config.bggApiToken }),
      logger,
      revalidate,
      abortSignal: stopping.signal,
    });
    const worker = new JobWorker({
      connectionString: config.databaseUrl,
      concurrency: BGG_JOB_CONCURRENCY,
      tasks: [
        defineTask(COLLECTION_JOB, (payload, context) =>
          service.runCollectionJob(payload, context)
        ),
        defineTask(THING_JOB, (payload, context) =>
          service.runThingJob(payload, context)
        ),
        defineTask(RETENTION_JOB, async () => {
          logger.info("Retention ran", { ...(await runRetention(database)) });
        }),
        defineTask(CLEANUP_JOB, async () => {
          logger.info("Cleanup ran", { ...(await runCleanup(database)) });
        }),
        defineTask(RECOMPUTE_BOX_SIZES_JOB, async () => {
          await runBoxSizeRecompute(database, {
            revalidate,
            logger,
            abortSignal: stopping.signal,
          });
        }),
        defineTask(PRUNE_JOB, async () => {
          logger.info("Spent jobs pruned", {
            jobs: await pruneSpentSyncJobs(database),
          });
          // Asks again for the games an earlier pass could not refetch.
          await enqueueOutdatedGamesRefresh(database);
        }),
        defineTask(REFRESH_OUTDATED_GAMES_JOB, (payload, context) =>
          service.runOutdatedGamesRefresh(payload, context)
        ),
      ],
      schedules: [
        { job: RETENTION_JOB, match: RETENTION_SCHEDULE },
        { job: CLEANUP_JOB, match: CLEANUP_SCHEDULE },
        { job: PRUNE_JOB, match: PRUNE_SCHEDULE },
      ],
      logger,
      reportError,
    });

    return {
      worker: new LockHoldingWorker({ worker, lock, stopping }),
      ping,
      close: async () => {
        goneWorkersRelease.cancel();
        await goneWorkersRelease.done;
        // A lost lock's connection is already gone, so releasing it fails; the pool still closes.
        await lock.release().catch((error: unknown) => {
          logger.warn("Releasing the sync worker lock failed", {
            error: describeError(error),
          });
        });
        await closeDatabase(database);
      },
    };
  },
});
process.exit(exitCode);
