import type { DatabaseExecutor } from "@meeplewall/db/database";
import { lockForTransaction } from "@meeplewall/db/locks";
import {
  deleteOldCollectionSyncs,
  listRunningCollectionSyncs,
} from "@meeplewall/db/repositories/collection-syncs";
import { deleteExpiredIpGameRequests } from "@meeplewall/db/repositories/ip-game-requests";
import { deleteExpiredIpSyncRequests } from "@meeplewall/db/repositories/ip-sync-requests";
import { deleteExpiredGameMarks } from "@meeplewall/db/repositories/not-found-games";
import { deleteExpiredUnknownUsernames } from "@meeplewall/db/repositories/not-found-usernames";
import { deleteUnviewedUsers } from "@meeplewall/db/repositories/users";
import {
  defineJob,
  pruneSpentJobs,
  SPENT_JOB_RETENTION_SECONDS,
} from "@meeplewall/jobs/queue";
import { z } from "zod";
import { RECOMPUTE_BOX_SIZES_JOB } from "../box-size/recompute-box-sizes.ts";
import { REFRESH_OUTDATED_GAMES_JOB } from "../games/refresh-outdated-games.ts";
import {
  GAME_FETCH_JOB,
  IP_CAP_WINDOW_SECONDS,
  SYNC_REQUEST_LOCK_KEY,
} from "../requests/caps.ts";
import {
  GAME_MARK_MAX_AGE_SECONDS,
  UNKNOWN_USERNAME_MAX_AGE_SECONDS,
} from "../requests/freshness.ts";
import { failSyncWithoutWork } from "../requests/request-sync.ts";
import { COLLECTION_JOB, THING_JOB } from "../sync/jobs.ts";

const DAY_SECONDS = 24 * 60 * 60;

/** A user nobody has viewed for this long is deleted with its collection (`sync.md` 7). */
export const USER_RETENTION_SECONDS = 180 * DAY_SECONDS;

/** A sync log row queued this long ago is deleted (`sync.md` 8). */
export const SYNC_LOG_RETENTION_SECONDS = 30 * DAY_SECONDS;

// A schedule's payload is graphile-worker's `_cron` marker alone, which the schema drops.
const NO_PAYLOAD = z.object({});

/** The daily retention: users unviewed for 180 days, and sync log rows over 30 days old. */
export const RETENTION_JOB = defineJob({
  name: "retention",
  payload: NO_PAYLOAD,
  maxAttempts: 3,
});

/**
 * The hourly cleanup of the not-found marks past their lifetimes and the IP hashes the one-hour
 * windows no longer count.
 */
export const CLEANUP_JOB = defineJob({
  name: "cleanup",
  payload: NO_PAYLOAD,
  maxAttempts: 3,
});

/** The daily prune of the sync worker's spent jobs. */
export const PRUNE_JOB = defineJob({
  name: "prune-jobs",
  payload: NO_PAYLOAD,
  maxAttempts: 3,
});

/** Every job the sync worker runs, and so the only ones it prunes or releases. */
export const SYNC_WORKER_JOB_NAMES = [
  COLLECTION_JOB.name,
  THING_JOB.name,
  RETENTION_JOB.name,
  CLEANUP_JOB.name,
  PRUNE_JOB.name,
  RECOMPUTE_BOX_SIZES_JOB.name,
  REFRESH_OUTDATED_GAMES_JOB.name,
];

/** How many users one retention transaction deletes, so the sync request lock is held briefly. */
export const RETENTION_BATCH_SIZE = 500;

/** What one retention run did. */
export interface RetentionResult {
  /** Running syncs with no job left, failed so they no longer keep their user. */
  stuckSyncs: number;
  users: number;
  syncLogRows: number;
}

/**
 * Fails every running sync none of whose jobs is left, as a new request for its name would, so a
 * sync whose jobs are gone or spent does not keep its user and log row forever.
 */
async function failStuckSyncs(database: DatabaseExecutor): Promise<number> {
  return database.transaction(async (transaction) => {
    await lockForTransaction(transaction, { key: SYNC_REQUEST_LOCK_KEY });
    let failed = 0;
    for (const running of await listRunningCollectionSyncs(transaction)) {
      const check = await failSyncWithoutWork(transaction, running);
      if (check.kind === "failed") {
        failed += 1;
      }
    }

    return failed;
  });
}

