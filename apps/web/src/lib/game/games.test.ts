import type { BggGame } from "@meeplewall/db/schema/bgg-games";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  getGame: vi.fn(),
  listGameTags: vi.fn(),
  listGameRelations: vi.fn(),
  listImageAssets: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife: mocks.cacheLife,
  cacheTag: mocks.cacheTag,
}));
vi.mock("@meeplewall/db/repositories/games", () => ({
  getGame: mocks.getGame,
  listGameRelations: mocks.listGameRelations,
}));
vi.mock("@meeplewall/db/repositories/tags", () => ({
  listGameTags: mocks.listGameTags,
}));
vi.mock("@meeplewall/db/repositories/image-assets", () => ({
  listImageAssets: mocks.listImageAssets,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));

const { loadGame, loadGameRelations } = await import("./games");

const CATAN: BggGame = {
  id: 13,
  type: "base_game",
  name: "CATAN",
  year: 1995,
  description: "Trade and build.",
  minPlayers: 3,
  maxPlayers: 4,
  minPlayTime: 60,
  maxPlayTime: 120,
  weight: 2.3,
  averageRating: 7.1,
  ratingCount: 100_000,
  categories: ["Economic"],
  rank: 600,
  designers: [{ id: 11, name: "Klaus Teuber" }],
  artists: [],
  publishers: [{ id: 37, name: "KOSMOS" }],
  bestPlayerCounts: [4],
  bestPlayersSummary: "Best with 4 players",
  playerCountPoll: null,
  imageUrlRaw: "https://cf.geekdo-images.com/13.jpg",
  thumbUrlRaw: "https://cf.geekdo-images.com/13.thumb.jpg",
  coverGaveUpAt: null,
  families: [{ id: 1, name: "Components: Hexagonal Tiles" }],
  packageShape: "box",
  packageShapeParams: null,
  packageShapeSource: "bgg",
  boxWidthMm: 296,
  boxDepthMm: 72,
  boxHeightMm: 296,
  boxSizeSource: "measured",
  dataVersion: 1,
  createdAt: new Date("2026-10-01T00:00:00.000Z"),
  updatedAt: new Date("2026-10-01T00:00:00.000Z"),
};

beforeEach(() => {
  vi.stubEnv("STORAGE_PUBLIC_BASE_URL", "https://cdn.example.com");
  mocks.listImageAssets.mockResolvedValue([]);
  mocks.listGameTags.mockResolvedValue([
    { id: 2072, name: "Dice Rolling" },
    { id: 2008, name: "Trading" },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("loadGame", () => {
  it("returns the game view with its box and tags it for revalidation", async () => {
    mocks.getGame.mockResolvedValue(CATAN);

    const view = await loadGame({ bggId: 13 });

    expect(view).toMatchObject({
      bggId: 13,
      tags: [
        { id: 2072, name: "Dice Rolling" },
        { id: 2008, name: "Trading" },
      ],
      name: "CATAN",
      players: { min: 3, max: 4 },
      playTime: { min: 60, max: 120 },
      rank: 600,
      bestPlayers: { summary: "Best with 4 players", counts: [4] },
      designers: [{ id: 11, name: "Klaus Teuber" }],
      artists: [],
      publishers: [{ id: 37, name: "KOSMOS" }],
      images: {
        coverUrl: "https://cf.geekdo-images.com/13.jpg",
        processedCoverUrl: null,
      },
      box: { size: { width: 296, height: 296, depth: 72 } },
    });
    expect(mocks.cacheTag).toHaveBeenCalledWith("game:13");
    expect(mocks.cacheLife).toHaveBeenCalledWith("days");
    expect(mocks.listImageAssets).toHaveBeenCalledWith("database", {
      bggGameIds: [13],
    });
  });

  it("returns null for an unknown game and caches the miss for seconds", async () => {
    mocks.getGame.mockResolvedValue(undefined);

    expect(await loadGame({ bggId: 404 })).toBeNull();
    expect(mocks.cacheLife).toHaveBeenCalledTimes(1);
    expect(mocks.cacheLife).toHaveBeenCalledWith("seconds");
    expect(mocks.listImageAssets).not.toHaveBeenCalled();
  });
});

describe("loadGameRelations", () => {
  function hasExpansion(linkedId: number) {
    return {
      link: {
        gameId: 13,
        linkedId,
        linkedName: `Catan: Expansion ${linkedId}`,
        kind: "has_expansion",
      },
      linkedGame: null,
    };
  }

  it("groups the game's links and tags the read with the game and every linked game", async () => {
    mocks.listGameRelations.mockResolvedValue([
      hasExpansion(926),
      hasExpansion(927),
    ]);

    const relations = await loadGameRelations({ bggId: 13 });

    expect(relations.expansions.map((game) => game.bggId)).toEqual([926, 927]);
    expect(mocks.listGameRelations).toHaveBeenCalledWith("database", {
      gameId: 13,
    });
    expect(mocks.cacheTag).toHaveBeenCalledWith(
      "game:13",
      "game:926",
      "game:927"
    );
    expect(mocks.cacheLife).toHaveBeenCalledWith("days");
  });

  it("splits the tags of a game with hundreds of links into calls Next keeps whole", async () => {
    const linkedIds = [...Array(300).keys()].map((index) => 1_000 + index);
    mocks.listGameRelations.mockResolvedValue(linkedIds.map(hasExpansion));

    await loadGameRelations({ bggId: 13 });

    const calls = mocks.cacheTag.mock.calls;
    expect(calls.map((tags) => tags.length)).toEqual([128, 128, 45]);
    expect(calls.flat()).toEqual([
      "game:13",
      ...linkedIds.map((linkedId) => `game:${linkedId}`),
    ]);
  });

  it("tags a game with no links with itself only", async () => {
    mocks.listGameRelations.mockResolvedValue([]);

    const relations = await loadGameRelations({ bggId: 13 });

    expect(relations.expansions).toEqual([]);
    expect(mocks.cacheTag).toHaveBeenCalledTimes(1);
    expect(mocks.cacheTag).toHaveBeenCalledWith("game:13");
  });
});
