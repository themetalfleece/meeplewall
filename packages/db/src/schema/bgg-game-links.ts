import {
  index,
  integer,
  pgTable,
  // biome-ignore lint/suspicious/noDeprecatedImports: only the variadic overload is deprecated, and this file calls the `{ columns }` form.
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { bggGames } from "./bgg-games.ts";
import { bggGameLinkKind } from "./enums.ts";

/**
 * A stored game's relations to other games, as its own BGG `thing` links name them. Only
 * `game_id` references `bgg_games`: the linked game may never have been fetched, so its name is
 * kept here, and the two can be stored in either order. A refetch replaces a game's rows.
 */
export const bggGameLinks = pgTable(
  "bgg_game_links",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => bggGames.id, { onDelete: "cascade" }),
    linkedId: integer("linked_id").notNull(),
    /** The linked game's name as BGG wrote it on the stored game's link. */
    linkedName: text("linked_name").notNull(),
    kind: bggGameLinkKind("kind").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.gameId, table.linkedId, table.kind] }),
    // Finds the games that link to one game, such as the stored expansions of a base game.
    index("bgg_game_links_linked_id_kind_index").on(table.linkedId, table.kind),
  ]
);

export type BggGameLink = typeof bggGameLinks.$inferSelect;
export type NewBggGameLink = typeof bggGameLinks.$inferInsert;
