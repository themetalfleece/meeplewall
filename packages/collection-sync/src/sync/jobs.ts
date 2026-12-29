import { defineJob } from "@meeplewall/jobs/queue";
import { z } from "zod";

/**
 * How many games one `thing` job asks BGG for. The same as `THING_BATCH_SIZE` in
 * `@meeplewall/boardgamegeek/thing` (a test checks it), kept here so apps/web, which imports this
 * module through `requestCollectionSync`, never bundles the BGG client.
 */
export const THING_BATCH_SIZE = 20;

/**
 * Fetches one user's collection, base games then expansions, and queues the `thing` batches it
 * needs. `firstRequestAt` is set on a job rescheduled because BGG was still building the
 * collection, so the two-minute limit counts from the first request.
 */
export const COLLECTION_JOB = defineJob({
  name: "collection",
  payload: z.object({
    username: z.string().min(1),
    syncId: z.uuid(),
    firstRequestAt: z.iso.datetime().optional(),
  }),
  maxAttempts: 3,
});

/** Fetches and stores up to 20 games over XMLAPI2 `thing`, for every sync that waits on them. */
export const THING_JOB = defineJob({
  name: "thing",
  payload: z.object({
    bggIds: z.array(z.number().int().positive()).min(1).max(THING_BATCH_SIZE),
  }),
  maxAttempts: 3,
});

export type CollectionJobPayload = z.output<typeof COLLECTION_JOB.payload>;
export type ThingJobPayload = z.output<typeof THING_JOB.payload>;

/** `collection:<username>`, lower-cased like BGG's usernames, so one user is queued once. */
export function collectionJobKey(username: string): string {
  return `collection:${username.toLowerCase()}`;
}

/** What every `thing` job key starts with, before its ids. */
export const THING_KEY_PREFIX = "thing:";

/** The ids in ascending order, each once: a batch's identity. */
export function sortedBatchIds(bggIds: number[]): number[] {
  return [...new Set(bggIds)].sort((first, second) => first - second);
}

/** `thing:<sorted ids>`, so the same batch asked for twice is queued once. */
export function thingJobKey(bggIds: number[]): string {
  return `${THING_KEY_PREFIX}${sortedBatchIds(bggIds).join(",")}`;
}

/**
 * The game ids a `thing` job key names. The queue's public view carries keys but no payloads,
 * so this is how a pending batch's games are known.
 */
export function thingJobIds(key: string): number[] {
  if (!key.startsWith(THING_KEY_PREFIX)) {
    throw new Error(`Not a thing job key: ${key}`);
  }
  const ids = key.slice(THING_KEY_PREFIX.length).split(",").map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new Error(`A thing job key names an invalid id: ${key}`);
  }

  return ids;
}
