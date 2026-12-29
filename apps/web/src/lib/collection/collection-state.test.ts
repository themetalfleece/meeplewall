import type { CollectionShelf, ShelfFlags } from "@meeplewall/db/shelves";
import { describe, expect, it } from "vitest";
import {
  baseGamesOf,
  type CollectionQuery,
  type CollectionRecord,
  collectionQueryString,
  countShelves,
  countTags,
  DEFAULT_COLLECTION_QUERY,
  hasSearchOrFilter,
  hasShelvedBaseGame,
  isCollectionIndexable,
  locateCollectionGame,
  ownerExpansionsOf,
  parseCollectionQuery,
  RATING_MINIMUMS,
  selectCollectionEntries,
  shownView,
  withoutSearchOrFilter,
} from "./collection-state";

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

/** A base game on `shelves`, with every value it can be sorted or filtered by unset. */
function base(
  bggId: number,
  name: string,
  {
    shelves = ["owned"],
    ...values
  }: Partial<Omit<CollectionRecord, "bggId" | "name" | "flags">> & {
    shelves?: CollectionShelf[];
  } = {}
): CollectionRecord {
  const flags = { ...NO_FLAGS };
  for (const shelf of shelves) {
    flags[shelf] = true;
  }

  return {
    bggId,
    name,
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
    ...values,
    flags,
  };
}

/** An expansion on `shelves` for the base games `baseGameIds`. */
function expansion(
  bggId: number,
  name: string,
  {
    shelves = ["owned"],
    baseGameIds,
  }: { shelves?: CollectionShelf[]; baseGameIds: number[] }
): CollectionRecord {
  return { ...base(bggId, name, { shelves, baseGameIds }), isExpansion: true };
}

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

function parse(search: string): CollectionQuery {
  return parseCollectionQuery(new URLSearchParams(search));
}

function names(
  records: CollectionRecord[],
  state: Partial<CollectionQuery> = {}
): string[] {
  return selectCollectionEntries({
    tags: [],
    records,
    query: query(state),
  }).map((entry) => entry.record.name);
}

describe("parseCollectionQuery", () => {
  it("opens owned alone, by name ascending, unfiltered, in the column, from a bare address", () => {
    expect(parse("")).toEqual({
      shelves: ["owned"],
      search: "",
      sort: "name",
      direction: "asc",
      players: null,
      optimalPlayers: null,
      playTime: null,
      tags: [],
      weight: null,
      rating: null,
      view: null,
    });
  });

  it("reads a bare address as naming no view, and the shown view as the column", () => {
    expect(parse("").view).toBeNull();
    expect(shownView(parse(""))).toBe("column");
    expect(shownView(parse("view=wall"))).toBe("column");
    expect(shownView(parse("view=spine"))).toBe("spine");
  });

  it("reads a named column as a view of its own, unlike a bare address", () => {
    expect(parse("view=column").view).toBe("column");
  });

  it("reads every part of a shared link", () => {
    expect(
      parse(
        "shelf=wishlist&shelf=owned&q=ticket+to&sort=weight&dir=asc&players=4&optimal=3&playtime=60-120&tag=2072&tag=2023&weight=1.5-3&rating=6.5&view=spine"
      )
    ).toEqual({
      shelves: ["owned", "wishlist"],
      search: "ticket to",
      sort: "weight",
      direction: "asc",
      players: 4,
      optimalPlayers: 3,
      playTime: "60-120",
      tags: [2023, 2072],
      weight: { min: 1.5, max: 3 },
      rating: 6.5,
      view: "spine",
    });
  });

  it("puts shelves in shelf order, counts a repeated shelf once and ignores unknown ones", () => {
    expect(
      parse(
        "shelf=previously-owned&shelf=wishlist&shelf=wishlist&shelf=wantToPlay&shelf=toString"
      ).shelves
    ).toEqual(["wishlist", "previouslyOwned"]);
  });

  it("keeps owned chosen when no shelf it names is known", () => {
    expect(parse("shelf=nope&shelf=").shelves).toEqual(["owned"]);
  });

  it("gives each sort its own direction when none is named", () => {
    expect(parse("sort=name").direction).toBe("asc");
    expect(parse("sort=year").direction).toBe("asc");
    expect(parse("sort=rating").direction).toBe("desc");
    expect(parse("sort=my-rating").direction).toBe("desc");
    expect(parse("sort=weight").direction).toBe("desc");
    expect(parse("sort=time").direction).toBe("asc");
  });

  it("ignores an unknown sort, direction or view", () => {
    expect(parse("sort=price&dir=up&view=wall")).toEqual(
      DEFAULT_COLLECTION_QUERY
    );
    expect(parse("sort=constructor&view=toString")).toEqual(
      DEFAULT_COLLECTION_QUERY
    );
  });

  it("reads the first of a repeated value", () => {
    expect(parse("sort=year&sort=weight&view=grid&view=spine")).toMatchObject({
      sort: "year",
      view: "grid",
    });
  });

  it("counts a blank search as none", () => {
    expect(parse("q=").search).toBe("");
    expect(parse("q=%20%20%09").search).toBe("");
  });

  it("keeps the search as typed", () => {
    expect(parse("q=Caf%C3%A9%20").search).toBe("Café ");
  });

  it.each([
    ["1", 1],
    ["9", 9],
    ["10", 10],
  ])("reads players=%s as %s", (value, players) => {
    expect(parse(`players=${value}`).players).toBe(players);
  });

  it.each(["0", "11", "-1", "2.5", "4abc", "", "1e1", "010"])(
    "ignores players=%s",
    (value) => {
      expect(parse(`players=${value}`).players).toBeNull();
    }
  );

  it("snaps a weight to the nearest half within 1 to 5", () => {
    expect(parse("weight=1.2-2.8").weight).toEqual({ min: 1, max: 3 });
    expect(parse("weight=1.25-3.74").weight).toEqual({ min: 1.5, max: 3.5 });
    expect(parse("weight=0-3").weight).toEqual({ min: 1, max: 3 });
    expect(parse("weight=2-9").weight).toEqual({ min: 2, max: 5 });
  });

  it("swaps a minimum above the maximum", () => {
    expect(parse("weight=4-2").weight).toEqual({ min: 2, max: 4 });
  });

  it("keeps a range of one step", () => {
    expect(parse("weight=3-3").weight).toEqual({ min: 3, max: 3 });
  });

  it("counts the full range, however it is written, as no filter", () => {
    expect(parse("weight=1-5").weight).toBeNull();
    expect(parse("weight=0-12").weight).toBeNull();
    expect(parse("weight=5-1").weight).toBeNull();
  });

  it.each(["3", "1.5-", "-3", "a-b", "1-2-3", "1.5_3", "", "1e1-2"])(
    "ignores weight=%s",
    (value) => {
      expect(parse(`weight=${value}`).weight).toBeNull();
    }
  );

  it.each(RATING_MINIMUMS)("reads %d as the lowest rating", (minimum) => {
    expect(parse(`rating=${minimum}`).rating).toBe(minimum);
  });

  it.each(["", "4.5", "10", "6.3", "7.0", "07", "6-10", "7+", "abc"])(
    "ignores a rating of %j, which the filter does not offer",
    (value) => {
      expect(parse(`rating=${value}`).rating).toBeNull();
    }
  );
});

