import type { Database } from "@meeplewall/db/database";
import { releaseJobsOfGoneWorkers } from "@meeplewall/jobs/queue";
import {
  describeError,
  type JsonLogger,
} from "@meeplewall/worker-runtime/logger";

/** A second release still to come, and the way to call it off. */
export interface ScheduledRelease {
  /**
   * Settles once the second release has run, failed, or been cancelled before it started. Never
   * rejects, so a caller closing the pool can await it first.
   */
  done: Promise<void>;
  cancel(): void;
}

/**
 * Releases the jobs of `tasks` that workers gone from the queue left locked, in two passes, so
 * they run again instead of after graphile-worker's 4-hour wait. Call it once this process holds
 * the lock only one runner of `tasks` can hold, with `lockedAt` the time it got it.
 *
 * The first pass, at once, releases workers whose locks are all older than `graceMilliseconds`
 * before `lockedAt`. A worker that locked a job within that window may be the previous holder,
 * finishing its job in hand after losing the lock, so it is left until the window has passed:
 * the second pass then releases every worker whose locks all predate `lockedAt`. A lock taken
 * after `lockedAt` is this process's own and is never matched.
 */
export async function releaseGoneWorkersJobs({
  database,
  logger,
  tasks,
  lockedAt,
  graceMilliseconds,
}: {
  database: Database;
  logger: JsonLogger;
  tasks: string[];
  lockedAt: Date;
  graceMilliseconds: number;
}): Promise<ScheduledRelease> {
  const release = async (lockedBefore: Date) => {
    const released = await releaseJobsOfGoneWorkers(database, {
      tasks,
      lockedBefore,
    });
    if (released.length > 0) {
      logger.warn("Released the jobs a gone sync worker left locked", {
        workers: released.join(", "),
      });
    }
  };

  await release(new Date(lockedAt.getTime() - graceMilliseconds));

  let settle: () => void = () => undefined;
  let started = false;
  const done = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const runSecondPass = async () => {
    started = true;
    try {
      await release(lockedAt);
    } catch (error) {
      logger.error("Releasing the jobs of a gone sync worker failed", {
        error: describeError(error),
      });
    } finally {
      settle();
    }
  };
  // Timed on this process's clock: it runs right after the lock is taken, so the grace starts now.
  // `lockedAt` is the database's clock and only ever compared with `locked_at`.
  const timer = setTimeout(runSecondPass, graceMilliseconds);

  return {
    done,
    cancel: () => {
      clearTimeout(timer);
      if (!started) {
        settle();
      }
    },
  };
}
