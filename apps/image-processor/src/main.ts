import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { migrateDatabase } from "@meeplewall/db/migrate";
import { COVER_SWEEP_JOB } from "@meeplewall/jobs/image-job";
import { defineTask, JobWorker } from "@meeplewall/jobs/runner";
import { createStorage } from "@meeplewall/storage/storage";
import { createRevalidate } from "@meeplewall/worker-runtime/revalidate";
import {
  logIdleConnectionErrors,
  runWorkerProcess,
} from "@meeplewall/worker-runtime/worker-process";
import { runDailySweep } from "./cover-sweep.ts";
import { loadWorkerConfig } from "./env.ts";
import { ImageProcessor } from "./worker.ts";

// One cover at a time: decoding and encoding a cover takes the most memory the process uses.
const IMAGE_JOB_CONCURRENCY = 1;
const SOURCE_TIMEOUT_MILLISECONDS = 30_000;
// BGG originals are a few megabytes at most; anything far larger is not a cover.
const MAX_SOURCE_BYTES = 32 * 1024 * 1024;
// Daily at 04:47 UTC: every cover whose retries are spent gets one attempt more, and every one
// stored without its medium size is queued again.
const COVER_SWEEP_SCHEDULE = "47 4 * * *";

// Exits rather than waits for the event loop to empty, so nothing left open, such as a socket to an
// unanswering Sentry, keeps a crashed worker alive past its exit code.
const exitCode = await runWorkerProcess({
  name: "Image processor",
  stoppingMessage: "Stopping after the current job",
  loadConfig: loadWorkerConfig,
  start: async ({ config, logger, reportError }) => {
    const database = createDatabase({ connectionString: config.databaseUrl });
    logIdleConnectionErrors({ pool: database.$client, logger, reportError });
    await migrateDatabase(database);

    const processor = new ImageProcessor({
      database,
      storage: createStorage(config.storage),
      revalidate: createRevalidate({
        webInternalUrl: config.webInternalUrl,
        secret: config.revalidateSecret,
      }),
      logger,
      sourceTimeoutMilliseconds: SOURCE_TIMEOUT_MILLISECONDS,
      maxSourceBytes: MAX_SOURCE_BYTES,
    });

    return {
      worker: new JobWorker({
        connectionString: config.databaseUrl,
        concurrency: IMAGE_JOB_CONCURRENCY,
        tasks: [
          processor.task(),
          defineTask(COVER_SWEEP_JOB, async () => {
            logger.info("Cover sweep ran", {
              ...(await runDailySweep(database)),
            });
          }),
        ],
        schedules: [{ job: COVER_SWEEP_JOB, match: COVER_SWEEP_SCHEDULE }],
        logger,
        reportError,
      }),
      ping: () => database.$client.query("select 1"),
      close: () => closeDatabase(database),
    };
  },
});
process.exit(exitCode);