describe("collectionQueryString", () => {
  it("is empty for the defaults, so the address stays the canonical one", () => {
    expect(collectionQueryString(DEFAULT_COLLECTION_QUERY)).toBe("");
  });

  it("writes each part in a fixed order, leaving defaults out", () => {
    expect(
      collectionQueryString(
        query({
          shelves: ["owned", "wantToPlay"],
          search: "café",
          sort: "rating",
          direction: "desc",
          players: 10,
          weight: { min: 1.5, max: 3 },
          rating: 6.5,
          view: "grid",
        })
      )
    ).toBe(
      "?shelf=owned&shelf=want-to-play&q=caf%C3%A9&sort=rating&players=10&weight=1.5-3&rating=6.5&view=grid"
    );
  });

  it("leaves owned alone out, and names any other set of shelves", () => {
    expect(collectionQueryString(query({ shelves: ["wishlist"] }))).toBe(
      "?shelf=wishlist"
    );
    expect(collectionQueryString(query({ shelves: ["owned"] }))).toBe("");
  });

  it("writes a direction only when it differs from the sort's own", () => {
    expect(collectionQueryString(query({ direction: "desc" }))).toBe(
      "?dir=desc"
    );
    expect(
      collectionQueryString(query({ sort: "weight", direction: "asc" }))
    ).toBe("?sort=weight&dir=asc");
    expect(
      collectionQueryString(query({ sort: "weight", direction: "desc" }))
    ).toBe("?sort=weight");
  });

  it("leaves a blank search out", () => {
    expect(collectionQueryString(query({ search: "  " }))).toBe("");
  });

  it("rewrites defaults, junk and repeats to the plain form", () => {
    expect(
      collectionQueryString(
        parse(
          "shelf=owned&shelf=owned&shelf=junk&sort=name&dir=asc&q=&weight=1-5&rating=1-10&view=wall&utm_source=x"
        )
      )
    ).toBe("");
    expect(
      collectionQueryString(parse("view=spine&shelf=wishlist&shelf=owned"))
    ).toBe("?shelf=owned&shelf=wishlist&view=spine");
  });

  it("writes a named column, so a link keeps it on a device that keeps another view", () => {
    expect(collectionQueryString(query({ view: "column" }))).toBe(
      "?view=column"
    );
    expect(collectionQueryString(parse("view=column&sort=year"))).toBe(
      "?sort=year&view=column"
    );
  });

  it("opens in exactly the state it wrote", () => {
    const state = query({
      shelves: ["preordered", "forTrade"],
      search: "Ticket to Ride: Europe & more",
      sort: "time",
      direction: "desc",
      players: 3,
      weight: { min: 2.5, max: 4 },
      rating: 7.5,
      view: "spine",
    });

    expect(parse(collectionQueryString(state))).toEqual(state);
  });
});

