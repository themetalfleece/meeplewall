import { describe, expect, it } from "vitest";
import type { CollectionBox } from "@/lib/collection/collection-box";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
  WEIGHT_SCALE,
} from "@/lib/collection/collection-state";
import type { BaseGameCard, ExpansionCard } from "@/lib/collection/collections";
import {
  collectionAddress,
  describeGameCount,
  describeRange,
  emptyStateOf,
  filtersToggleLabel,
  formatScaleValue,
  hasSortOrFilter,
  isPlainClick,
  isShelfListed,
  knownPicks,
  parseStoredView,
  playersFromValue,
  playersValue,
  pressTag,
  rangeFilter,
  reversedDirection,
  sliderRange,
  sortFromValue,
  toggleShelf,
  withSort,
  withStoredView,
} from "./CollectionBrowser.data";
import type { RailShelf } from "./CollectionBrowser.types";

const NO_FLAGS = {
  owned: false,
  preordered: false,
  wishlist: false,
  wantToBuy: false,
  wantToPlay: false,
  wantInTrade: false,
  forTrade: false,
  previouslyOwned: false,
};

/** A box no test reads: a family box with its title card. */
const BOX: CollectionBox = {
  front: { kind: "card" },
  model: {
    shape: { kind: "box" },
    size: { width: 265, height: 265, depth: 70 },
    coverAspect: undefined,
    sideColor: "#2a2a2e",
    edgeColor: "#1a1a1d",
  },
  frontWidthMm: 265,
  frontHeightMm: 265,
  spineWidthMm: 70,
  spineHeightMm: 265,
};

function card(overrides: Partial<BaseGameCard> = {}): BaseGameCard {
  return {
    bggId: 1,
    name: "Game",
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
    flags: NO_FLAGS,
    baseGameIds: [],
    badges: [],
    isExpansion: false,
    box: BOX,
    ...overrides,
  };
}

function expansion(overrides: Partial<ExpansionCard> = {}): ExpansionCard {
  return {
    bggId: 1,
    name: "Game",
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
    flags: NO_FLAGS,
    baseGameIds: [],
    badges: [],
    isExpansion: true,
    box: null,
    ...overrides,
  };
}

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

describe("describeGameCount", () => {
  it.each([
    [0, "0 games"],
    [1, "1 game"],
    [2, "2 games"],
    [42, "42 games"],
    [1284, "1,284 games"],
  ])("describes %i as %s", (count, text) => {
    expect(describeGameCount(count)).toBe(text);
  });
});

describe("toggleShelf", () => {
  it("adds a checked shelf in shelf order", () => {
    expect(
      toggleShelf({
        shelves: ["owned", "forTrade"],
        shelf: "wishlist",
        checked: true,
      })
    ).toEqual(["owned", "wishlist", "forTrade"]);
  });

  it("removes an unchecked shelf while another stays", () => {
    expect(
      toggleShelf({
        shelves: ["owned", "wishlist"],
        shelf: "owned",
        checked: false,
      })
    ).toEqual(["wishlist"]);
  });

  it("leaves no shelf once the last is unchecked", () => {
    expect(
      toggleShelf({ shelves: ["wishlist"], shelf: "wishlist", checked: false })
    ).toEqual([]);
  });
});

describe("emptyStateOf", () => {
  const items = [
    card({ bggId: 1, name: "Azul", flags: { ...NO_FLAGS, owned: true } }),
    card({ bggId: 2, name: "Brass", flags: { ...NO_FLAGS, wishlist: true } }),
  ];

  it("is null while a game shows", () => {
    expect(emptyStateOf({ items, query: query(), shownCount: 1 })).toBeNull();
  });

  it("says the chosen shelves are empty when no game is on them", () => {
    expect(
      emptyStateOf({
        items,
        query: query({ shelves: ["forTrade"] }),
        shownCount: 0,
      })
    ).toBe("shelves");
  });

  it("says the filters leave nothing when games are on the shelves", () => {
    expect(
      emptyStateOf({ items, query: query({ search: "zzz" }), shownCount: 0 })
    ).toBe("filters");
  });

  it("says the shelves are empty, over the filters, when both leave nothing", () => {
    expect(
      emptyStateOf({
        items,
        query: query({ shelves: ["forTrade"], search: "zzz" }),
        shownCount: 0,
      })
    ).toBe("shelves");
  });

  it("counts a context entry as a game on the shelves", () => {
    const withExpansion = [
      card({ bggId: 1, name: "Azul", flags: { ...NO_FLAGS, owned: true } }),
      expansion({
        bggId: 9,
        name: "Azul: Joker",
        baseGameIds: [1],
        flags: { ...NO_FLAGS, wishlist: true },
      }),
    ];

    expect(
      emptyStateOf({
        items: withExpansion,
        query: query({ shelves: ["wishlist"], search: "zzz" }),
        shownCount: 0,
      })
    ).toBe("filters");
  });
});

