import {
  type DatabaseExecutor,
  readDatabaseClock,
} from "@meeplewall/db/database";
import { lockForTransaction } from "@meeplewall/db/locks";
import { isUsernameBlocked } from "@meeplewall/db/repositories/blocked-usernames";
import {
  type CollectionSyncState,
  finishCollectionSync,
  getCollectionSync,
  getLatestCollectionSync,
  setCollectionSyncPriority,
  startCollectionSync,
} from "@meeplewall/db/repositories/collection-syncs";
import { getCollectionCopy } from "@meeplewall/db/repositories/collections";
import { recordIpSyncRequest } from "@meeplewall/db/repositories/ip-sync-requests";
import { isUsernameUnknown } from "@meeplewall/db/repositories/not-found-usernames";
import type { RefreshSource } from "@meeplewall/db/schema/enums";
import {
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
  raiseJobPriority,
} from "@meeplewall/jobs/queue";
import { COLLECTION_JOB, collectionJobKey, THING_JOB } from "../sync/jobs.ts";
import { checkSyncCaps, SYNC_REQUEST_LOCK_KEY } from "./caps.ts";
import {
  secondsUntilNextSync,
  UNKNOWN_USERNAME_MAX_AGE_SECONDS,
} from "./freshness.ts";

/**
 * What asking for a sync did. Only `started` queued a new one for the sync worker. `unknown` means
 * BGG did not know the name within the last hour, or it was removed on request; `busy` that a cap
 * refused a never-synced name. Neither queues anything.
 */
export type SyncRequest =
  | { kind: "started"; sync: CollectionSyncState }
  | { kind: "joined"; sync: CollectionSyncState }
  | { kind: "throttled"; sync: CollectionSyncState; retryAfterSeconds: number }
  | { kind: "busy"; cap: "queue" | "ip"; retryAfterSeconds: number }
  | { kind: "unknown" };

/**
 * Who asked for a sync or a game fetch. `verified` is a literal `true`: the caller verified the
 * visitor's bot-check token before calling, and the type makes it say so. `ipHash` keys the per-IP
 * caps.
 */
export interface SyncRequester {
  verified: true;
  ipHash: string;
}

/**
 * The queue position a new sync takes: a visitor's refresh first, then a collection never stored,
 * then the resync of a stored one, which waits with the other stale refetches.
 */
function priorityOf({
  source,
  neverSynced,
}: {
  source: RefreshSource;
  neverSynced: boolean;
}): number {
  if (source === "user") {
    return JOB_PRIORITY.refresh;
  }
  if (neverSynced) {
    return JOB_PRIORITY.newCollection;
  }

  return JOB_PRIORITY.staleRefetch;
}

/**
 * True while a running sync has a job left to finish it: its collection job, or a `thing` batch
 * it waits on. A sync whose jobs are all gone or spent, for example after a worker crashed
 * through every attempt, never finishes by itself. The collection job is looked up first, then
 * the sync row is read again, so batches its job committed meanwhile count.
 */
export async function hasQueuedWork(
  database: DatabaseExecutor,
  { sync, username }: { sync: CollectionSyncState; username: string }
): Promise<boolean> {
  const collectionJobs = await listQueuedJobs(database, {
    task: COLLECTION_JOB.name,
    keys: [collectionJobKey(username)],
  });
  if (collectionJobs.length > 0) {
    return true;
  }
  // Read after the collection job's lookup: a job that just finished has committed the batches
  // it queued, which the row read before it may not show.
  const current = await getCollectionSync(database, { syncId: sync.id });
  if (current === undefined) {
    return false;
  }
  const batches = await listQueuedJobs(database, {
    task: THING_JOB.name,
    keys: current.awaitedBatchKeys,
  });

  return batches.length > 0;
}

/** What `failSyncWithoutWork` found. */
export type StuckSyncCheck =
  | { kind: "live" }
  | { kind: "failed"; sync: CollectionSyncState }
  | { kind: "finished" };

/**
 * Fails a running sync none of whose jobs is waiting, running or due a retry, as `fetch_failed`:
 * its jobs are gone or spent, so nothing would ever finish it. `finished` means the worker ended
 * it in the meantime. Run it under `SYNC_REQUEST_LOCK_KEY`.
 */
export async function failSyncWithoutWork(
  database: DatabaseExecutor,
  { sync, username }: { sync: CollectionSyncState; username: string }
): Promise<StuckSyncCheck> {
  if (await hasQueuedWork(database, { sync, username })) {
    return { kind: "live" };
  }
  const failed = await finishCollectionSync(database, {
    syncId: sync.id,
    outcome: {
      status: "failed",
      reason: "fetch_failed",
      error: "The sync's jobs are gone",
    },
  });
  if (failed === undefined) {
    return { kind: "finished" };
  }

  return { kind: "failed", sync: failed };
}

/**
 * The user's latest sync, with a running one whose jobs are gone failed first. Returns
 * `replaced: true` when it failed one, so a new sync may start at once, throttle or not. When the
 * worker finished it in the meantime, the finished row is returned and the throttle applies.
 */