describe("hasSearchOrFilter", () => {
  it("is false for shelves, sort and view alone", () => {
    expect(
      hasSearchOrFilter(
        query({
          shelves: ["owned", "wishlist"],
          sort: "year",
          direction: "desc",
          view: "grid",
        })
      )
    ).toBe(false);
  });

  it("is true for a search, a player count, a weight range or a lowest rating", () => {
    expect(hasSearchOrFilter(query({ search: "a" }))).toBe(true);
    expect(hasSearchOrFilter(query({ players: 2 }))).toBe(true);
    expect(hasSearchOrFilter(query({ weight: { min: 1, max: 2 } }))).toBe(true);
    expect(hasSearchOrFilter(query({ rating: 6 }))).toBe(true);
  });

  it("is false for a blank search", () => {
    expect(hasSearchOrFilter(query({ search: " " }))).toBe(false);
  });
});

describe("withoutSearchOrFilter", () => {
  it("clears the search and every filter, keeping shelves, sort, direction and view", () => {
    expect(
      withoutSearchOrFilter(
        query({
          shelves: ["owned", "wishlist"],
          search: "cat",
          sort: "year",
          direction: "desc",
          players: 4,
          optimalPlayers: 4,
          playTime: "30-60",
          tags: [2023],
          weight: { min: 2, max: 3 },
          rating: 7,
          view: "grid",
        })
      )
    ).toEqual(
      query({
        shelves: ["owned", "wishlist"],
        sort: "year",
        direction: "desc",
        view: "grid",
      })
    );
  });
});

