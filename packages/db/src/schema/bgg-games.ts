import { type SQL, sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
} from "drizzle-orm/pg-core";
import { bggGameType } from "./enums.ts";
import {
  BOX_SIZE_SOURCES,
  PACKAGE_SHAPE_SOURCES,
  PACKAGE_SHAPES,
  packageShapeParamsColumn,
} from "./package-shape.ts";
import { playerCountPollColumn } from "./player-count-poll.ts";
import { optionalTimestamp, timestampDefaultNow } from "./timestamps.ts";

/** A designer, artist, publisher or family, with BGG's id and name for them. */
export type GameCredit = { id: number; name: string };

/**
 * The values a text column may hold, as a `CHECK` list. The constants are ours, never input, so
 * they are written into the DDL as literals.
 */
function oneOf(values: readonly string[]): SQL {
  return sql.raw(values.map((value) => `'${value}'`).join(", "));
}

/** BGG game data, base games and expansions alike, keyed by the BGG game id. */
export const bggGames = pgTable(
  "bgg_games",
  {
    id: integer("id").primaryKey(),
    /** BGG's `thing` type, which is the truth: a collection request only says where to look. */
    type: bggGameType("type").notNull().default("base_game"),
    name: text("name").notNull(),
    year: integer("year"),
    description: text("description"),
    minPlayers: integer("min_players"),
    maxPlayers: integer("max_players"),
    minPlayTime: integer("min_play_time"),
    maxPlayTime: integer("max_play_time"),
    weight: doublePrecision("weight"),
    averageRating: doublePrecision("average_rating"),
    ratingCount: integer("rating_count"),
    /** The overall board game rank, or null when BGG ranks it nowhere ("Not Ranked"). */
    rank: integer("rank"),
    categories: jsonb("categories").$type<string[]>().notNull().default([]),
    /** In BGG's order, as are the artists and publishers. */
    designers: jsonb("designers").$type<GameCredit[]>().notNull().default([]),
    artists: jsonb("artists").$type<GameCredit[]>().notNull().default([]),
    publishers: jsonb("publishers").$type<GameCredit[]>().notNull().default([]),
    /**
     * The player counts whose Best votes beat both their Recommended and Not Recommended votes,
     * or null when nobody voted.
     */
    bestPlayerCounts: integer("best_player_counts").array(),
    /** BGG's own wording, such as "Best with 3–4 players", or null when BGG gives none. */
    bestPlayersSummary: text("best_players_summary"),
    playerCountPoll: playerCountPollColumn("player_count_poll"),
    imageUrlRaw: text("image_url_raw"),
    thumbUrlRaw: text("thumb_url_raw"),
    /**
     * When the image processor spent its retries on the cover of `imageUrlRaw`, or null while it
     * has not. A stored cover or a changed `imageUrlRaw` clears it.
     */
    coverGaveUpAt: optionalTimestamp("cover_gave_up_at"),
    /**
     * BGG's families in BGG's order, such as "Containers: Tin/Metal Box", or null for a game not fetched
     * since families were stored.
     */
    families: jsonb("families").$type<GameCredit[]>(),
    /** Null for a game not fetched since shapes were stored, which is drawn as a box. */
    packageShape: text("package_shape", { enum: PACKAGE_SHAPES }),
    packageShapeParams: packageShapeParamsColumn("package_shape_params"),
    /** A sync rewrites the shape unless this is `manual`. */
    packageShapeSource: text("package_shape_source", {
      enum: PACKAGE_SHAPE_SOURCES,
    }),
    /** The front face upright: the width is the shorter front edge, the height the longer. */
    boxWidthMm: doublePrecision("box_width_mm"),
    /** The thickness, front to back. */
    boxDepthMm: doublePrecision("box_depth_mm"),
    boxHeightMm: doublePrecision("box_height_mm"),
    /**
     * A sync or the estimate recompute rewrites the size unless this is `manual`. Null for a game
     * the recompute has not reached since sources were stored.
     */
    boxSizeSource: text("box_size_source", { enum: BOX_SIZE_SOURCES }),
    /**
     * The version of the stored data's shape the last fetch wrote (`GAME_DATA_VERSION` in
     * `@meeplewall/collection-sync`). An older one is refetched in the background.
     */
    dataVersion: integer("data_version").notNull().default(1),
    createdAt: timestampDefaultNow("created_at"),
    updatedAt: timestampDefaultNow("updated_at"),
  },
  (table) => [
    index("bgg_games_type_index").on(table.type),
    // Shape and size are corrected by hand in SQL, so the database refuses a misspelt value.
    check(
      "bgg_games_package_shape_check",
      sql`${table.packageShape} in (${oneOf(PACKAGE_SHAPES)})`
    ),
    check(
      "bgg_games_package_shape_source_check",
      sql`${table.packageShapeSource} in (${oneOf(PACKAGE_SHAPE_SOURCES)})`
    ),
    check(
      "bgg_games_box_size_source_check",
      sql`${table.boxSizeSource} in (${oneOf(BOX_SIZE_SOURCES)})`
    ),
    // A box drawn from a side of zero or less is no box, so a mistyped correction fails.
    check("bgg_games_box_width_mm_check", sql`${table.boxWidthMm} > 0`),
    check("bgg_games_box_height_mm_check", sql`${table.boxHeightMm} > 0`),
    check("bgg_games_box_depth_mm_check", sql`${table.boxDepthMm} > 0`),
  ]
);

export type BggGame = typeof bggGames.$inferSelect;
export type NewBggGame = typeof bggGames.$inferInsert;
