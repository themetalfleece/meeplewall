import type { DatabaseExecutor } from "@meeplewall/db/database";
import { listOutdatedGameIds } from "@meeplewall/db/repositories/games";
import { defineJob, enqueueJob, JOB_PRIORITY } from "@meeplewall/jobs/queue";
import { z } from "zod";
import { THING_BATCH_SIZE } from "../sync/jobs.ts";
import { GAME_DATA_VERSION } from "./data-version.ts";

/**
 * Refetches one batch of the games stored by a version before `GAME_DATA_VERSION`, after the id
 * `afterId`, then queues itself for the next batch. The sync worker queues it on start and daily
 * while any game is outdated, at the lowest priority of its BGG jobs, so everything a visitor waits
 * on goes first and no more than one batch is ever ahead of it. It is a job of its own and not a
 * `thing` batch, since a sync that needs one game of a waiting batch joins it and would wait for
 * the other 19.
 */
export const REFRESH_OUTDATED_GAMES_JOB = defineJob({
  name: "refresh-outdated-games",
  payload: z.object({
    afterId: z.number().int().nonnegative(),
    /** How many batches in a row failed every attempt just before this one. */
    failed: z.number().int().nonnegative(),
  }),
  maxAttempts: 3,
});

export type RefreshOutdatedGamesPayload = z.output<
  typeof REFRESH_OUTDATED_GAMES_JOB.payload
>;

/**
 * How many batches in a row may fail every attempt before the pass ends until the next day. One
 * batch BGG cannot serve is passed over; this many mean BGG itself is down.
 */
export const MAX_FAILED_BATCHES = 3;

/** The next games the refresh covers after `afterId`, at most one batch, in id order. */
export function nextOutdatedGames(
  database: DatabaseExecutor,
  { afterId }: { afterId: number }
): Promise<number[]> {
  return listOutdatedGameIds(database, {
    version: GAME_DATA_VERSION,
    afterId,
    limit: THING_BATCH_SIZE,
  });
}

/**
 * Queues the refresh from the game after `afterId` when any is outdated there. Its fixed key keeps
 * one pass at a time: queued while a pass waits, it starts that pass again from `afterId`, which
 * skips the games already refreshed. A game BGG no longer lists stays outdated, so each pass asks
 * for it once.
 *
 * @returns Whether it was queued.
 */
export async function enqueueOutdatedGamesRefresh(
  database: DatabaseExecutor,
  {
    afterId = 0,
    failed = 0,
  }: { afterId?: number | undefined; failed?: number | undefined } = {}
): Promise<boolean> {
  if ((await nextOutdatedGames(database, { afterId })).length === 0) {
    return false;
  }
  await enqueueJob(database, {
    job: REFRESH_OUTDATED_GAMES_JOB,
    payload: { afterId, failed },
    jobKey: REFRESH_OUTDATED_GAMES_JOB.name,
    priority: JOB_PRIORITY.outdatedRefetch,
    jobKeyMode: "preserve_run_at",
  });

  return true;
}