describe("sortFromValue", () => {
  it("reads each sort the select lists", () => {
    expect(sortFromValue("my-rating")).toBe("my-rating");
  });

  it("reads nothing else", () => {
    expect(sortFromValue("price")).toBeNull();
  });
});

describe("withSort", () => {
  it("takes the picked sort's own direction", () => {
    expect(
      withSort({ query: query({ direction: "desc" }), sort: "year" })
    ).toMatchObject({ sort: "year", direction: "asc" });
    expect(withSort({ query: query(), sort: "rating" })).toMatchObject({
      sort: "rating",
      direction: "desc",
    });
  });
});

describe("reversedDirection", () => {
  it("turns each direction to the other", () => {
    expect(reversedDirection({ direction: "asc" })).toBe("desc");
    expect(reversedDirection({ direction: "desc" })).toBe("asc");
  });
});

describe("playersFromValue", () => {
  it.each([
    ["1", 1],
    ["9", 9],
    ["10", 10],
  ])("reads %s as %i", (value, players) => {
    expect(playersFromValue(value)).toBe(players);
  });

  it.each(["", "0", "11", "2.5"])("reads %j as any", (value) => {
    expect(playersFromValue(value)).toBeNull();
  });
});

describe("playersValue", () => {
  it("writes a count, or any for none", () => {
    expect(playersValue(4)).toBe("4");
    expect(playersValue(null)).toBe("");
  });
});

describe("rangeFilter", () => {
  it("sets no filter for the whole scale", () => {
    expect(
      rangeFilter({ range: { min: 1, max: 5 }, scale: WEIGHT_SCALE })
    ).toBeNull();
  });

  it.each([[{ min: 1.5, max: 5 }], [{ min: 1, max: 4.5 }]])(
    "sets a filter for any narrower range, %o",
    (range) => {
      expect(rangeFilter({ range, scale: WEIGHT_SCALE })).toEqual(range);
    }
  );
});

describe("sliderRange", () => {
  it("puts the thumbs at the scale's ends for no filter", () => {
    expect(sliderRange({ filter: null, scale: WEIGHT_SCALE })).toEqual({
      min: 1,
      max: 5,
    });
  });

  it("puts the thumbs on the filter's ends", () => {
    expect(
      sliderRange({ filter: { min: 2, max: 3.5 }, scale: WEIGHT_SCALE })
    ).toEqual({ min: 2, max: 3.5 });
  });
});

describe("describeRange", () => {
  it("reads any for no filter", () => {
    expect(describeRange(null)).toBe("Any");
  });

  it("reads a range from its low to its high end", () => {
    expect(describeRange({ min: 1.5, max: 3 })).toBe("1.5 to 3");
  });
});

describe("formatScaleValue", () => {
  it("writes whole and half steps", () => {
    expect(formatScaleValue(3)).toBe("3");
    expect(formatScaleValue(7.5)).toBe("7.5");
  });
});

describe("hasSortOrFilter", () => {
  it("is false for the defaults, and for a search, which sits outside", () => {
    expect(hasSortOrFilter(query())).toBe(false);
    expect(hasSortOrFilter(query({ search: "cat" }))).toBe(false);
  });

  it.each<[string, Partial<CollectionQuery>]>([
    ["a sort", { sort: "year" }],
    ["a turned direction", { direction: "desc" }],
    ["players", { players: 3 }],
    ["a weight", { weight: { min: 2, max: 3 } }],
    ["a rating", { rating: 6 }],
  ])("is true for %s", (_label, overrides) => {
    expect(hasSortOrFilter(query(overrides))).toBe(true);
  });

  it("is false for a sort in its own direction", () => {
    expect(hasSortOrFilter(query({ sort: "name", direction: "asc" }))).toBe(
      false
    );
  });
});

