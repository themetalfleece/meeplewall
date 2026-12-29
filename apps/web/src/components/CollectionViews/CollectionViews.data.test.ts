import { describe, expect, it } from "vitest";
import type { CollectionBox } from "@/lib/collection/collection-box";
import type { BaseGameCard, ExpansionCard } from "@/lib/collection/collections";
import {
  columnEntryRoom,
  columnFrontSize,
  contextLineOf,
  entryBadgesOf,
  entryTokensOf,
  expansionBadgesOf,
  expansionCountLabel,
  frontImageOf,
  gridFrontSize,
  panelPlacementOf,
  playFactsOf,
  shelfBadgesOf,
  spineShelfTextOf,
  spineSizeOf,
  viewScaleOf,
} from "./CollectionViews.data";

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

function box(overrides: Partial<CollectionBox> = {}): CollectionBox {
  return {
    front: { kind: "card" },
    model: {
      shape: { kind: "box" },
      size: { width: 265, height: 265, depth: 70 },
      coverAspect: undefined,
      sideColor: "#2a2a2e",
      edgeColor: "#1a1a1d",
    },
    frontWidthMm: 200,
    frontHeightMm: 300,
    spineWidthMm: 50,
    spineHeightMm: 300,
    ...overrides,
  };
}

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
    box: box(),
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

describe("viewScaleOf", () => {
  it("measures against the widest front and the longest front side of every base game", () => {
    expect(
      viewScaleOf([
        card({ box: box({ frontWidthMm: 200, frontHeightMm: 300 }) }),
        card({ box: box({ frontWidthMm: 297, frontHeightMm: 297 }) }),
        card({ box: box({ frontWidthMm: 130, frontHeightMm: 320 }) }),
        expansion(),
      ])
    ).toEqual({ widestFrontMm: 297, longestFrontSideMm: 320 });
  });

  it("measures against 1 mm for a collection with no box", () => {
    expect(viewScaleOf([])).toEqual({
      widestFrontMm: 1,
      longestFrontSideMm: 1,
    });
    expect(viewScaleOf([expansion()])).toEqual({
      widestFrontMm: 1,
      longestFrontSideMm: 1,
    });
  });
});

describe("entryTokensOf", () => {
  it("colours a game by its first chosen shelf", () => {
    expect(
      entryTokensOf({
        card: { flags: { ...NO_FLAGS, owned: true, wishlist: true } },
        shelves: ["wishlist"],
      })
    ).toEqual({
      background: "--ds-shelf-wishlist",
      ink: "--ds-on-shelf-wishlist",
    });
  });

  it("colours a context entry coral", () => {
    expect(
      entryTokensOf({
        card: { flags: { ...NO_FLAGS, previouslyOwned: true } },
        shelves: ["owned"],
      })
    ).toEqual({ background: "--ds-accent", ink: "--ds-on-accent" });
  });
});

describe("contextLineOf", () => {
  it("names the chosen shelves a context entry is not on", () => {
    expect(contextLineOf(["owned"])).toBe("Not on Owned");
    expect(contextLineOf(["owned", "wishlist"])).toBe(
      "Not on Owned or Wishlist"
    );
    expect(contextLineOf(["owned", "wishlist", "forTrade"])).toBe(
      "Not on Owned, Wishlist, or For trade"
    );
  });
});

describe("shelfBadgesOf", () => {
  it("keeps the shelf badges and drops the rating", () => {
    expect(
      shelfBadgesOf([
        { kind: "owned", label: "Owned" },
        { kind: "wishlist", label: "Wishlist: Must have" },
        { kind: "rating", label: "Rated 8" },
      ])
    ).toEqual([
      { kind: "owned", label: "Owned" },
      { kind: "wishlist", label: "Wishlist: Must have" },
    ]);
  });
});

describe("entryBadgesOf", () => {
  const badges = [
    { kind: "previouslyOwned" as const, label: "Previously owned" },
    { kind: "rating" as const, label: "Rated 7" },
  ];

  it("shows every badge of a game on a chosen shelf", () => {
    expect(entryBadgesOf({ record: card({ badges }), isContext: false })).toBe(
      badges
    );
  });

  it("shows only the rating of a context entry, whose line replaces its shelf badges", () => {
    expect(
      entryBadgesOf({ record: card({ badges }), isContext: true })
    ).toEqual([{ kind: "rating", label: "Rated 7" }]);
  });
});

