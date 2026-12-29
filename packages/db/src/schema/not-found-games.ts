import { integer, pgTable } from "drizzle-orm/pg-core";
import { notFoundGameKind } from "./enums.ts";
import { timestampDefaultNow } from "./timestamps.ts";

/**
 * A game id BGG could not give, kept for as long as its kind says, so a game page answers it
 * without asking BGG again. Holds the id, why and when, and nothing else; never kept for a stored
 * game, since storing a game deletes its mark and no mark is written for a stored id.
 */
export const notFoundGames = pgTable("not_found_games", {
  bggId: integer("bgg_id").primaryKey(),
  kind: notFoundGameKind("kind").notNull(),
  recordedAt: timestampDefaultNow("recorded_at"),
});
