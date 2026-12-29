import {
  index,
  pgTable,
  // biome-ignore lint/suspicious/noDeprecatedImports: only the variadic overload is deprecated, and this file calls the `{ columns }` form.
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { timestampDefaultNow } from "./timestamps.ts";

/**
 * A never-synced username queued from one IP, for the per-IP cap. The IP is kept only as a keyed
 * hash, and rows over an hour old are deleted.
 */
export const ipSyncRequests = pgTable(
  "ip_sync_requests",
  {
    /** HMAC of the client IP (an IPv6 address by its /64), hex. Never the address. */
    ipHash: text("ip_hash").notNull(),
    /** Lower-cased. */
    username: text("username").notNull(),
    requestedAt: timestampDefaultNow("requested_at"),
  },
  (table) => [
    primaryKey({ columns: [table.ipHash, table.username] }),
    index("ip_sync_requests_requested_at_index").on(table.requestedAt),
  ]
);
