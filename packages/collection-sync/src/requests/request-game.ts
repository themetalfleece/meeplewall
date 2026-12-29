import type { DatabaseExecutor } from "@meeplewall/db/database";
import { lockForTransaction } from "@meeplewall/db/locks";
import { getGameName } from "@meeplewall/db/repositories/games";
import { recordIpGameRequest } from "@meeplewall/db/repositories/ip-game-requests";
import {
  type FreshGameMark,
  getFreshGameMark,
} from "@meeplewall/db/repositories/not-found-games";
import type { NotFoundGameKind } from "@meeplewall/db/schema/enums";
import {
  enqueueJob,
  isJobRunningFor,
  JOB_PRIORITY,
  listQueuedJobs,
  type QueuedJob,
  raiseJobPriority,
} from "@meeplewall/jobs/queue";
import { THING_JOB, THING_KEY_PREFIX, thingJobKey } from "../sync/jobs.ts";
import {
  checkGameFetchCaps,
  GAME_FETCH_JOB,
  type GameFetchCap,
  SYNC_REQUEST_LOCK_KEY,
} from "./caps.ts";
import { GAME_MARK_MAX_AGE_SECONDS } from "./freshness.ts";
import type { SyncRequester } from "./request-sync.ts";

/** The marks that answer a game page with a 404: BGG has no board game under the id. */
export type NotFoundMark = Exclude<NotFoundGameKind, "unavailable">;

/**
 * What asking for a game's fetch did. Only `started` queued a new fetch; `queued` joined a batch
 * holding the game that is waiting, running or due a retry. `stored`, `not_found`, `unavailable`
 * and `busy` queue nothing: the game is stored (with its name, for the caller to build its path),
 * BGG has no board game under the id, BGG could not give it within the hour, or a cap refused the
 * request.
 */
export type GameFetchRequest =
  | { kind: "started" }
  | { kind: "queued" }
  | { kind: "stored"; name: string }
  | { kind: "not_found"; mark: NotFoundMark }
  | { kind: "unavailable"; retryAfterSeconds: number }
  | { kind: "busy"; cap: GameFetchCap; retryAfterSeconds: number };

/**
 * Where a game's fetch stands. `stored` carries the game's name; `not_found` and `unavailable`
 * the fresh mark's kind or the seconds it has left; `idle` means nothing is stored, marked or
 * queued for the id.
 */
export type GameFetchStatus =
  | { state: "stored"; name: string }
  | { state: "not_found"; kind: NotFoundMark }
  | { state: "unavailable"; retryAfterSeconds: number }
  | { state: "running" }
  | { state: "queued" }
  | { state: "idle" };

/** A mark answered as a refusal, by its kind. */
type MarkAnswer =
  | { kind: "not_found"; mark: NotFoundMark }
  | { kind: "unavailable"; retryAfterSeconds: number };

function answerOfMark(mark: FreshGameMark): MarkAnswer {
  if (mark.kind === "unknown") {
    return { kind: "not_found", mark: mark.kind };
  }
  if (mark.kind === "not_board_game") {
    return { kind: "not_found", mark: mark.kind };
  }
  if (mark.kind === "unavailable") {
    return { kind: "unavailable", retryAfterSeconds: mark.secondsLeft };
  }
  const unhandled: never = mark.kind;
  throw new Error(`Unhandled game mark ${JSON.stringify(unhandled)}`);
}

/** The `thing` batches waiting, running or due a retry whose key holds `bggId`, found in SQL. */
function batchesHolding(
  database: DatabaseExecutor,
  { bggId }: { bggId: number }
): Promise<QueuedJob[]> {
  return listQueuedJobs(database, {
    task: THING_JOB.name,
    keyListing: { prefix: THING_KEY_PREFIX, value: String(bggId) },
  });
}

