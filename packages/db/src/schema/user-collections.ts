import { integer, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { bggUsers } from "./bgg-users.ts";
import { collectionSource } from "./enums.ts";

/**
 * The stored collection of a user. A sync adds games to it as each batch lands, and its last
 * batch removes what BGG no longer lists.
 */
export const userCollections = pgTable("user_collections", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => bggUsers.id, { onDelete: "cascade" }),
  /** When a sync last finished, or null while the first one is still storing games. */
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  /**
   * The version of the stored items' shape the last finished sync wrote (`COLLECTION_DATA_VERSION`
   * in `@meeplewall/collection-sync`). An older one is synced again at the next visit.
   */
  dataVersion: integer("data_version").notNull().default(1),
  source: collectionSource("source").notNull(),
  /** How many base games it holds. */
  itemCount: integer("item_count").notNull(),
});

export type UserCollection = typeof userCollections.$inferSelect;