describe("expansionBadgesOf", () => {
  const owned = { kind: "owned", label: "Owned" } as const;
  const wanted = { kind: "wishlist", label: "Wishlist: Must have" } as const;
  const liked = { kind: "wishlist", label: "Wishlist: Like to have" } as const;
  const rating = { kind: "rating", label: "Rated 8" } as const;

  it("shows none where they read the same as the base game's, whatever its rating", () => {
    expect(
      expansionBadgesOf({
        expansion: { badges: [owned] },
        entry: { record: card({ badges: [owned, rating] }), isContext: false },
      })
    ).toEqual([]);
  });

  it.each([
    ["another shelf", [owned], [wanted]],
    ["another wishlist priority", [wanted], [liked]],
    ["one shelf fewer", [owned, wanted], [owned]],
  ])("shows them all for %s", (_, base, own) => {
    expect(
      expansionBadgesOf({
        expansion: { badges: own },
        entry: { record: card({ badges: base }), isContext: false },
      })
    ).toEqual(own);
  });

  it("shows them under a context entry, which shows none of its own", () => {
    expect(
      expansionBadgesOf({
        expansion: { badges: [owned] },
        entry: { record: card({ badges: [owned] }), isContext: true },
      })
    ).toEqual([owned]);
  });
});

describe("frontImageOf", () => {
  it("shows a processed cover in its stored sizes, so a slot loads one no larger than it needs", () => {
    expect(
      frontImageOf({
        front: {
          kind: "cover",
          url: "https://cdn.example.com/covers/13.webp",
          srcSet:
            "https://cdn.example.com/covers/13.thumb.webp 240w, https://cdn.example.com/covers/13.webp 768w",
        },
        hasWaitEnded: false,
      })
    ).toEqual({
      src: "https://cdn.example.com/covers/13.webp",
      srcSet:
        "https://cdn.example.com/covers/13.thumb.webp 240w, https://cdn.example.com/covers/13.webp 768w",
    });
  });

  it("loads a cover of one size alone", () => {
    expect(
      frontImageOf({
        front: { kind: "cover", url: "/pouch.webp", srcSet: undefined },
        hasWaitEnded: false,
      })
    ).toEqual({ src: "/pouch.webp", srcSet: undefined });
  });

  it("shows the placeholder for a pending cover, and no image for the title card", () => {
    expect(
      frontImageOf({ front: { kind: "pending" }, hasWaitEnded: false })
    ).toEqual({ src: "/placeholder-cover.png", srcSet: undefined });
    expect(
      frontImageOf({ front: { kind: "card" }, hasWaitEnded: false })
    ).toBeNull();
  });

  it("settles a pending cover on the title card once the wait is over", () => {
    expect(
      frontImageOf({ front: { kind: "pending" }, hasWaitEnded: true })
    ).toBeNull();
  });
});

describe("columnFrontSize", () => {
  it("fits the widest front to the column's slot, and the others in proportion", () => {
    const scale = { widestFrontMm: 300, longestFrontSideMm: 320 };

    expect(
      columnFrontSize({
        box: box({ frontWidthMm: 300, frontHeightMm: 300 }),
        scale,
      })
    ).toEqual({
      width: "calc(var(--column-box-inline-size) * 1)",
      aspectRatio: "300 / 300",
    });
    expect(
      columnFrontSize({
        box: box({ frontWidthMm: 130, frontHeightMm: 185 }),
        scale,
      })
    ).toEqual({
      width: "calc(var(--column-box-inline-size) * 0.4333)",
      aspectRatio: "130 / 185",
    });
  });
});

describe("columnEntryRoom", () => {
  it("gives the box's height as a share of the column's slot, and the expansions' lines", () => {
    expect(
      columnEntryRoom({
        box: box({ frontHeightMm: 150 }),
        scale: { widestFrontMm: 300, longestFrontSideMm: 300 },
        expansionCount: 2,
      })
    ).toEqual({ "--entry-box-share": "0.5", "--entry-expansions": 2 });
  });
});

describe("gridFrontSize", () => {
  it("fits the longest front side to a cell, and the others in proportion", () => {
    const scale = { widestFrontMm: 300, longestFrontSideMm: 320 };

    expect(
      gridFrontSize({
        box: box({ frontWidthMm: 240, frontHeightMm: 320 }),
        scale,
      })
    ).toEqual({ width: "75cqi", aspectRatio: "240 / 320" });
  });
});

