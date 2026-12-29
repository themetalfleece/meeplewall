import { sql } from "drizzle-orm";
import { boolean, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { optionalTimestamp, timestampDefaultNow } from "./timestamps.ts";

export const bggUsers = pgTable(
  "bgg_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** As first typed here, until `usernameConfirmed`; then as BGG spells it. */
    bggUsername: text("bgg_username").notNull(),
    /** Whether BGG has given its own spelling, so no later sync asks for it again. */
    usernameConfirmed: boolean("username_confirmed").notNull().default(false),
    firstSeenAt: timestampDefaultNow("first_seen_at"),
    lastSyncedAt: optionalTimestamp("last_synced_at"),
    /**
     * When a browser last showed the collection, written at most once a day. Null counts as the
     * first successful sync for retention.
     */
    lastViewedAt: optionalTimestamp("last_viewed_at"),
  },
  // BGG usernames are case-insensitive, so `/u/Alice` and `/u/alice` are one user.
  (table) => [
    uniqueIndex("bgg_users_bgg_username_unique").on(
      sql`lower(${table.bggUsername})`
    ),
  ]
);

export type BggUser = typeof bggUsers.$inferSelect;
