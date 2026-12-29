import type { DatabaseExecutor } from "@meeplewall/db/database";
import { listCoveredGamesWithout } from "@meeplewall/db/repositories/image-assets";
import {
  type CoverSweepResult,
  enqueueImageJob,
  IMAGE_JOB,
  imageJobKey,
  runCoverSweep,
} from "@meeplewall/jobs/image-job";
import { JOB_PRIORITY, listQueuedJobs } from "@meeplewall/jobs/queue";

/** What one daily sweep did. */
export interface DailySweepResult extends CoverSweepResult {
  /** Covers queued again since they were stored before the medium size was made. */
  queuedMedium: number;
}

/**
 * The image processor's daily sweep: `runCoverSweep`, then a job queued for every game
 * whose cover was stored without its medium size, behind any new cover. One already queued, such as a failed
 * one the sweep has just given an attempt, is left as it is, so its failure is not reported anew.
 */
export async function runDailySweep(
  database: DatabaseExecutor
): Promise<DailySweepResult> {
  const swept = await runCoverSweep(database);
  const queuedKeys = new Set(
    (await listQueuedJobs(database, { task: IMAGE_JOB.name })).map(
      (job) => job.key
    )
  );
  const missing = (
    await listCoveredGamesWithout(database, { kind: "medium" })
  ).filter((bggGameId) => !queuedKeys.has(imageJobKey({ bggGameId })));
  for (const bggGameId of missing) {
    await enqueueImageJob(database, {
      bggGameId,
      priority: JOB_PRIORITY.imageBackfill,
    });
  }

  return { ...swept, queuedMedium: missing.length };
}