/**
 * Queues the fetch of one game a game page asks for, or answers why it need not or may not. Every
 * read and write runs in one transaction under `SYNC_REQUEST_LOCK_KEY`, which a collection job
 * takes too before it queues its batches, and the answer follows this order: a stored game, then
 * a `thing` batch holding the game, waiting, running or due a retry, which is joined (passing no
 * cap and writing no row) and, while it waits lower, raised to the game page's priority, then a
 * fresh mark (`GAME_MARK_MAX_AGE_SECONDS`); then the caps (`checkGameFetchCaps`); then one
 * `thing:<id>` job at `JOB_PRIORITY.newGamePage`, with the requester's `ip_game_requests` row
 * written beside it. Touches only the database, so the web app can call it without a BGG client.
 */
export async function requestGameFetch(
  database: DatabaseExecutor,
  { bggId, requester }: { bggId: number; requester: SyncRequester }
): Promise<GameFetchRequest> {
  return database.transaction(async (transaction) => {
    await lockForTransaction(transaction, { key: SYNC_REQUEST_LOCK_KEY });
    // Read before the game: a batch that finishes meanwhile has committed the game or its mark
    // before it leaves the queue, so the reads after it see one or the other.
    const holding = await batchesHolding(transaction, { bggId });
    const name = await getGameName(transaction, { bggId });
    if (name !== undefined) {
      return { kind: "stored", name };
    }
    // A batch a collection sync queued after a mark will fetch the game all the same, so the
    // page waits on it, as the status read answers.
    if (holding.length > 0) {
      // A running batch serves a game page too, which waits for the batch to end: it stores the game,
      // retries, or marks it unavailable on its last failure. Only waiting ones can be raised.
      await raiseJobPriority(transaction, {
        task: THING_JOB.name,
        keys: holding.filter((job) => !job.running).map((job) => job.key),
        priority: JOB_PRIORITY.newGamePage,
      });
      return { kind: "queued" };
    }
    const mark = await getFreshGameMark(transaction, {
      bggId,
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
    if (mark !== undefined) {
      return answerOfMark(mark);
    }

    const refusal = await checkGameFetchCaps(transaction, {
      ipHash: requester.ipHash,
    });
    if (refusal !== null) {
      return { kind: "busy", ...refusal };
    }
    await enqueueJob(transaction, {
      job: THING_JOB,
      payload: { bggIds: [bggId] },
      jobKey: thingJobKey([bggId]),
      priority: JOB_PRIORITY.newGamePage,
      jobKeyMode: "preserve_run_at",
    });
    await recordIpGameRequest(transaction, {
      ipHash: requester.ipHash,
      bggId,
    });

    return { kind: "started" };
  });
}

/**
 * Where the fetch of `bggId` stands, read straight from the database: a stored game, then a
 * `thing` batch holding the game that is running, then one waiting or due a retry, then a fresh
 * mark, else `idle`. A stored game wins over everything, and a live batch over a mark, so a
 * collection sync that queued the game after a mark shows the page a fetch under way, which it
 * follows until the game arrives.
 */
export async function readGameFetchStatus(
  database: DatabaseExecutor,
  { bggId }: { bggId: number }
): Promise<GameFetchStatus> {
  // Read before the game, for the reason `requestGameFetch` gives.
  const holding = await batchesHolding(database, { bggId });
  // A batch of this game alone queued while its fetch runs takes over the running job's key, so a
  // waiting batch does not mean nothing runs.
  const isRunning =
    holding.some((job) => job.running) ||
    (await isJobRunningFor(database, {
      ...GAME_FETCH_JOB,
      value: bggId,
    }));
  const name = await getGameName(database, { bggId });
  if (name !== undefined) {
    return { state: "stored", name };
  }
  if (isRunning) {
    return { state: "running" };
  }
  if (holding.length > 0) {
    return { state: "queued" };
  }
  const mark = await getFreshGameMark(database, {
    bggId,
    lifetimes: GAME_MARK_MAX_AGE_SECONDS,
  });
  if (mark !== undefined) {
    const answer = answerOfMark(mark);
    if (answer.kind === "unavailable") {
      return {
        state: "unavailable",
        retryAfterSeconds: answer.retryAfterSeconds,
      };
    }
    return { state: "not_found", kind: answer.mark };
  }

  return { state: "idle" };
}
