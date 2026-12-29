import type { ShelfFlags } from "@meeplewall/db/shelves";
import { describe, expect, it } from "vitest";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
} from "@/lib/collection/collection-state";
import type { CollectionExpansion } from "@/lib/collection/collections";
import {
  cardShelfOf,
  collectionLinkQuery,
  ownedBaseGameIds,
} from "./GameSection.data";

const NO_FLAGS: ShelfFlags = {
  owned: false,
  preordered: false,
  wishlist: false,
  wantToBuy: false,
  wantToPlay: false,
  wantInTrade: false,
  forTrade: false,
  previouslyOwned: false,
};

describe("ownedBaseGameIds", () => {
  it("lists the base games the owner has of an expansion in their collection", () => {
    expect(
      ownedBaseGameIds({
        baseGames: [
          { bggId: 13, name: "CATAN" },
          { bggId: 7, name: "Catan Junior" },
        ],
      })
    ).toEqual([13, 7]);
  });

  it("lists none for a game that is not an expansion in the collection", () => {
    expect(ownedBaseGameIds(null)).toEqual([]);
  });
});

describe("cardShelfOf", () => {
  const flags = { ...NO_FLAGS, owned: true, wishlist: true };
  const opened: Pick<CollectionQuery, "shelves"> = { shelves: ["owned"] };

  it("takes the first shelf a base game sits on among those of the state it is placed in", () => {
    expect(
      cardShelfOf({
        game: {
          flags,
          query: { ...DEFAULT_COLLECTION_QUERY, shelves: ["wishlist"] },
        },
        expansion: null,
        opened,
      })
    ).toBe("wishlist");
    expect(
      cardShelfOf({
        game: {
          flags,
          query: {
            ...DEFAULT_COLLECTION_QUERY,
            shelves: ["wishlist", "owned"],
          },
        },
        expansion: null,
        opened,
      })
    ).toBe("owned");
  });

  it("is null, for coral, for a context entry, on none of the shelves it is placed on", () => {
    expect(
      cardShelfOf({
        game: {
          flags: NO_FLAGS,
          query: { ...DEFAULT_COLLECTION_QUERY, shelves: ["owned"] },
        },
        expansion: null,
        opened,
      })
    ).toBeNull();
  });

  it("takes an expansion's first shelf among the opened ones, else its first shelf", () => {
    const expansion: Pick<CollectionExpansion, "firstShelf" | "flags"> = {
      firstShelf: "owned",
      flags: { ...NO_FLAGS, owned: true, forTrade: true },
    };

    expect(
      cardShelfOf({ game: null, expansion, opened: { shelves: ["forTrade"] } })
    ).toBe("forTrade");
    expect(
      cardShelfOf({ game: null, expansion, opened: { shelves: ["wishlist"] } })
    ).toBe("owned");
  });

  it("is null, for coral, when the game is not in the collection", () => {
    expect(cardShelfOf({ game: null, expansion: null, opened })).toBeNull();
  });
});

describe("collectionLinkQuery", () => {
  const opened = { ...DEFAULT_COLLECTION_QUERY, search: "zzz" };

  it("takes the state a base game of the collection was counted in", () => {
    const counted = {
      ...DEFAULT_COLLECTION_QUERY,
      shelves: ["wishlist" as const],
    };

    expect(collectionLinkQuery({ game: { query: counted }, opened })).toBe(
      counted
    );
  });

  it("keeps the state it was opened with for any other game", () => {
    expect(collectionLinkQuery({ game: null, opened })).toBe(opened);
  });
});