/**
 * Runs `deleteBatch` until it deletes fewer than `batchSize`, each batch in its own transaction.
 * Returns the total deleted.
 */
async function deleteInBatches({
  database,
  batchSize,
  deleteBatch,
}: {
  database: DatabaseExecutor;
  batchSize: number;
  deleteBatch: (transaction: DatabaseExecutor) => Promise<number>;
}): Promise<number> {
  let total = 0;
  for (;;) {
    const deleted = await database.transaction(deleteBatch);
    total += deleted;
    if (deleted < batchSize) {
      return total;
    }
  }
}

/**
 * Fails the running syncs with no job left, then deletes every user nobody has viewed for
 * `USER_RETENTION_SECONDS`, with its collection and sync log, keeping a user whose sync still
 * runs, then every sync log row over `SYNC_LOG_RETENTION_SECONDS` old. Users go in batches of
 * `RETENTION_BATCH_SIZE`, each in its own transaction under `SYNC_REQUEST_LOCK_KEY`, so no sync
 * starts for a user while it is deleted and a large backlog never holds the lock long. Games stay.
 * `batchSize` is for tests.
 */
export async function runRetention(
  database: DatabaseExecutor,
  { batchSize = RETENTION_BATCH_SIZE }: { batchSize?: number } = {}
): Promise<RetentionResult> {
  const stuckSyncs = await failStuckSyncs(database);
  const users = await deleteInBatches({
    database,
    batchSize,
    deleteBatch: async (transaction) => {
      await lockForTransaction(transaction, { key: SYNC_REQUEST_LOCK_KEY });
      return deleteUnviewedUsers(transaction, {
        unviewedForSeconds: USER_RETENTION_SECONDS,
        limit: batchSize,
      });
    },
  });
  const syncLogRows = await deleteInBatches({
    database,
    batchSize,
    deleteBatch: (transaction) =>
      deleteOldCollectionSyncs(transaction, {
        maxAgeSeconds: SYNC_LOG_RETENTION_SECONDS,
        limit: batchSize,
      }),
  });

  return { stuckSyncs, users, syncLogRows };
}

/** What one cleanup run deleted. */
export interface CleanupResult {
  unknownUsernames: number;
  gameMarks: number;
  ipSyncRequests: number;
  ipGameRequests: number;
}

/**
 * Deletes the username marks past their hour, the game marks past their kind's lifetime
 * (`GAME_MARK_MAX_AGE_SECONDS`), and the per-IP rows of syncs and game fetches older than the
 * hour each is counted for, but a game fetch row whose fetch still waits, runs or is due a retry,
 * which the waiting caps still count. Every hourly read already filters by age, so this only keeps
 * the rows from being stored longer.
 */
export async function runCleanup(
  database: DatabaseExecutor
): Promise<CleanupResult> {
  const unknownUsernames = await deleteExpiredUnknownUsernames(database, {
    maxAgeSeconds: UNKNOWN_USERNAME_MAX_AGE_SECONDS,
  });
  const gameMarks = await deleteExpiredGameMarks(database, {
    lifetimes: GAME_MARK_MAX_AGE_SECONDS,
  });
  const ipSyncRequests = await deleteExpiredIpSyncRequests(database, {
    maxAgeSeconds: IP_CAP_WINDOW_SECONDS,
  });
  const ipGameRequests = await deleteExpiredIpGameRequests(database, {
    maxAgeSeconds: IP_CAP_WINDOW_SECONDS,
    job: GAME_FETCH_JOB,
  });

  return { unknownUsernames, gameMarks, ipSyncRequests, ipGameRequests };
}

/**
 * Deletes the sync worker's jobs that used every attempt over `SPENT_JOB_RETENTION_SECONDS` ago.
 * The image processor's spent jobs are its own: its daily sweep retries the image jobs and prunes
 * its own spent sweeps.
 *
 * @returns How many jobs went.
 */
export function pruneSpentSyncJobs(
  database: DatabaseExecutor
): Promise<number> {
  return pruneSpentJobs(database, {
    tasks: SYNC_WORKER_JOB_NAMES,
    olderThanSeconds: SPENT_JOB_RETENTION_SECONDS,
  });
}
