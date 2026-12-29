import { describe, expect, it } from "vitest";
import { bggThing, measuredVersion } from "../testing/bgg-fakes.ts";
import { GAME_DATA_VERSION } from "./data-version.ts";
import { toGameInput, toGameLinks } from "./game-input.ts";

describe("toGameInput", () => {
  it("maps a full BGG game onto the stored row", () => {
    const thing = bggThing({ bggId: 42, name: "Example" });

    expect(toGameInput({ thing })).toEqual({
      id: 42,
      type: "base_game",
      name: "Example",
      year: 2020,
      description: "All about Example.",
      minPlayers: 1,
      maxPlayers: 4,
      minPlayTime: 30,
      maxPlayTime: 60,
      weight: 2.1,
      averageRating: 7.5,
      ratingCount: 1_000,
      rank: 100,
      categories: ["Card Game"],
      families: [],
      designers: [{ id: 10, name: "Some Designer" }],
      artists: [
        { id: 11, name: "First Artist" },
        { id: 12, name: "Second Artist" },
      ],
      publishers: [
        { id: 1, name: "Some Publisher" },
        { id: 4, name: "Another Publisher" },
      ],
      bestPlayerCounts: [3, 4],
      bestPlayersSummary: "Best with 3–4 players",
      playerCountPoll: {
        totalVotes: 10,
        results: [
          { players: "3", best: 5, recommended: 3, notRecommended: 2 },
          { players: "4", best: 6, recommended: 3, notRecommended: 1 },
          { players: "4+", best: 0, recommended: 1, notRecommended: 9 },
        ],
      },
      imageUrlRaw: "https://cf.geekdo-images.com/42/original.jpg",
      thumbUrlRaw: "https://cf.geekdo-images.com/42/original.jpg.thumb",
      packageShape: "box",
      packageShapeParams: null,
      packageShapeSource: "bgg",
      // A card game of weight 2.1 with no measured edition: the party or card row, scaled by 1.06.
      boxWidthMm: 138,
      boxHeightMm: 196,
      boxDepthMm: 48,
      boxSizeSource: "estimated",
      dataVersion: GAME_DATA_VERSION,
    });
  });

  it("stores the cross-checked box of its editions in whole millimetres", () => {
    const thing = bggThing({
      bggId: 42,
      name: "Example",
      versions: [measuredVersion({ length: 29.55, width: 22.1, depth: 7 })],
    });

    expect(toGameInput({ thing })).toMatchObject({
      boxHeightMm: 296,
      boxWidthMm: 221,
      boxDepthMm: 70,
      boxSizeSource: "measured",
    });
  });

  it("estimates the box from the categories and weight when no edition has dimensions", () => {
    const thing = {
      ...bggThing({ bggId: 42, name: "Example" }),
      categories: [{ id: 1019, name: "Wargame" }],
      weight: 3,
    };

    expect(toGameInput({ thing })).toMatchObject({
      boxWidthMm: 229,
      boxHeightMm: 305,
      boxDepthMm: 51,
      boxSizeSource: "estimated",
    });
  });

  it("stores BGG's families and the shape a container family gives, with BGG as its source", () => {
    const families = [
      { id: 74823, name: "Theme: Pirates" },
      { id: 900_001, name: "Containers: Tins" },
    ];
    const thing = bggThing({ bggId: 42, name: "Example", families });

    expect(toGameInput({ thing })).toMatchObject({
      families,
      packageShape: "rect-tin",
      packageShapeParams: null,
      packageShapeSource: "bgg",
    });
  });

  it("takes the shape from a container family and the size from measured editions", () => {
    const thing = bggThing({
      bggId: 42,
      name: "Example",
      families: [{ id: 900_002, name: "Containers: Tubes" }],
      versions: [measuredVersion({ length: 21.2, width: 14.8, depth: 5.6 })],
    });

    expect(toGameInput({ thing })).toMatchObject({
      packageShape: "tube",
      boxWidthMm: 148,
      boxHeightMm: 212,
      boxDepthMm: 56,
      boxSizeSource: "measured",
    });
  });

  it("leaves the rating fields, rank and best counts empty when BGG has none", () => {
    const thing = {
      ...bggThing({ bggId: 42, name: "Example" }),
      averageRating: null,
      ratingCount: null,
      weight: null,
      rank: null,
      bestPlayersSummary: null,
      bestPlayerCounts: null,
      playerCountPoll: null,
    };

    expect(toGameInput({ thing })).toMatchObject({
      weight: null,
      averageRating: null,
      ratingCount: null,
      rank: null,
      bestPlayersSummary: null,
      bestPlayerCounts: null,
      playerCountPoll: null,
    });
  });

  it("stores no description, credits or image when BGG has none", () => {
    const thing = {
      ...bggThing({ bggId: 42, name: "Example", imageUrl: null }),
      description: "",
      designers: [],
      artists: [],
      publishers: [],
    };

    expect(toGameInput({ thing })).toMatchObject({
      description: null,
      designers: [],
      artists: [],
      publishers: [],
      imageUrlRaw: null,
      thumbUrlRaw: null,
    });
  });

  it("stores an expansion as an expansion", () => {
    const thing = bggThing({
      bggId: 42,
      name: "Example",
      type: "boardgameexpansion",
    });

    expect(toGameInput({ thing }).type).toBe("expansion");
  });
});

describe("toGameLinks", () => {
  it("maps each relation onto a link, in BGG's order", () => {
    const thing = bggThing({
      bggId: 42,
      name: "Example",
      type: "boardgameexpansion",
      relations: [
        { id: 7, name: "Base Game", kind: "expansion_for" },
        { id: 8, name: "Other Base Game", kind: "expansion_for" },
        { id: 9, name: "Older Example", kind: "reimplements" },
      ],
    });

    expect(toGameLinks({ thing })).toEqual([
      { linkedId: 7, linkedName: "Base Game", kind: "expansion_for" },
      { linkedId: 8, linkedName: "Other Base Game", kind: "expansion_for" },
      { linkedId: 9, linkedName: "Older Example", kind: "reimplements" },
    ]);
  });

  it("returns no links for a game with no relations", () => {
    expect(
      toGameLinks({ thing: bggThing({ bggId: 42, name: "Example" }) })
    ).toEqual([]);
  });
});