describe("selectCollectionEntries", () => {
  describe("shelves", () => {
    const records = [
      base(1, "Azul", { shelves: ["owned"] }),
      base(2, "Brass", { shelves: ["wishlist"] }),
      base(3, "Cascadia", { shelves: ["owned", "wantToPlay"] }),
      base(4, "Dune", { shelves: [] }),
    ];

    it("shows the owned games when no shelf is chosen", () => {
      expect(names(records, parse(""))).toEqual(["Azul", "Cascadia"]);
    });

    it("shows the games with any chosen status, each once", () => {
      expect(
        names(records, { shelves: ["owned", "wishlist", "wantToPlay"] })
      ).toEqual(["Azul", "Brass", "Cascadia"]);
      expect(names(records, { shelves: ["wishlist"] })).toEqual(["Brass"]);
    });

    it("shows nothing for a chosen shelf with no games", () => {
      expect(names(records, { shelves: ["forTrade"] })).toEqual([]);
    });
  });

  describe("expansions", () => {
    const CATAN = base(13, "CATAN", { shelves: ["owned"] });
    const CARCASSONNE = base(822, "Carcassonne", { shelves: ["owned"] });
    const DUNE = base(40, "Dune", { shelves: ["previouslyOwned"] });

    function expansionNames(
      records: CollectionRecord[],
      state: Partial<CollectionQuery> = {}
    ) {
      return selectCollectionEntries({
        tags: [],
        records,
        query: query(state),
      }).map((entry) => ({
        name: entry.record.name,
        isContext: entry.isContext,
        expansions: entry.expansions.map((listed) => listed.name),
      }));
    }

    it("lists an expansion with a chosen status under its base game, never as an entry", () => {
      const records = [
        CATAN,
        expansion(325, "Catan: Seafarers", { baseGameIds: [13] }),
      ];

      expect(expansionNames(records)).toEqual([
        { name: "CATAN", isContext: false, expansions: ["Catan: Seafarers"] },
      ]);
    });

    it("leaves out an expansion with no chosen status", () => {
      const records = [
        CATAN,
        expansion(325, "Catan: Seafarers", {
          shelves: ["wishlist"],
          baseGameIds: [13],
        }),
      ];

      expect(expansionNames(records)).toEqual([
        { name: "CATAN", isContext: false, expansions: [] },
      ]);
    });

    it("orders the expansions under a base game by name", () => {
      const records = [
        CATAN,
        expansion(3, "Catan: Seafarers", { baseGameIds: [13] }),
        expansion(2, "Catan: Cities & Knights", { baseGameIds: [13] }),
        expansion(1, "Catan: Explorers & Pirates", { baseGameIds: [13] }),
      ];

      expect(expansionNames(records)[0]?.expansions).toEqual([
        "Catan: Cities & Knights",
        "Catan: Explorers & Pirates",
        "Catan: Seafarers",
      ]);
    });

    it("lists an expansion for several base games under each of them", () => {
      const records = [
        CATAN,
        CARCASSONNE,
        expansion(5, "Crossover", { baseGameIds: [13, 822] }),
      ];

      expect(expansionNames(records)).toEqual([
        { name: "Carcassonne", isContext: false, expansions: ["Crossover"] },
        { name: "CATAN", isContext: false, expansions: ["Crossover"] },
      ]);
    });

    it("shows a base game without the chosen status as a context entry for its expansion", () => {
      const records = [
        DUNE,
        CATAN,
        expansion(7, "Dune: Immortality", {
          shelves: ["wishlist"],
          baseGameIds: [40],
        }),
      ];

      expect(expansionNames(records, { shelves: ["wishlist"] })).toEqual([
        { name: "Dune", isContext: true, expansions: ["Dune: Immortality"] },
      ]);
    });

    it("shows every base game the user has of such an expansion as a context entry", () => {
      const records = [
        DUNE,
        CATAN,
        expansion(7, "Crossover", {
          shelves: ["wishlist"],
          baseGameIds: [40, 13],
        }),
      ];

      expect(expansionNames(records, { shelves: ["wishlist"] })).toEqual([
        { name: "CATAN", isContext: true, expansions: ["Crossover"] },
        { name: "Dune", isContext: true, expansions: ["Crossover"] },
      ]);
    });

    it("makes no context entry when one of the expansion's base games is shown", () => {
      const records = [
        CATAN,
        DUNE,
        expansion(7, "Crossover", { baseGameIds: [13, 40] }),
      ];

      expect(expansionNames(records)).toEqual([
        { name: "CATAN", isContext: false, expansions: ["Crossover"] },
      ]);
    });

    it("shows nothing for an expansion when the user has none of its base games", () => {
      const records = [
        CATAN,
        expansion(9, "Orphan", { baseGameIds: [999] }),
        expansion(10, "Of an expansion", { baseGameIds: [9] }),
      ];

      expect(expansionNames(records)).toEqual([
        { name: "CATAN", isContext: false, expansions: [] },
      ]);
    });

    it("never lets an expansion bring in a base game the search or filters hide", () => {
      const records = [
        CATAN,
        DUNE,
        expansion(325, "Catan: Seafarers", { baseGameIds: [13] }),
        expansion(7, "Dune: Immortality", { baseGameIds: [40] }),
      ];

      expect(expansionNames(records, { search: "seafarers" })).toEqual([]);
      expect(
        expansionNames(records, { search: "dune", shelves: ["owned"] })
      ).toEqual([
        { name: "Dune", isContext: true, expansions: ["Dune: Immortality"] },
      ]);
      expect(expansionNames(records, { search: "catan", players: 3 })).toEqual(
        []
      );
    });
  });

  describe("search", () => {
    const records = [
      base(1, "Café International"),
      base(2, "Ticket to Ride"),
      base(3, "Pandemic"),
      base(4, "Ñandú"),
    ];

    it("keeps only names containing the text, ignoring case and accents on both sides", () => {
      expect(names(records, { search: "CAFE" })).toEqual([
        "Café International",
      ]);
      expect(names(records, { search: "nandu" })).toEqual(["Ñandú"]);
      expect(names(records, { search: "Ñan" })).toEqual(["Ñandú"]);
      expect(names(records, { search: "to r" })).toEqual(["Ticket to Ride"]);
    });

    it("matches the middle of a name", () => {
      expect(names(records, { search: "demi" })).toEqual(["Pandemic"]);
    });

    it("ignores spaces around the text", () => {
      expect(names(records, { search: " pandemic " })).toEqual(["Pandemic"]);
      expect(parse("q=%20pandemic%20").search).toBe(" pandemic ");
    });

    it("keeps every game for a blank search", () => {
      expect(names(records, { search: "   " })).toHaveLength(4);
    });

    it("leaves nothing when no name contains the text", () => {
      expect(names(records, { search: "zzz" })).toEqual([]);
    });
  });

  describe("players", () => {
    const records = [
      base(1, "Solo", { minPlayers: 1, maxPlayers: 1 }),
      base(2, "Two to four", { minPlayers: 2, maxPlayers: 4 }),
      base(3, "Party", { minPlayers: 4, maxPlayers: 12 }),
      base(4, "Exactly ten", { minPlayers: 6, maxPlayers: 10 }),
      base(5, "No maximum", { minPlayers: 2, maxPlayers: null }),
      base(6, "No minimum", { minPlayers: null, maxPlayers: 4 }),
      base(7, "Crowd", { minPlayers: 12, maxPlayers: 30 }),
    ];

    it("keeps a game whose minimum and maximum include the count", () => {
      expect(names(records, { players: 1 })).toEqual(["Solo"]);
      expect(names(records, { players: 4 })).toEqual(["Party", "Two to four"]);
      expect(names(records, { players: 2 })).toEqual(["Two to four"]);
      expect(names(records, { players: 9 })).toEqual(["Exactly ten", "Party"]);
    });

    it("keeps a game for 10 or more players when its maximum is at least 10", () => {
      expect(names(records, { players: 10 })).toEqual([
        "Crowd",
        "Exactly ten",
        "Party",
      ]);
    });

    it("leaves out a game missing either count while the filter is set", () => {
      expect(names(records, { players: 3 })).toEqual(["Two to four"]);
      expect(names(records)).toContain("No maximum");
      expect(names(records)).toContain("No minimum");
    });
  });

  describe("weight", () => {
    const records = [
      base(1, "Light", { weight: 1.2 }),
      base(2, "Medium", { weight: 2.5 }),
      base(3, "Heavy", { weight: 4.1 }),
      base(4, "Unweighted", { weight: null }),
    ];

    it("keeps the games within the range, both ends included", () => {
      expect(names(records, { weight: { min: 2.5, max: 4 } })).toEqual([
        "Medium",
      ]);
      expect(names(records, { weight: { min: 1, max: 2.5 } })).toEqual([
        "Light",
        "Medium",
      ]);
      expect(names(records, { weight: { min: 4.5, max: 5 } })).toEqual([]);
    });

    it("leaves out a game with no weight while the filter is set", () => {
      expect(names(records, { weight: { min: 1, max: 4.5 } })).toEqual([
        "Heavy",
        "Light",
        "Medium",
      ]);
      expect(names(records)).toContain("Unweighted");
    });
  });

  describe("rating", () => {
    const records = [
      base(1, "Voted down", { userRating: 6, averageRating: 8.2 }),
      base(2, "Voted up", { userRating: 9, averageRating: 5.1 }),
      base(3, "Average only", { userRating: null, averageRating: 7 }),
      base(4, "Unrated", { userRating: null, averageRating: null }),
    ];

    it("reads the owner's vote over BGG's average", () => {
      expect(names(records, { rating: 8 })).toEqual(["Voted up"]);
    });

    it("falls back to BGG's average where the owner gave no vote, the minimum included", () => {
      expect(names(records, { rating: 7 })).toEqual([
        "Average only",
        "Voted up",
      ]);
      expect(names(records, { rating: 7.5 })).toEqual(["Voted up"]);
    });

    it("leaves out a game with neither rating while the filter is set", () => {
      expect(names(records, { rating: 5 })).toEqual([
        "Average only",
        "Voted down",
        "Voted up",
      ]);
      expect(names(records)).toContain("Unrated");
    });
  });

  describe("sort", () => {
    it("orders by name ignoring case and accents, with numbers by value", () => {
      const records = [
        base(1, "catan 10"),
        base(2, "Catan 2"),
        base(3, "Éclipse"),
        base(4, "azul"),
        base(5, "Brass"),
      ];

      expect(names(records)).toEqual([
        "azul",
        "Brass",
        "Catan 2",
        "catan 10",
        "Éclipse",
      ]);
      expect(names(records, { direction: "desc" })).toEqual([
        "Éclipse",
        "catan 10",
        "Catan 2",
        "Brass",
        "azul",
      ]);
    });

    it("breaks a tie in name by BGG id, in either direction", () => {
      const records = [base(30, "Twin"), base(10, "twin"), base(20, "Alpha")];

      expect(
        selectCollectionEntries({ tags: [], records, query: query() }).map(
          (entry) => entry.record.bggId
        )
      ).toEqual([20, 10, 30]);
      expect(
        selectCollectionEntries({
          tags: [],
          records,
          query: query({ direction: "desc" }),
        }).map((entry) => entry.record.bggId)
      ).toEqual([10, 30, 20]);
    });

    it.each([
      ["year", "year"],
      ["rating", "averageRating"],
      ["my-rating", "userRating"],
      ["weight", "weight"],
    ] as const)(
      "orders by %s in either direction, games missing it last",
      (sort, field) => {
        const records = [
          base(1, "Low", { [field]: 1 }),
          base(2, "Missing", { [field]: null }),
          base(3, "High", { [field]: 3 }),
          base(4, "Middle", { [field]: 2 }),
        ];

        expect(names(records, { sort, direction: "asc" })).toEqual([
          "Low",
          "Middle",
          "High",
          "Missing",
        ]);
        expect(names(records, { sort, direction: "desc" })).toEqual([
          "High",
          "Middle",
          "Low",
          "Missing",
        ]);
      }
    );

    it("orders by play time by the listed maximum, or the minimum without one", () => {
      const records = [
        base(1, "Long", { minPlayTime: 30, maxPlayTime: 120 }),
        base(2, "Minimum only", { minPlayTime: 45, maxPlayTime: null }),
        base(3, "Short", { minPlayTime: 60, maxPlayTime: 20 }),
        base(4, "Unknown", { minPlayTime: null, maxPlayTime: null }),
      ];

      expect(names(records, { sort: "time", direction: "asc" })).toEqual([
        "Short",
        "Minimum only",
        "Long",
        "Unknown",
      ]);
      expect(names(records, { sort: "time", direction: "desc" })).toEqual([
        "Long",
        "Minimum only",
        "Short",
        "Unknown",
      ]);
    });

    it("breaks a tie in the sorted value by name, then BGG id, whatever the direction", () => {
      const records = [
        base(9, "Bravo", { year: 2020 }),
        base(3, "alpha", { year: 2020 }),
        base(1, "Alpha", { year: 2020 }),
        base(5, "Zulu", { year: null }),
        base(4, "Yankee", { year: null }),
        base(7, "Old", { year: 1990 }),
      ];

      expect(
        selectCollectionEntries({
          tags: [],
          records,
          query: query({ sort: "year", direction: "desc" }),
        }).map((entry) => entry.record.bggId)
      ).toEqual([1, 3, 9, 7, 4, 5]);
      expect(
        selectCollectionEntries({
          tags: [],
          records,
          query: query({ sort: "year", direction: "asc" }),
        }).map((entry) => entry.record.bggId)
      ).toEqual([7, 1, 3, 9, 4, 5]);
    });

    it("sorts context entries with the rest", () => {
      const records = [
        base(1, "Azul"),
        base(2, "Brass", { shelves: [] }),
        base(3, "Cascadia"),
        expansion(4, "Brass: Extra", { baseGameIds: [2] }),
      ];

      expect(names(records)).toEqual(["Azul", "Brass", "Cascadia"]);
    });
  });
});

