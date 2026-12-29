import { integer, pgTable } from "drizzle-orm/pg-core";
import { bggGames } from "./bgg-games.ts";

/**
 * The games whose size the box size recompute changed and whose pages it has not re-rendered
 * yet. Written in the same transaction as the size, so a failed re-render or a crash before it
 * leaves the game here for the next attempt.
 */
export const boxSizeRevalidations = pgTable("box_size_revalidations", {
  bggGameId: integer("bgg_game_id")
    .primaryKey()
    .references(() => bggGames.id, { onDelete: "cascade" }),
});
