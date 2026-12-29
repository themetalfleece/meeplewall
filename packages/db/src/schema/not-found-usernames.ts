import { pgTable, text } from "drizzle-orm/pg-core";
import { timestampDefaultNow } from "./timestamps.ts";

/**
 * A username BGG said it does not know, kept for an hour so a reload answers 404 without asking
 * BGG again. Holds the lower-cased name and nothing else about it.
 */
export const notFoundUsernames = pgTable("not_found_usernames", {
  username: text("username").primaryKey(),
  recordedAt: timestampDefaultNow("recorded_at"),
});