describe("countShelves", () => {
  it("counts the base games on each of the eight shelves, owned first, and those it lists expansions under where it holds expansions alone", () => {
    const records = [
      base(1, "Azul", { shelves: ["owned", "wantToPlay"] }),
      base(2, "Brass", { shelves: ["wishlist"] }),
      base(3, "Cascadia", { shelves: ["owned"] }),
      expansion(4, "Azul: Extra", {
        shelves: ["owned", "forTrade"],
        baseGameIds: [1],
      }),
      base(5, "Dune", { shelves: [] }),
      expansion(6, "Dune: Extra", { shelves: ["wishlist"], baseGameIds: [5] }),
    ];

    expect(countShelves(records)).toEqual([
      { shelf: "owned", count: 2 },
      { shelf: "preordered", count: 0 },
      { shelf: "wishlist", count: 1 },
      { shelf: "wantToBuy", count: 0 },
      { shelf: "wantToPlay", count: 1 },
      { shelf: "wantInTrade", count: 0 },
      { shelf: "forTrade", count: 1 },
      { shelf: "previouslyOwned", count: 0 },
    ]);
  });

  it("lists every shelf at 0 for an empty collection", () => {
    expect(countShelves([]).map((count) => count.count)).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0,
    ]);
  });
});

describe("locateCollectionGame", () => {
  const records = [
    base(1, "Azul", { shelves: ["owned"], weight: 1.8, year: 2017 }),
    base(2, "Brass", { shelves: ["wishlist"], weight: 3.9, year: 2018 }),
    base(3, "Cascadia", { shelves: ["owned"], weight: 1.9, year: 2021 }),
    base(4, "Dune", {
      shelves: ["owned", "wishlist"],
      weight: 3.4,
      year: 2019,
    }),
    base(5, "Everdell", { shelves: ["previouslyOwned"], year: 2018 }),
    base(6, "Fiesta", { shelves: [] }),
    expansion(7, "Azul: Extra", { baseGameIds: [1] }),
  ];

  function located(bggId: number, state: Partial<CollectionQuery> = {}) {
    const position = locateCollectionGame({
      tags: [],
      records,
      query: query(state),
      bggId,
    });
    if (position === null) {
      return null;
    }

    return {
      query: position.query,
      order: position.entries.map((entry) => entry.record.name),
      index: position.index,
    };
  }

  it("places the game in the order and filters of the query it was opened with", () => {
    expect(
      located(4, {
        shelves: ["owned", "wishlist"],
        sort: "weight",
        direction: "desc",
        weight: { min: 1.5, max: 3.5 },
      })
    ).toEqual({
      query: query({
        shelves: ["owned", "wishlist"],
        sort: "weight",
        direction: "desc",
        weight: { min: 1.5, max: 3.5 },
      }),
      order: ["Dune", "Cascadia", "Azul"],
      index: 0,
    });
    expect(located(1, { sort: "year" })?.order).toEqual([
      "Azul",
      "Dune",
      "Cascadia",
    ]);
  });

  it("places a game the search leaves out on its first chosen shelf, with no search or filter", () => {
    expect(
      located(4, {
        shelves: ["owned", "wishlist"],
        search: "zzz",
        players: 2,
        weight: { min: 1, max: 2 },
        sort: "year",
        view: "grid",
      })
    ).toEqual({
      query: query({ shelves: ["owned"], sort: "year", view: "grid" }),
      order: ["Azul", "Dune", "Cascadia"],
      index: 1,
    });
  });

  it("places a game on none of the chosen shelves on its own first shelf", () => {
    expect(located(5, { shelves: ["owned"] })).toEqual({
      query: query({ shelves: ["previouslyOwned"] }),
      order: ["Everdell"],
      index: 0,
    });
    expect(located(2, { search: "zzz" })).toMatchObject({
      query: query({ shelves: ["wishlist"] }),
      order: ["Brass", "Dune"],
      index: 0,
    });
  });

  it("finds a context entry in the order of its query", () => {
    const withContext = [
      ...records,
      expansion(8, "Fiesta: Extra", { baseGameIds: [6] }),
    ];

    expect(
      locateCollectionGame({
        tags: [],
        records: withContext,
        query: query(),
        bggId: 6,
      })?.index
    ).toBe(3);
  });

  it("places a context entry the search hides on the chosen shelves with no search", () => {
    const withContext = [
      ...records,
      expansion(8, "Fiesta: Extra", { baseGameIds: [6] }),
    ];
    const position = locateCollectionGame({
      tags: [],
      records: withContext,
      query: query({ search: "zzz", weight: { min: 3, max: 4 } }),
      bggId: 6,
    });

    expect(position?.query).toEqual(query());
    expect(position?.index).toBe(3);
  });

  it("is null for an expansion, a game outside the collection, or one on no shelf", () => {
    expect(located(7)).toBeNull();
    expect(located(999)).toBeNull();
    expect(located(6)).toBeNull();
  });
});

