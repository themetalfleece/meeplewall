import { pgTable, text } from "drizzle-orm/pg-core";
import { timestampDefaultNow } from "./timestamps.ts";

/**
 * A username removed on request, never synced again. Holds the lower-cased name and when it was removed. Rows are
 * written by hand (`docs/ops/removal.md`), and only the operator deletes one, to undo a removal.
 */
export const blockedUsernames = pgTable("blocked_usernames", {
  username: text("username").primaryKey(),
  blockedAt: timestampDefaultNow("blocked_at"),
});
