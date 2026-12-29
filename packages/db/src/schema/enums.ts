import { pgEnum } from "drizzle-orm/pg-core";

/** A cover's processed sizes: at most 1024, 320 and 640 px on the long side. */
export const imageKind = pgEnum("image_kind", ["cover", "thumb", "medium"]);

/**
 * Which BGG transport a collection was fetched through. Nothing writes `geekdo` any more; it
 * stays because dropping a Postgres enum value means rebuilding the type.
 */
export const collectionSource = pgEnum("collection_source", [
  "geekdo",
  "xmlapi2",
]);

/**
 * What BGG's `thing` calls an item: a game that stands alone, or an expansion that needs one of
 * its base games.
 */
export const bggGameType = pgEnum("bgg_game_type", ["base_game", "expansion"]);

/**
 * How a linked game relates to the stored one, read off the stored game's own BGG links:
 * `expansion_for` names a base game it expands, `has_expansion` an expansion of it,
 * `reimplements` a game it reimplements, `reimplemented_by` a game that reimplements it, and
 * `integrates_with` a game it combines with.
 */
export const bggGameLinkKind = pgEnum("bgg_game_link_kind", [
  "expansion_for",
  "has_expansion",
  "reimplements",
  "reimplemented_by",
  "integrates_with",
]);

/** Who asked for a sync: `user` pressed refresh, `api` is a sync a page visit started. */
export const refreshSource = pgEnum("refresh_source", ["cron", "user", "api"]);

export const collectionSyncStatus = pgEnum("collection_sync_status", [
  "running",
  "succeeded",
  "failed",
]);

/**
 * Why a sync failed: `bgg_unavailable` when BGG errored, timed out or kept building the
 * collection; `fetch_failed` for anything else, such as an answer that did not parse or jobs
 * that are gone.
 */
export const collectionSyncFailure = pgEnum("collection_sync_failure", [
  "bgg_unavailable",
  "fetch_failed",
]);

/**
 * Why a game id is marked as one BGG could not give: `unknown` when BGG left it out of its
 * answer, `not_board_game` when BGG lists it as another kind of thing, such as an accessory, and
 * `unavailable` when BGG served it in a form that cannot be stored or its fetch spent every
 * attempt. Each kind lasts as long as `GAME_MARK_MAX_AGE_SECONDS` in `packages/collection-sync`
 * says.
 */
export const notFoundGameKind = pgEnum("not_found_game_kind", [
  "unknown",
  "not_board_game",
  "unavailable",
]);

export type ImageKind = (typeof imageKind.enumValues)[number];
export type CollectionSource = (typeof collectionSource.enumValues)[number];
export type BggGameType = (typeof bggGameType.enumValues)[number];
export type BggGameLinkKind = (typeof bggGameLinkKind.enumValues)[number];
export type RefreshSource = (typeof refreshSource.enumValues)[number];
export type CollectionSyncStatus =
  (typeof collectionSyncStatus.enumValues)[number];
export type CollectionSyncFailure =
  (typeof collectionSyncFailure.enumValues)[number];
export type NotFoundGameKind = (typeof notFoundGameKind.enumValues)[number];