describe("ownerExpansionsOf", () => {
  const records = [
    base(13, "CATAN"),
    base(40, "Dune", { shelves: ["wishlist"] }),
    expansion(3, "Catan: Seafarers", {
      shelves: ["owned", "wishlist"],
      baseGameIds: [13],
    }),
    expansion(2, "Catan: Cities & Knights", {
      shelves: ["wishlist"],
      baseGameIds: [13],
    }),
    expansion(1, "Catan: Explorers", {
      shelves: ["forTrade"],
      baseGameIds: [13],
    }),
    expansion(4, "Dune: Immortality", { baseGameIds: [40] }),
  ];

  function listed(baseGameId: number, shelves: CollectionShelf[]) {
    return ownerExpansionsOf({
      records,
      query: query({ shelves }),
      baseGameId,
    }).map((record) => record.name);
  }

  it("lists the expansions on any chosen shelf, by name", () => {
    expect(listed(13, ["owned"])).toEqual(["Catan: Seafarers"]);
    expect(listed(13, ["owned", "wishlist"])).toEqual([
      "Catan: Cities & Knights",
      "Catan: Seafarers",
    ]);
  });

  it("lists nothing under an expansion or a game the user does not have", () => {
    expect(listed(3, ["owned"])).toEqual([]);
    expect(listed(999, ["owned"])).toEqual([]);
  });

  it("lists under a base game on none of the chosen shelves", () => {
    expect(listed(40, ["owned"])).toEqual(["Dune: Immortality"]);
  });
});

