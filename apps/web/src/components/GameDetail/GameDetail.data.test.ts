import { describe, expect, it } from "vitest";
import type { GameView } from "@/lib/game/games";
import {
  describeBestPlayers,
  gameCredits,
  gameFacts,
  gameTags,
} from "./GameDetail.data";

const GAME: GameView = {
  bggId: 13,
  name: "CATAN",
  year: 1995,
  description: null,
  players: { min: 3, max: 4 },
  playTime: { min: 60, max: 120 },
  weight: 2.3,
  averageRating: 7.1,
  ratingCount: 120_000,
  rank: 1_234,
  bestPlayers: { summary: "Best with 4 players", counts: [4] },
  categories: [],
  tags: [],
  designers: [{ id: 11, name: "Klaus Teuber" }],
  artists: [],
  publishers: [
    { id: 37, name: "KOSMOS" },
    { id: 2456, name: "Catan Studio" },
  ],
  images: {
    coverUrl: null,
    thumbUrl: null,
    processedCoverUrl: null,
    originalUrl: null,
    sideColor: null,
    edgeColor: null,
  },
  box: {
    shape: { kind: "box" },
    size: { width: 296, height: 296, depth: 72 },
    sizeEstimated: false,
    front: { kind: "card" },
    frontAspect: 1,
    sideColor: "#2a2a2e",
    edgeColor: "#1a1a1d",
  },
};

function credits(count: number, prefix: string) {
  return [...Array(count).keys()].map((index) => ({
    id: index + 1,
    name: `${prefix} ${index + 1}`,
  }));
}

describe("gameFacts", () => {
  it("names one player and one rating in the singular", () => {
    const facts = gameFacts({
      ...GAME,
      players: { min: 1, max: 1 },
      ratingCount: 1,
    });

    expect(facts).toContainEqual({ label: "Players", value: "1 player" });
    expect(facts).toContainEqual({
      label: "BGG rating",
      value: "7.1 from 1 rating",
    });
  });

  it("lists players, best players, time, weight, rating and rank, in that order", () => {
    expect(gameFacts(GAME)).toEqual([
      { label: "Players", value: "3 to 4 players" },
      { label: "Best player count", value: "Best with 4 players" },
      { label: "Playing time", value: "60 to 120 min" },
      { label: "Weight", value: "2.30 / 5" },
      { label: "BGG rating", value: "7.1 from 120,000 ratings" },
      { label: "BGG rank", value: "#1,234" },
    ]);
  });

  it("skips facts BGG does not know", () => {
    const facts = gameFacts({
      ...GAME,
      players: { min: null, max: null },
      weight: null,
      averageRating: null,
      rank: null,
      bestPlayers: { summary: null, counts: null },
    });

    expect(facts.map((fact) => fact.label)).toEqual(["Playing time"]);
  });

  it("shows a rating without its count when the count is unknown", () => {
    expect(gameFacts({ ...GAME, ratingCount: null })).toContainEqual({
      label: "BGG rating",
      value: "7.1",
    });
  });
});

describe("describeBestPlayers", () => {
  it("uses BGG's own wording when it gave one", () => {
    expect(
      describeBestPlayers({
        bestPlayers: { summary: "Best with 3–4 players", counts: [3, 4] },
      })
    ).toBe("Best with 3–4 players");
  });

  it("lists the winning counts when BGG gave no wording", () => {
    expect(
      describeBestPlayers({ bestPlayers: { summary: null, counts: [1, 3, 4] } })
    ).toBe("Best with 1, 3 and 4 players");
    expect(
      describeBestPlayers({ bestPlayers: { summary: null, counts: [1] } })
    ).toBe("Best with 1 player");
    expect(
      describeBestPlayers({ bestPlayers: { summary: null, counts: [2] } })
    ).toBe("Best with 2 players");
  });

  it("is null when nobody voted or no count won", () => {
    expect(
      describeBestPlayers({ bestPlayers: { summary: null, counts: null } })
    ).toBeNull();
    expect(
      describeBestPlayers({ bestPlayers: { summary: null, counts: [] } })
    ).toBeNull();
  });
});

describe("gameCredits", () => {
  it("lists designers, artists and publishers in BGG's order, skipping empty ones", () => {
    expect(gameCredits(GAME)).toEqual([
      { label: "Designer", names: ["Klaus Teuber"], visibleCount: 3 },
      {
        label: "Publishers",
        names: ["KOSMOS", "Catan Studio"],
        visibleCount: 1,
      },
    ]);
  });

  it("shows three designers and three artists, and one publisher, before the rest collapse", () => {
    const rows = gameCredits({
      designers: credits(4, "Designer"),
      artists: credits(3, "Artist"),
      publishers: credits(2, "Publisher"),
    });

    expect(
      rows.map(({ label, names, visibleCount }) => ({
        label,
        count: names.length,
        visibleCount,
      }))
    ).toEqual([
      { label: "Designers", count: 4, visibleCount: 3 },
      { label: "Artists", count: 3, visibleCount: 3 },
      { label: "Publishers", count: 2, visibleCount: 1 },
    ]);
  });

  it("is empty for a game with no credits", () => {
    expect(gameCredits({ designers: [], artists: [], publishers: [] })).toEqual(
      []
    );
  });
});

describe("gameTags", () => {
  it("lists categories and mechanics by name as one, each term once, one to filter by with its id", () => {
    expect(
      gameTags({
        game: {
          categories: ["Economic", "Negotiation", "Real-Time"],
          tags: [
            { id: 1037, name: "Real-time" },
            { id: 1026, name: "Negotiation" },
            { id: 2008, name: "Trading" },
            { id: 2072, name: "Dice Rolling" },
          ],
        },
        filterIds: [1026, 1037, 2008],
      })
    ).toEqual([
      { name: "Dice Rolling", tagId: null },
      { name: "Economic", tagId: null },
      { name: "Negotiation", tagId: 1026 },
      { name: "Real-time", tagId: 1037 },
      { name: "Trading", tagId: 2008 },
    ]);
  });

  it("is empty for a game with neither", () => {
    expect(
      gameTags({ game: { categories: [], tags: [] }, filterIds: [] })
    ).toEqual([]);
  });
});
