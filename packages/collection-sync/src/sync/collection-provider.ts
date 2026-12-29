import type { BggCollectionItem } from "@meeplewall/boardgamegeek/collection";
import type { CollectionSource } from "@meeplewall/db/schema/enums";

/** One game or expansion in a user's BGG collection, with that user's own status flags and rating. */
export type CollectedGame = BggCollectionItem;

/** Reads a user's whole collection from BGG. One implementation per BGG transport. */
export interface CollectionProvider {
  /** Recorded on the stored collection, so a row says which transport fetched it. */
  readonly transport: CollectionSource;
  /**
   * Every base game and expansion in the collection, one entry per game, or null when BGG has no
   * user with that name. Throws `BggStillBuildingError` while BGG builds the collection, so the
   * sync can ask again later.
   */
  fetchCollection(options: {
    username: string;
  }): Promise<CollectedGame[] | null>;
}
