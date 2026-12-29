import type { DatabaseExecutor } from "@meeplewall/db/database";
import {
  type GameFetchJob,
  summarizeIpGameRequests,
  type WindowedCount,
} from "@meeplewall/db/repositories/ip-game-requests";
import { summarizeIpSyncRequests } from "@meeplewall/db/repositories/ip-sync-requests";
import { listQueuedJobs } from "@meeplewall/jobs/queue";
import {
  COLLECTION_JOB,
  THING_JOB,
  type ThingJobPayload,
} from "../sync/jobs.ts";

/** How many collection jobs may wait or run at once before a never-synced username is refused. */
export const SYNC_QUEUE_CAP = 50;

/** How many never-synced usernames one IP may queue within `IP_CAP_WINDOW_SECONDS`. */
export const IP_NEW_USERNAME_CAP = 10;

/** The window of every hourly cap, and how long the rows they count are kept. */
export const IP_CAP_WINDOW_SECONDS = 60 * 60;

/** What a refusal at the queue cap tells the visitor to wait: "a few minutes". */
export const QUEUE_CAP_RETRY_AFTER_SECONDS = 3 * 60;

/**
 * How many game fetches a game page queued may wait or run at once, across the site, before a new
 * one is refused: about a minute of BGG requests at the worker's pace, behind any collection
 * work ahead of them.
 */
export const GAME_FETCH_QUEUE_CAP = 30;

/** How many game fetches the site may queue within `IP_CAP_WINDOW_SECONDS`. */
export const GAME_FETCH_HOURLY_CAP = 120;

/** How many game fetches one IP may queue within `IP_CAP_WINDOW_SECONDS`, every one counting. */
export const IP_GAME_FETCH_HOURLY_CAP = 20;

/** How many of one IP's game fetches may wait or run at once. */
export const IP_GAME_FETCH_WAITING_CAP = 5;

/** What a refusal at `IP_GAME_FETCH_WAITING_CAP` tells the visitor to wait. */
export const IP_WAITING_CAP_RETRY_AFTER_SECONDS = 60;

/**
 * The transaction advisory lock every sync request and game fetch request takes first, so the cap
 * checks and the insert of one request never interleave with another's: two tabs cannot both slip
 * under a cap.
 */
export const SYNC_REQUEST_LOCK_KEY = 4_118_652_203;

/** A refusal at a cap, with how long to wait before asking again. */
export interface CapRefusal {
  cap: "queue" | "ip";
  retryAfterSeconds: number;
}

/**
 * Whether a never-synced `username` may be queued for the IP behind `ipHash`: refused when
 * `SYNC_QUEUE_CAP` collection jobs already wait or run, or when that IP queued
 * `IP_NEW_USERNAME_CAP` other never-synced usernames in the last hour. Returns null when it may.
 * Run it under `SYNC_REQUEST_LOCK_KEY`, in the transaction that then queues the sync.
 */
export async function checkSyncCaps(
  database: DatabaseExecutor,
  { username, ipHash }: { username: string; ipHash: string }
): Promise<CapRefusal | null> {
  const queued = await listQueuedJobs(database, { task: COLLECTION_JOB.name });
  if (queued.length >= SYNC_QUEUE_CAP) {
    return { cap: "queue", retryAfterSeconds: QUEUE_CAP_RETRY_AFTER_SECONDS };
  }

  const fromIp = await summarizeIpSyncRequests(database, {
    ipHash,
    windowSeconds: IP_CAP_WINDOW_SECONDS,
    excludingUsername: username,
  });
  if (fromIp.count < IP_NEW_USERNAME_CAP) {
    return null;
  }

  // The oldest counted request leaving the window frees a place. Counted on the database clock
  // that wrote the rows, never the app's.
  const retryAfterSeconds =
    fromIp.secondsUntilOldestLeaves === null
      ? IP_CAP_WINDOW_SECONDS
      : fromIp.secondsUntilOldestLeaves;

  return { cap: "ip", retryAfterSeconds };
}

const THING_IDS_FIELD: keyof ThingJobPayload = "bggIds";

/** The job a game fetch row queues: a `thing` job, its ids listed under `bggIds`. */
export const GAME_FETCH_JOB: GameFetchJob = {
  task: THING_JOB.name,
  idsField: THING_IDS_FIELD,
};

/** Which game fetch cap refused a request. */
export type GameFetchCap = "queue" | "hourly" | "ip_hourly" | "ip_waiting";

/** A refusal at a game fetch cap, with how long to wait before asking again. */
export interface GameFetchCapRefusal {
  cap: GameFetchCap;
  retryAfterSeconds: number;
}

/** Seconds until the oldest counted row leaves the hour, freeing a place. */
function untilOldestLeaves(counted: WindowedCount): number {
  if (counted.secondsUntilOldestLeaves === null) {
    return IP_CAP_WINDOW_SECONDS;
  }

  return counted.secondsUntilOldestLeaves;
}

/**
 * Whether the IP behind `ipHash` may queue a new game fetch, checked in this order: refused when
 * `GAME_FETCH_QUEUE_CAP` game fetches wait or run across the site, when the site queued
 * `GAME_FETCH_HOURLY_CAP` in the last hour, when that IP queued `IP_GAME_FETCH_HOURLY_CAP` in the
 * last hour, or when `IP_GAME_FETCH_WAITING_CAP` of its fetches wait or run. Returns null when it
 * may. Counts the `ip_game_requests` rows, one per fetch queued, never the queue's priorities, so a
 * collection's batch a game page joined and raised is not counted. Run it under
 * `SYNC_REQUEST_LOCK_KEY`, in the transaction that then queues the fetch.
 */
export async function checkGameFetchCaps(
  database: DatabaseExecutor,
  { ipHash }: { ipHash: string }
): Promise<GameFetchCapRefusal | null> {
  const summary = await summarizeIpGameRequests(database, {
    ipHash,
    windowSeconds: IP_CAP_WINDOW_SECONDS,
    job: GAME_FETCH_JOB,
  });
  if (summary.waiting >= GAME_FETCH_QUEUE_CAP) {
    return { cap: "queue", retryAfterSeconds: QUEUE_CAP_RETRY_AFTER_SECONDS };
  }
  if (summary.recent.count >= GAME_FETCH_HOURLY_CAP) {
    return {
      cap: "hourly",
      retryAfterSeconds: untilOldestLeaves(summary.recent),
    };
  }
  if (summary.recentFromIp.count >= IP_GAME_FETCH_HOURLY_CAP) {
    return {
      cap: "ip_hourly",
      retryAfterSeconds: untilOldestLeaves(summary.recentFromIp),
    };
  }
  if (summary.waitingFromIp >= IP_GAME_FETCH_WAITING_CAP) {
    return {
      cap: "ip_waiting",
      retryAfterSeconds: IP_WAITING_CAP_RETRY_AFTER_SECONDS,
    };
  }

  return null;
}
