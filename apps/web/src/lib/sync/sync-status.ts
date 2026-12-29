import { z } from "zod";

/** Why a sync failed, as the page tells it: BGG was unavailable, or the collection could not be fetched. */
export const syncFailureReasonSchema = z.enum([
  "bgg_unavailable",
  "fetch_failed",
]);

/** What the sync status route answers, and what the polling client parses. */
export const syncStatusSchema = z.object({
  /**
   * `idle` means the user has never been synced. `checking` that a sync waits in the queue,
   * `running` that its job has started. `not_found` that BGG has no user with that name, as of
   * the last hour, or the name was removed on request.
   */
  state: z.enum([
    "idle",
    "checking",
    "running",
    "succeeded",
    "failed",
    "not_found",
  ]),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  /** While running: the games stored so far, and how many the collection lists once known. */
  stored: z.number().int().nonnegative().nullable(),
  expected: z.number().int().nonnegative().nullable(),
  /** While running: BGG answered that it is still building the collection, and has not given it. */
  isBggBuilding: z.boolean(),
  /** Set when the sync failed. */
  reason: syncFailureReasonSchema.nullable(),
});

export type SyncStatus = z.infer<typeof syncStatusSchema>;

/**
 * What a collection's page waits on, which its status route and its stream answer: the sync, and
 * how many base games still wait for their cover, which the image processor stores after the sync.
 * A start route answers the sync alone.
 */
export const collectionStatusSchema = syncStatusSchema.extend({
  coversPending: z.number().int().nonnegative(),
});

export type CollectionStatus = z.infer<typeof collectionStatusSchema>;

export const IDLE_SYNC_STATUS: SyncStatus = {
  state: "idle",
  startedAt: null,
  finishedAt: null,
  stored: null,
  expected: null,
  isBggBuilding: false,
  reason: null,
};

export const NOT_FOUND_SYNC_STATUS: SyncStatus = {
  ...IDLE_SYNC_STATUS,
  state: "not_found",
};

/**
 * Why a start route queued nothing, when it was not about the name: `busy` that a cap refused it,
 * `verify_failed` that the bot check failed, `verify_unavailable` that it could not be run.
 */
export const syncRefusalSchema = z.object({
  refusal: z.enum(["busy", "verify_failed", "verify_unavailable"]),
});

export type SyncRefusal = z.infer<typeof syncRefusalSchema>["refusal"];

/** Whether a sync waits in the queue or runs. */
export function isSyncActive({ state }: Pick<SyncStatus, "state">): boolean {
  return state === "checking" || state === "running";
}