describe("isPlainClick", () => {
  const plain = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
  };

  it("is true for a plain left click", () => {
    expect(isPlainClick(plain)).toBe(true);
  });

  it.each([
    ["the middle button", { button: 1 }],
    ["Command", { metaKey: true }],
    ["Control", { ctrlKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
  ])("is false with %s, which opens the link where asked", (_label, change) => {
    expect(isPlainClick({ ...plain, ...change })).toBe(false);
  });
});

describe("collectionAddress", () => {
  it("writes the path, the plain query and the hash", () => {
    expect(
      collectionAddress({
        pathname: "/u/alice",
        query: query({ shelves: ["owned", "wishlist"], search: "cat" }),
        hash: "#games",
      })
    ).toBe("/u/alice?shelf=owned&shelf=wishlist&q=cat#games");
  });

  it("writes the bare path for the defaults", () => {
    expect(
      collectionAddress({ pathname: "/u/alice", query: query(), hash: "" })
    ).toBe("/u/alice");
  });
});

describe("parseStoredView", () => {
  it("reads each view the page knows", () => {
    expect(parseStoredView("column")).toBe("column");
    expect(parseStoredView("grid")).toBe("grid");
    expect(parseStoredView("spine")).toBe("spine");
  });

  it("reads nothing from no value, junk or another key's shape", () => {
    expect(parseStoredView(null)).toBeNull();
    expect(parseStoredView("shelf")).toBeNull();
    expect(parseStoredView('"grid"')).toBeNull();
  });
});

describe("withStoredView", () => {
  it("takes the stored view for an address that names none", () => {
    expect(withStoredView({ query: query(), stored: "grid" })).toEqual(
      query({ view: "grid" })
    );
    expect(
      withStoredView({ query: query({ sort: "year" }), stored: "spine" })
    ).toEqual(query({ sort: "year", view: "spine" }));
  });

  it("keeps the view an address names, even the column, over the stored one", () => {
    expect(
      withStoredView({ query: query({ view: "spine" }), stored: "grid" })
    ).toEqual(query({ view: "spine" }));
    expect(
      withStoredView({ query: query({ view: "column" }), stored: "grid" })
    ).toEqual(query({ view: "column" }));
  });

  it("keeps the address's state where the device keeps no view", () => {
    expect(withStoredView({ query: query(), stored: null })).toEqual(query());
  });
});

describe("pressTag", () => {
  it("puts the tag in place of every other pick", () => {
    expect(pressTag({ picked: [], tagId: 2072 })).toEqual([2072]);
    expect(pressTag({ picked: [2008, 2023], tagId: 2072 })).toEqual([2072]);
  });

  it("takes a picked tag off again, keeping the others", () => {
    expect(pressTag({ picked: [2023, 2072], tagId: 2072 })).toEqual([2023]);
    expect(pressTag({ picked: [2072], tagId: 2072 })).toEqual([]);
  });
});

describe("isShelfListed", () => {
  const wishlist: RailShelf = {
    shelf: "wishlist",
    label: "Wishlist",
    count: 2,
  };

  it("lists a shelf with games, and an empty one while it is chosen", () => {
    const empty = { ...wishlist, count: 0 };

    expect(isShelfListed({ shelf: wishlist, chosen: [] })).toBe(true);
    expect(isShelfListed({ shelf: empty, chosen: ["owned"] })).toBe(false);
    expect(isShelfListed({ shelf: empty, chosen: ["wishlist"] })).toBe(true);
  });

  it("lists owned and the chosen ones while no count is known", () => {
    const unknown = { ...wishlist, count: null };
    const owned: RailShelf = { shelf: "owned", label: "Owned", count: null };

    expect(isShelfListed({ shelf: owned, chosen: [] })).toBe(true);
    expect(isShelfListed({ shelf: unknown, chosen: [] })).toBe(false);
    expect(isShelfListed({ shelf: unknown, chosen: ["wishlist"] })).toBe(true);
  });
});

describe("knownPicks", () => {
  const tags = [{ id: 2072, name: "Dice Rolling", count: 2 }];

  it("leaves out a picked id the collection has no tag for, which filters nothing", () => {
    expect(knownPicks({ picked: [2072, 99_999], tags })).toEqual([2072]);
  });

  it("keeps every id while the tags are not known", () => {
    expect(knownPicks({ picked: [99_999], tags: null })).toEqual([99_999]);
  });
});

describe("filtersToggleLabel", () => {
  it("counts each filter that is set and each picked tag, and no sort or search", () => {
    expect(filtersToggleLabel(query({ sort: "year", search: "cat" }))).toBe(
      "Sort and filter"
    );
    expect(
      filtersToggleLabel(
        query({
          players: 4,
          optimalPlayers: 3,
          playTime: "30-60",
          weight: { min: 2, max: 3 },
          rating: 7,
          tags: [2023, 2072],
        })
      )
    ).toBe("Sort and filter (7)");
  });
});