async function latestLiveSync(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<{ latest: CollectionSyncState | undefined; replaced: boolean }> {
  const latest = await getLatestCollectionSync(database, { username });
  if (latest === undefined || latest.status !== "running") {
    return { latest, replaced: false };
  }
  const check = await failSyncWithoutWork(database, {
    sync: latest,
    username,
  });
  if (check.kind === "live") {
    return { latest, replaced: false };
  }
  if (check.kind === "failed") {
    return { latest: check.sync, replaced: true };
  }
  if (check.kind === "finished") {
    return {
      latest: await getLatestCollectionSync(database, { username }),
      replaced: false,
    };
  }
  const unhandled: never = check;
  throw new Error(`Unhandled stuck sync check ${JSON.stringify(unhandled)}`);
}

/**
 * Moves a running sync and its waiting jobs up to `priority`: the collection job if it still
 * waits, and the `thing` batches it waits on. Each job keeps its payload, so a collection job
 * rescheduled while BGG builds the collection keeps its first request's time.
 */
async function raiseSync(
  database: DatabaseExecutor,
  {
    sync,
    username,
    priority,
  }: { sync: CollectionSyncState; username: string; priority: number }
): Promise<CollectionSyncState> {
  // The row as updated: a collection job storing its list holds the row until it commits, and
  // the batches it queued are only in this copy, not in `sync`, read before the wait.
  const updated = await setCollectionSyncPriority(database, {
    syncId: sync.id,
    priority,
  });
  await raiseJobPriority(database, {
    task: COLLECTION_JOB.name,
    keys: [collectionJobKey(username)],
    priority,
  });
  if (updated === undefined) {
    // No longer running: hand back the row as it now stands.
    const current = await getCollectionSync(database, { syncId: sync.id });
    if (current === undefined) {
      return { ...sync, priority };
    }
    return current;
  }
  await raiseJobPriority(database, {
    task: THING_JOB.name,
    keys: updated.awaitedBatchKeys,
    priority,
  });

  return updated;
}

/**
 * Queues a sync for the sync worker, joins the one already running, or declines when the user's
 * latest sync was queued under `SYNC_THROTTLE_SECONDS` ago. A username BGG did not know within
 * `UNKNOWN_USERNAME_MAX_AGE_SECONDS`, or one removed on request, is declined as `unknown`. A new
 * sync of a never-synced username must pass the caps (`checkSyncCaps`), whatever its source, and
 * is then counted against the requester's IP; joining a running sync passes no cap and counts
 * nothing. Every check and write runs in one transaction under `SYNC_REQUEST_LOCK_KEY`. A refresh
 * joining a sync moves it and its waiting jobs up to the refresh's priority. A running sync with
 * no job left is failed first, so a new one can start. Touches only the database, so the web app
 * can call it without a BGG client.
 */
export async function requestCollectionSync(
  database: DatabaseExecutor,
  {
    username,
    source,
    requester,
  }: {
    username: string;
    source: RefreshSource;
    requester: SyncRequester;
  }
): Promise<SyncRequest> {
  return database.transaction(async (transaction) => {
    await lockForTransaction(transaction, { key: SYNC_REQUEST_LOCK_KEY });
    // The clock `queued_at` was stamped by, so the throttle never reads the app's.
    const now = await readDatabaseClock(transaction);
    if (await isUsernameUnavailable(transaction, { username })) {
      return { kind: "unknown" };
    }
    const { latest, replaced } = await latestLiveSync(transaction, {
      username,
    });
    if (!replaced && latest !== undefined && latest.status !== "running") {
      const retryAfterSeconds = secondsUntilNextSync({
        queuedAt: latest.queuedAt,
        now,
      });
      if (retryAfterSeconds > 0) {
        return { kind: "throttled", sync: latest, retryAfterSeconds };
      }
    }

    const neverSynced =
      (await getCollectionCopy(transaction, { username })) === undefined;
    const joining = latest !== undefined && latest.status === "running";
    if (neverSynced && !joining) {
      const refusal = await checkSyncCaps(transaction, {
        username,
        ipHash: requester.ipHash,
      });
      if (refusal !== null) {
        return { kind: "busy", ...refusal };
      }
    }

    const priority = priorityOf({ source, neverSynced });
    const { sync, started } = await startCollectionSync(transaction, {
      username,
      source,
      priority,
    });
    if (started) {
      await enqueueJob(transaction, {
        job: COLLECTION_JOB,
        payload: { username, syncId: sync.id },
        jobKey: collectionJobKey(username),
        priority,
        jobKeyMode: "preserve_run_at",
      });
      if (neverSynced) {
        await recordIpSyncRequest(transaction, {
          ipHash: requester.ipHash,
          username,
        });
      }
      return { kind: "started", sync };
    }
    if (priority < sync.priority) {
      return {
        kind: "joined",
        sync: await raiseSync(transaction, { sync, username, priority }),
      };
    }

    return { kind: "joined", sync };
  });
}

/** True when BGG did not know the name within the hour, or it was removed on request. */
export async function isUsernameUnavailable(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<boolean> {
  if (await isUsernameBlocked(database, { username })) {
    return true;
  }

  return isUsernameUnknown(database, {
    username,
    maxAgeSeconds: UNKNOWN_USERNAME_MAX_AGE_SECONDS,
  });
}