describe("baseGamesOf", () => {
  it("names the base games the user has that an expansion is for, by name", () => {
    const records = [
      base(13, "CATAN"),
      base(822, "Carcassonne", { shelves: ["wishlist"] }),
      expansion(5, "Crossover", { baseGameIds: [13, 822, 999, 6] }),
      expansion(6, "Other expansion", { baseGameIds: [13] }),
    ];

    expect(
      baseGamesOf({ records, expansionId: 5 }).map((record) => record.name)
    ).toEqual(["Carcassonne", "CATAN"]);
  });

  it("names none for a base game or a game outside the collection", () => {
    const records = [base(13, "CATAN")];

    expect(baseGamesOf({ records, expansionId: 13 })).toEqual([]);
    expect(baseGamesOf({ records, expansionId: 999 })).toEqual([]);
  });
});

describe("hasShelvedBaseGame", () => {
  it("finds a base game on any shelf", () => {
    expect(
      hasShelvedBaseGame([
        expansion(2, "Expansion", { baseGameIds: [] }),
        base(1, "Azul", { shelves: ["wishlist"] }),
      ])
    ).toBe(true);
  });

  it("finds none with no record, an unshelved base game or only an expansion", () => {
    for (const records of [
      [],
      [base(1, "Unshelved", { shelves: [] })],
      [expansion(2, "Expansion", { baseGameIds: [] })],
    ]) {
      expect(hasShelvedBaseGame(records)).toBe(false);
    }
  });
});

describe("isCollectionIndexable", () => {
  const shelved = [base(1, "Azul")];

  it("indexes a collection with a base game on a shelf, whatever its shelves, sort and view", () => {
    expect(
      isCollectionIndexable({
        query: query({
          shelves: ["forTrade"],
          sort: "weight",
          direction: "asc",
          view: "spine",
        }),
        records: shelved,
        firstSyncRunning: false,
      })
    ).toBe(true);
  });

  it("does not index a search or a filter", () => {
    for (const state of [
      { search: "azul" },
      { players: 2 },
      { weight: { min: 2, max: 3 } },
    ]) {
      expect(
        isCollectionIndexable({
          query: query(state),
          records: shelved,
          firstSyncRunning: false,
        })
      ).toBe(false);
    }
  });

  it("does not index a collection with no base game on any shelf", () => {
    for (const records of [
      [],
      [base(1, "Unshelved", { shelves: [] })],
      [expansion(2, "Expansion", { baseGameIds: [] })],
    ]) {
      expect(
        isCollectionIndexable({
          query: query(),
          records,
          firstSyncRunning: false,
        })
      ).toBe(false);
    }
  });

  it("leaves a collection indexable while its first sync runs and nothing has landed", () => {
    expect(
      isCollectionIndexable({
        query: query(),
        records: [],
        firstSyncRunning: true,
      })
    ).toBe(true);
    expect(
      isCollectionIndexable({
        query: query({ search: "a" }),
        records: [],
        firstSyncRunning: true,
      })
    ).toBe(false);
  });
});

