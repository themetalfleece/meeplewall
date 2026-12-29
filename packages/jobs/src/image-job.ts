import { z } from "zod";
import {
  defineJob,
  enqueueJob,
  JOB_PRIORITY,
  pruneSpentJobs,
  retrySpentJobs,
  SPENT_JOB_RETENTION_SECONDS,
  type SqlExecutor,
} from "./queue.ts";

/**
 * Renders every size of a game's cover from one download of its BGG image and stores them. Queued
 * by the sync, run by the image processor. Three retries with graphile's growing waits, then
 * `COVER_SWEEP_JOB` gives it one attempt more each day until it succeeds. Changing `maxAttempts`
 * while jobs are queued shifts which failures are reported (a limit past it marks a sweep's
 * attempt): lowering it silences a queued job's first final failure, raising it reports swept jobs
 * again for a few days.
 */
export const IMAGE_JOB = defineJob({
  name: "image",
  payload: z.object({ bggGameId: z.number().int().positive() }),
  maxAttempts: 4,
});

/** `image:<gameId>`, so one cover is queued once. */
export function imageJobKey({ bggGameId }: { bggGameId: number }): string {
  return `image:${bggGameId}`;
}

/**
 * Queues a game's cover on the caller's executor. A waiting job for the same game is merged; one
 * that used every attempt loses its key to a new job, and the next sweep deletes it. `priority` is
 * `JOB_PRIORITY.image` unless the caller fills in an older cover's missing size.
 */
export async function enqueueImageJob(
  executor: SqlExecutor,
  {
    bggGameId,
    priority = JOB_PRIORITY.image,
  }: { bggGameId: number; priority?: number | undefined }
): Promise<void> {
  await enqueueJob(executor, {
    job: IMAGE_JOB,
    payload: { bggGameId },
    jobKey: imageJobKey({ bggGameId }),
    priority,
    jobKeyMode: "preserve_run_at",
  });
}

/**
 * The image processor's daily sweep (`runCoverSweep`): every image job that used its attempts gets
 * one more, and the sweep's own spent jobs over `SPENT_JOB_RETENTION_SECONDS` old go. Queued by
 * the image processor's own schedule.
 */
export const COVER_SWEEP_JOB = defineJob({
  name: "cover-sweep",
  payload: z.object({}),
  maxAttempts: 2,
});

/**
 * Gives every image job that used every attempt one attempt more, due now. A failure leaves it
 * spent again, for the next day's sweep; a success deletes it.
 *
 * @returns How many covers were retried.
 */
export function retryFailedImageJobs(executor: SqlExecutor): Promise<number> {
  return retrySpentJobs(executor, { task: IMAGE_JOB.name });
}

/** What one cover sweep did. */
export interface CoverSweepResult {
  retried: number;
  /** Spent `cover-sweep` jobs deleted. Image jobs are never pruned: they retry every day. */
  prunedSweeps: number;
}

/**
 * Runs the daily sweep: `retryFailedImageJobs`, then deletes the sweep's own jobs that used every
 * attempt over `SPENT_JOB_RETENTION_SECONDS` ago, as the sync worker prunes its own.
 */
export async function runCoverSweep(
  executor: SqlExecutor
): Promise<CoverSweepResult> {
  const retried = await retryFailedImageJobs(executor);
  const prunedSweeps = await pruneSpentJobs(executor, {
    tasks: [COVER_SWEEP_JOB.name],
    olderThanSeconds: SPENT_JOB_RETENTION_SECONDS,
  });

  return { retried, prunedSweeps };
}
