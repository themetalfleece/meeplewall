import { index, integer, pgTable, text } from "drizzle-orm/pg-core";
import { timestampDefaultNow } from "./timestamps.ts";

/**
 * One on-demand game fetch queued from one IP, for the game page's caps. Every enqueue is a row,
 * the same game again included. The IP is kept only as a keyed hash, and a row is deleted after
 * the hour once its fetch no longer waits, runs or awaits a retry.
 */
export const ipGameRequests = pgTable(
  "ip_game_requests",
  {
    /** HMAC of the client IP (an IPv6 address by its /64), hex. Never the address. */
    ipHash: text("ip_hash").notNull(),
    /** The game asked for, which is not stored when the row is written. */
    bggId: integer("bgg_id").notNull(),
    requestedAt: timestampDefaultNow("requested_at"),
  },
  (table) => [
    index("ip_game_requests_ip_hash_requested_at_index").on(
      table.ipHash,
      table.requestedAt
    ),
    index("ip_game_requests_requested_at_index").on(table.requestedAt),
  ]
);
