import { describe, expect, it } from "vitest";
import { CollectionSelection } from "./collection-selection";
import {
  type CollectionQuery,
  type CollectionRecord,
  DEFAULT_COLLECTION_QUERY,
  selectCollectionEntries,
} from "./collection-state";

function record(
  overrides: Pick<CollectionRecord, "bggId" | "name"> &
    Partial<CollectionRecord>
): CollectionRecord {
  return {
    isExpansion: false,
    year: null,
    averageRating: null,
    userRating: null,
    weight: null,
    minPlayers: null,
    maxPlayers: null,
    bestPlayerCounts: null,
    tagIds: [],
    minPlayTime: null,
    maxPlayTime: null,
    baseGameIds: [],
    flags: {
      owned: true,
      preordered: false,
      wishlist: false,
      wantToBuy: false,
      wantToPlay: false,
      wantInTrade: false,
      forTrade: false,
      previouslyOwned: false,
    },
    ...overrides,
  };
}

const RECORDS = [
  record({ bggId: 1, name: "Azul", weight: 3 }),
  record({ bggId: 2, name: "Brass", weight: 1 }),
  record({
    bggId: 3,
    name: "Brass: Extra",
    isExpansion: true,
    baseGameIds: [2],
    flags: {
      ...record({ bggId: 0, name: "" }).flags,
      owned: false,
      wishlist: true,
    },
  }),
];
const TAGS: [] = [];

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

describe("CollectionSelection", () => {
  it("shows what selectCollectionEntries does, state after state", () => {
    const selection = new CollectionSelection();
    for (const state of [
      query(),
      query({ sort: "weight" }),
      query({ shelves: ["owned", "wishlist"] }),
      query({ search: "azul" }),
      query(),
    ]) {
      const asked = { records: RECORDS, tags: TAGS, query: state };

      expect(selection.select(asked)).toEqual(selectCollectionEntries(asked));
    }
  });

  it("selects one state once, for its count and its list", () => {
    const selection = new CollectionSelection();
    const asked = { records: RECORDS, tags: TAGS, query: query() };

    expect(selection.select(asked)).toBe(selection.select({ ...asked }));
  });

  it("keeps the entry of a game a new state shows alike, and makes a new one where its expansions change", () => {
    const selection = new CollectionSelection();
    const select = (state: CollectionQuery) =>
      new Map(
        selection
          .select({ records: RECORDS, tags: TAGS, query: state })
          .map((entry) => [entry.record.name, entry])
      );
    const byName = select(query());
    const byWeight = select(query({ sort: "weight" }));
    const withWishlist = select(query({ shelves: ["owned", "wishlist"] }));

    expect(byWeight.get("Azul")).toBe(byName.get("Azul"));
    expect(byWeight.get("Brass")).toBe(byName.get("Brass"));
    expect(withWishlist.get("Azul")).toBe(byName.get("Azul"));
    expect(withWishlist.get("Brass")).not.toBe(byName.get("Brass"));
  });
});
