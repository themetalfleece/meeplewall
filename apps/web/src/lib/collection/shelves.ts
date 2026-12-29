import {
  COLLECTION_SHELVES,
  type CollectionShelf,
  firstShelfOf,
  type ShelfFlags,
} from "@meeplewall/db/shelves";

/** The shelf a collection shows without a `shelf` query. */
export const MAIN_SHELF: CollectionShelf = "owned";

interface ShelfDetails {
  /** The `shelf` query value. */
  slug: string;
  label: string;
}

const SHELF_DETAILS: Record<CollectionShelf, ShelfDetails> = {
  owned: { slug: "owned", label: "Owned" },
  preordered: { slug: "preordered", label: "Pre-ordered" },
  wishlist: { slug: "wishlist", label: "Wishlist" },
  wantToBuy: { slug: "want-to-buy", label: "Want to buy" },
  wantToPlay: { slug: "want-to-play", label: "Want to play" },
  wantInTrade: { slug: "want-in-trade", label: "Want in trade" },
  forTrade: { slug: "for-trade", label: "For trade" },
  previouslyOwned: { slug: "previously-owned", label: "Previously owned" },
};

export function shelfLabel(shelf: CollectionShelf): string {
  return SHELF_DETAILS[shelf].label;
}

/** The value a `shelf` query gives `shelf`, such as `want-to-buy`. */
export function shelfSlug(shelf: CollectionShelf): string {
  return SHELF_DETAILS[shelf].slug;
}

/** The shelf a `shelf` query value names, or null when it names none. */
export function shelfFromSlug(slug: string): CollectionShelf | null {
  const shelf = COLLECTION_SHELVES.find(
    (candidate) => SHELF_DETAILS[candidate].slug === slug
  );

  return shelf ?? null;
}

/**
 * The shelf whose colour a game's title card and spine take in a collection: the first of the
 * chosen `shelves` it sits on, in shelf order, or of all of them while none is chosen. Null for a
 * game on none of them, such as a context entry.
 */
export function chosenShelfOf({
  card,
  shelves,
}: {
  card: { flags: ShelfFlags };
  shelves: readonly CollectionShelf[];
}): CollectionShelf | null {
  if (shelves.length === 0) {
    return firstShelfOf(card.flags);
  }
  const shelf = COLLECTION_SHELVES.find(
    (candidate) => shelves.includes(candidate) && card.flags[candidate]
  );

  return shelf ?? null;
}
