import { sql } from "drizzle-orm";
import {
  customType,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { bggUsers } from "./bgg-users.ts";
import {
  collectionSyncFailure,
  collectionSyncStatus,
  refreshSource,
} from "./enums.ts";
import { optionalTimestamp, timestampDefaultNow } from "./timestamps.ts";

/** One entry of a fetched collection: a game id with the user's own flags and rating. */
export const fetchedItemSchema = z.object({
  bggGameId: z.number().int().positive(),
  owned: z.boolean(),
  previouslyOwned: z.boolean(),
  forTrade: z.boolean(),
  wantInTrade: z.boolean(),
  wantToPlay: z.boolean(),
  wantToBuy: z.boolean(),
  wishlist: z.boolean(),
  wishlistPriority: z.number().int().min(1).max(5).nullable(),
  preordered: z.boolean(),
  userRating: z.number().nullable(),
});

export type FetchedItem = z.output<typeof fetchedItemSchema>;

const fetchedItemsSchema = z.array(fetchedItemSchema);

/** A jsonb list of `FetchedItem`, checked against its schema on every write and read. */
const fetchedItemsColumn = customType<{
  data: FetchedItem[];
  driverData: unknown;
}>({
  dataType() {
    return "jsonb";
  },
  toDriver(items) {
    return JSON.stringify(fetchedItemsSchema.parse(items));
  },
  fromDriver(stored) {
    return fetchedItemsSchema.parse(stored);
  },
});

/**
 * One sync of a user's collection, and the sync log. The row is created with its collection job,
 * so the one-a-minute throttle reads it, and the page that asked polls it. A sync is one
 * collection job, then the `thing` batches it waits on; `running` covers all of it.
 */
export const collectionSyncs = pgTable(
  "collection_syncs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => bggUsers.id, { onDelete: "cascade" }),
    status: collectionSyncStatus("status").notNull().default("running"),
    source: refreshSource("source").notNull().default("api"),
    /** The graphile-worker priority its jobs run at, lower first. */
    priority: integer("priority").notNull().default(0),
    /** Set with `status` failed; the public reason the page reads. */
    failureReason: collectionSyncFailure("failure_reason"),
    /** What went wrong, for the logs and the operator. Never shown to a visitor. */
    error: text("error"),
    /** When the sync was asked for, which the throttle counts from. */
    queuedAt: timestampDefaultNow("queued_at"),
    /** When its collection job first ran, or null while it waits in the queue. */
    startedAt: optionalTimestamp("started_at"),
    finishedAt: optionalTimestamp("finished_at"),
    /**
     * When BGG was first asked for a collection it answered it was still building, or null when
     * it gave the collection at once. It stays set after BGG gives the collection.
     */
    bggBuildingSince: optionalTimestamp("bgg_building_since"),
    /** The collection as BGG listed it, from its fetch until the sync ends; null before and after. */
    fetchedItems: fetchedItemsColumn("fetched_items"),
    /** The `thing` job keys whose games the sync still waits on, its own or another sync's. */
    awaitedBatchKeys: text("awaited_batch_keys")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** How many games BGG listed, or null before the collection is fetched. */
    expectedCount: integer("expected_count"),
    /** How many of those no longer wait on a batch: stored, or found unknown to BGG. */
    storedCount: integer("stored_count").notNull().default(0),
  },
  (table) => [
    // At most one running sync per user, so concurrent first visits share it.
    uniqueIndex("collection_syncs_running_unique")
      .on(table.userId)
      .where(sql`${table.status} = 'running'`),
    // Finds a user's latest sync (`getLatestCollectionSync`), and the rows that go with a deleted
    // user, which the partial index above cannot.
    index("collection_syncs_user_id_queued_at_id_index").on(
      table.userId,
      table.queuedAt,
      table.id
    ),
  ]
);

export type CollectionSync = typeof collectionSyncs.$inferSelect;
