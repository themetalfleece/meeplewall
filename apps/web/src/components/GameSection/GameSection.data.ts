import type { CollectionShelf } from "@meeplewall/db/shelves";
import type { CollectionQuery } from "@/lib/collection/collection-state";
import type {
  CollectionExpansion,
  CollectionGame,
} from "@/lib/collection/collections";
import { chosenShelfOf } from "@/lib/collection/shelves";

/** The ids of the base games the owner has, for an expansion in their collection; else none. */
export function ownedBaseGameIds(
  expansion: Pick<CollectionExpansion, "baseGames"> | null
): number[] {
  if (expansion === null) {
    return [];
  }

  return expansion.baseGames.map((baseGame) => baseGame.bggId);
}

/**
 * The shelf whose colour the game's title card takes within a collection, as the views colour it.
 * A base game takes the first shelf it sits on among those of the state it is placed in: none,
 * so coral, for a context entry, and its own shelf when it is placed on that shelf alone. An
 * expansion, placed in no order, takes the first of the `opened` state's shelves it sits on, else
 * its first shelf. Null, for coral, for a game not in the collection.
 */
export function cardShelfOf({
  game,
  expansion,
  opened,
}: {
  game: Pick<CollectionGame, "flags" | "query"> | null;
  expansion: Pick<CollectionExpansion, "firstShelf" | "flags"> | null;
  opened: Pick<CollectionQuery, "shelves">;
}): CollectionShelf | null {
  if (expansion !== null) {
    const chosen = chosenShelfOf({ card: expansion, shelves: opened.shelves });
    if (chosen !== null) {
      return chosen;
    }

    return expansion.firstShelf;
  }
  if (game !== null) {
    return chosenShelfOf({ card: game, shelves: game.query.shelves });
  }

  return null;
}

/**
 * The collection state the game's links within the collection carry: the one its position was
 * counted in for a base game of the collection, else the one it was opened with.
 */
export function collectionLinkQuery({
  game,
  opened,
}: {
  game: Pick<CollectionGame, "query"> | null;
  opened: CollectionQuery;
}): CollectionQuery {
  if (game === null) {
    return opened;
  }

  return game.query;
}