describe("the whole collection, with no shelf chosen", () => {
  const records = [
    base(1, "Azul", { shelves: ["owned"] }),
    base(2, "Brass", { shelves: ["wishlist"], weight: 4 }),
    base(3, "Cascadia", { shelves: [] }),
    expansion(4, "Azul: Joker", { shelves: ["wishlist"], baseGameIds: [1] }),
  ];

  it("is `shelf=all` in the address, which a named shelf wins over", () => {
    expect(parse("shelf=all").shelves).toEqual([]);
    expect(collectionQueryString(query({ shelves: [] }))).toBe("?shelf=all");
    expect(parse("shelf=all&shelf=wishlist").shelves).toEqual(["wishlist"]);
    expect(parse("shelf=junk").shelves).toEqual(["owned"]);
  });

  it("shows every base game, none as a context entry, with every expansion", () => {
    const entries = selectCollectionEntries({
      records,
      tags: [],
      query: query({ shelves: [] }),
    });

    expect(
      entries.map(({ record, isContext, expansions }) => [
        record.bggId,
        isContext,
        expansions.map(({ bggId }) => bggId),
      ])
    ).toEqual([
      [1, false, [4]],
      [2, false, []],
      [3, false, []],
    ]);
  });

  it("stays whole when a game its filters hide is opened", () => {
    expect(
      locateCollectionGame({
        records,
        tags: [],
        query: query({ shelves: [], weight: { min: 3, max: 5 } }),
        bggId: 1,
      })
    ).toMatchObject({
      index: 0,

      query: { shelves: [], weight: null },
    });
  });
});

describe("the filters by play and tag", () => {
  const tags = [
    { id: 10, name: "Dice Rolling" },
    { id: 20, name: "Cooperative Game" },
  ];
  const records = [
    base(1, "A", { bestPlayerCounts: [2, 3], maxPlayTime: 30 }),
    base(2, "B", {
      bestPlayerCounts: [12],
      minPlayTime: 60,
      tagIds: [10, 20],
    }),
    base(3, "C", { maxPlayTime: 61, tagIds: [10] }),
    base(4, "D", { bestPlayerCounts: [], maxPlayTime: 181 }),
    base(5, "E", { shelves: ["wishlist"], tagIds: [20] }),
  ];

  function idsFor(overrides: Partial<CollectionQuery>): number[] {
    return selectCollectionEntries({
      records,
      tags,
      query: query(overrides),
    }).map(({ record }) => record.bggId);
  }

  it("reads and writes them, dropping what means nothing", () => {
    const parsed = parse("optimal=4&playtime=30-60&tag=20&tag=10&tag=20&tag=x");

    expect(parsed).toMatchObject({
      optimalPlayers: 4,
      playTime: "30-60",
      tags: [10, 20],
    });
    expect(collectionQueryString(parsed)).toBe(
      "?optimal=4&playtime=30-60&tag=10&tag=20"
    );
    expect(parse("optimal=11&playtime=5-6&tag=-1")).toMatchObject({
      optimalPlayers: null,
      playTime: null,
      tags: [],
    });
  });

  it("keep a collection out of search engines, as any filter does", () => {
    expect(hasSearchOrFilter(query({ optimalPlayers: 2 }))).toBe(true);
    expect(hasSearchOrFilter(query({ playTime: "0-30" }))).toBe(true);
    expect(hasSearchOrFilter(query({ tags: [10] }))).toBe(true);
  });

  it("keep the games best with the count, where 10 is 10 or more", () => {
    expect(idsFor({ optimalPlayers: 3 })).toEqual([1]);
    expect(idsFor({ optimalPlayers: 10 })).toEqual([2]);
  });

  it("keep each play time in one range, its upper end included", () => {
    expect(idsFor({ playTime: "0-30" })).toEqual([1]);
    expect(idsFor({ playTime: "30-60" })).toEqual([2]);
    expect(idsFor({ playTime: "60-120" })).toEqual([3]);
    expect(idsFor({ playTime: "120-180" })).toEqual([]);
    expect(idsFor({ playTime: "180-" })).toEqual([4]);
  });

  it("keep the games with every picked tag, ignoring one no game here has", () => {
    expect(idsFor({ tags: [10] })).toEqual([2, 3]);
    expect(idsFor({ tags: [10, 20] })).toEqual([2]);
    expect(idsFor({ tags: [10, 999] })).toEqual([2, 3]);
  });

  it("count the shown shelves' tags by name, whatever the filters", () => {
    expect(countTags({ records, tags, query: query() })).toEqual([
      { id: 20, name: "Cooperative Game", count: 1 },
      { id: 10, name: "Dice Rolling", count: 2 },
    ]);
  });

  it("keep a picked tag in the list where no shown game has it", () => {
    expect(
      countTags({
        records,
        tags,
        query: query({ shelves: ["wishlist"], tags: [10] }),
      })
    ).toEqual([
      { id: 20, name: "Cooperative Game", count: 1 },
      { id: 10, name: "Dice Rolling", count: 0 },
    ]);
  });
});
