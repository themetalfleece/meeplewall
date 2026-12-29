import {
  index,
  integer,
  pgTable,
  // biome-ignore lint/suspicious/noDeprecatedImports: only the variadic overload is deprecated, and this file calls the `{ columns }` form.
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { bggGames } from "./bgg-games.ts";

/**
 * A tag as BGG names it: one of its categories, such as "Nautical", or of its mechanics, such as
 * "Cooperative Game", keyed by BGG's id, which the two kinds never share. A few names, such as
 * "Memory", are in both kinds, so two rows can share one: read tags through `mergedTags`.
 */
export const bggTags = pgTable("bgg_tags", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
});

/** The tags of each stored game, its categories before its mechanics. A refetch replaces a game's rows. */
export const bggGameTags = pgTable(
  "bgg_game_tags",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => bggGames.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => bggTags.id),
    /** Its zero-based place among the game's tags. */
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.gameId, table.tagId] }),
    // Finds the games that have one tag.
    index("bgg_game_tags_tag_id_index").on(table.tagId),
  ]
);

export type BggTag = typeof bggTags.$inferSelect;