describe("spineSizeOf", () => {
  it("stands a box spine out at 1 px for every 0.5 mm, tall by its ratio", () => {
    expect(spineSizeOf(box({ spineWidthMm: 72, spineHeightMm: 296 }))).toEqual({
      width: "144px",
      aspectRatio: "72 / 296",
    });
  });
});

describe("spineShelfTextOf", () => {
  const badges = [
    { kind: "owned" as const, label: "Owned" },
    { kind: "wishlist" as const, label: "Wishlist: Must have" },
    { kind: "rating" as const, label: "Rated 8" },
  ];

  it("names the shelves a spine's colour stands for, without the rating", () => {
    expect(
      spineShelfTextOf({ record: card({ badges }), isContext: false })
    ).toBe("Owned, Wishlist: Must have");
  });

  it("names none for a context entry, whose line says the shelves it is not on", () => {
    expect(
      spineShelfTextOf({ record: card({ badges }), isContext: true })
    ).toBe("");
  });
});

describe("expansionCountLabel", () => {
  it("names the count and the game it belongs to", () => {
    expect(expansionCountLabel({ count: 1, name: "CATAN" })).toBe(
      "1 expansion of CATAN"
    );
    expect(expansionCountLabel({ count: 3, name: "CATAN" })).toBe(
      "3 expansions of CATAN"
    );
  });
});

describe("panelPlacementOf", () => {
  const list = { left: 0, right: 320, width: 320 };

  it("opens from a spine's end edge in the row's end half, with the room back to the row's start", () => {
    expect(
      panelPlacementOf({
        entry: { left: 240, right: 280, width: 40 },
        list,
        isRightToLeft: false,
      })
    ).toEqual({ side: "end", roomPx: 280 });
  });

  it("opens from a spine's start edge in the row's start half, with the room on to the row's end", () => {
    expect(
      panelPlacementOf({
        entry: { left: 40, right: 80, width: 40 },
        list,
        isRightToLeft: false,
      })
    ).toEqual({ side: "start", roomPx: 280 });
  });

  it("reads the row from the right on a right-to-left page", () => {
    expect(
      panelPlacementOf({
        entry: { left: 240, right: 280, width: 40 },
        list,
        isRightToLeft: true,
      })
    ).toEqual({ side: "start", roomPx: 280 });
    expect(
      panelPlacementOf({
        entry: { left: 40, right: 80, width: 40 },
        list,
        isRightToLeft: true,
      })
    ).toEqual({ side: "end", roomPx: 280 });
  });

  it("opens from the start edge, unmeasured, where the list is not laid out", () => {
    expect(
      panelPlacementOf({
        entry: { left: 0, right: 0, width: 0 },
        list: { left: 0, right: 0, width: 0 },
        isRightToLeft: false,
      })
    ).toEqual({ side: "start", roomPx: null });
  });
});

describe("playFactsOf", () => {
  const unknown = {
    minPlayers: null,
    maxPlayers: null,
    bestPlayerCounts: null,
    weight: null,
  };

  it("says the players, the optimal count and the weight, in that order", () => {
    expect(
      playFactsOf({
        minPlayers: 3,
        maxPlayers: 4,
        bestPlayerCounts: [4],
        weight: 2.29,
      })
    ).toEqual(["3–4 players", "Optimal 4", "Weight 2.3"]);
  });

  it("joins runs of optimal counts and lists the rest", () => {
    expect(playFactsOf({ ...unknown, bestPlayerCounts: [6, 2, 4, 5] })).toEqual(
      ["Optimal 2, 4–6"]
    );
  });

  it("says one number where both ends are the same or BGG gives one", () => {
    expect(playFactsOf({ ...unknown, minPlayers: 1, maxPlayers: 1 })).toEqual([
      "1 player",
    ]);
    expect(playFactsOf({ ...unknown, maxPlayers: 5 })).toEqual(["5 players"]);
  });

  it("leaves out what BGG does not know", () => {
    expect(playFactsOf(unknown)).toEqual([]);
    expect(playFactsOf({ ...unknown, bestPlayerCounts: [] })).toEqual([]);
  });
});
