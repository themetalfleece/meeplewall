import { describe, expect, it } from "vitest";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
} from "@/lib/collection/collection-state";
import {
  collectionBackLabel,
  describePosition,
  expansionBackLinks,
} from "./CollectionNav.data";

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

describe("describePosition", () => {
  it("reads as a plain count on the main wall alone", () => {
    expect(
      describePosition({ query: query(), position: 3, itemCount: 40 })
    ).toBe("3 of 40");
  });

  it("names any other shelf", () => {
    expect(
      describePosition({
        query: query({ shelves: ["wishlist"] }),
        position: 1,
        itemCount: 12,
      })
    ).toBe("1 of 12 in Wishlist");
  });

  it("names every chosen shelf, the main wall included", () => {
    expect(
      describePosition({
        query: query({ shelves: ["owned", "wishlist"] }),
        position: 3,
        itemCount: 52,
      })
    ).toBe("3 of 52 in Owned and Wishlist");
    expect(
      describePosition({
        query: query({ shelves: ["owned", "wishlist", "forTrade"] }),
        position: 3,
        itemCount: 52,
      })
    ).toBe("3 of 52 in Owned, Wishlist, and For trade");
  });

  it("names the whole collection when no shelf is chosen", () => {
    expect(
      describePosition({
        query: query({ shelves: [] }),
        position: 3,
        itemCount: 60,
      })
    ).toBe("3 of 60 in the whole collection");
  });
});

describe("collectionBackLabel", () => {
  it("names the collection's owner", () => {
    expect(collectionBackLabel("Alice")).toBe("Back to Alice’s collection");
  });
});

describe("expansionBackLinks", () => {
  const state = query({ shelves: ["owned", "wishlist"], sort: "year" });

  it("links back to each base game the owner has, within the collection and in its state", () => {
    expect(
      expansionBackLinks({
        username: "alice",
        expansion: {
          displayName: "Alice",
          baseGames: [
            { bggId: 822, name: "Carcassonne" },
            { bggId: 13, name: "CATAN" },
          ],
        },
        query: state,
      })
    ).toEqual([
      {
        label: "Back to Carcassonne",
        href: "/u/Alice/g/822-carcassonne?shelf=owned&shelf=wishlist&sort=year",
      },
      {
        label: "Back to CATAN",
        href: "/u/Alice/g/13-catan?shelf=owned&shelf=wishlist&sort=year",
      },
    ]);
  });

  it("links back to the collection in its state when the owner has none of its base games", () => {
    expect(
      expansionBackLinks({
        username: "alice",
        expansion: { displayName: "Alice", baseGames: [] },
        query: state,
      })
    ).toEqual([
      {
        label: "Back to Alice’s collection",
        href: "/u/Alice?shelf=owned&shelf=wishlist&sort=year",
      },
    ]);
  });

  it("links back to the collection for a game that is not the owner's expansion", () => {
    expect(
      expansionBackLinks({ username: "alice", expansion: null, query: query() })
    ).toEqual([{ label: "Back to alice’s collection", href: "/u/alice" }]);
  });
});
