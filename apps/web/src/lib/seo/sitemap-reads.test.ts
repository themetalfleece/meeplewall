import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  countGames: vi.fn(),
  listGameAddressPage: vi.fn(),
  getCollectionList: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife: mocks.cacheLife,
  cacheTag: mocks.cacheTag,
  io: () => Promise.resolve(),
}));
vi.mock("@meeplewall/db/repositories/games", () => ({
  countGames: mocks.countGames,
  listGameAddressPage: mocks.listGameAddressPage,
}));
vi.mock("@meeplewall/db/repositories/collections", () => ({
  getCollectionList: mocks.getCollectionList,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));
vi.mock("@/lib/collection/curated-collections", () => ({
  CURATED_COLLECTIONS: [
    { username: "Shelved Owner", blurb: "A shelved base game." },
    { username: "expansions-only", blurb: "Only an expansion." },
    { username: "unshelved", blurb: "A base game on no shelf." },
    { username: "never-synced", blurb: "Not stored." },
  ],
}));

const { loadSitemapCollections, loadSitemapGameCount, loadSitemapGames } =
  await import("./sitemap-reads");

const NOT_CACHED = { stale: 0, revalidate: 0, expire: 0 };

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

/** A stored collection of one item under `storedName`, enough for the shelf check. */
function collectionOf({
  type,
  shelved,
  storedName = "stored-name",
}: {
  type: "base_game" | "expansion";
  shelved: boolean;
  storedName?: string;
}) {
  return {
    user: { bggUsername: storedName },
    items: [
      {
        item: { ...NO_FLAGS, wishlist: shelved },
        game: { id: 1, type, name: "Azul" },
      },
    ],
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("loadSitemapGameCount", () => {
  it("reads the count, cached for hours under the sitemap tag", async () => {
    mocks.countGames.mockResolvedValue(45_001);

    expect(await loadSitemapGameCount()).toEqual({ ok: true, value: 45_001 });
    expect(mocks.countGames).toHaveBeenCalledWith("database");
    expect(mocks.cacheLife).toHaveBeenCalledWith("hours");
    expect(mocks.cacheLife).not.toHaveBeenCalledWith(NOT_CACHED);
    expect(mocks.cacheTag).toHaveBeenCalledWith("sitemap");
  });

  it("returns a failure that is not cached, and logs it, when the database fails", async () => {
    mocks.countGames.mockRejectedValue(new Error("connection refused"));

    expect(await loadSitemapGameCount()).toEqual({ ok: false });
    expect(mocks.cacheLife).toHaveBeenCalledWith(NOT_CACHED);
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(console.error).mock.calls[0]?.[0])).toContain(
      "connection refused"
    );
  });
});

describe("loadSitemapGames", () => {
  it("reads the file's 45,000 games, page 1 first", async () => {
    mocks.listGameAddressPage.mockResolvedValue([{ id: 13, name: "CATAN" }]);

    expect(await loadSitemapGames(2)).toEqual({
      ok: true,
      value: [{ id: 13, name: "CATAN" }],
    });
    expect(mocks.listGameAddressPage).toHaveBeenCalledWith("database", {
      pageIndex: 1,
      pageSize: 45_000,
    });
    expect(mocks.cacheTag).toHaveBeenCalledWith("sitemap");
  });

  it("returns a failure that is not cached when the database fails", async () => {
    mocks.listGameAddressPage.mockRejectedValue(new Error("timeout"));

    expect(await loadSitemapGames(1)).toEqual({ ok: false });
    expect(mocks.cacheLife).toHaveBeenCalledWith(NOT_CACHED);
  });
});

describe("loadSitemapCollections", () => {
  it("keeps only the curated collections with a base game on a shelf, in the listed order", async () => {
    mocks.getCollectionList.mockImplementation(
      (_database: unknown, { username }: { username: string }) => {
        if (username === "Shelved Owner") {
          return Promise.resolve(
            collectionOf({
              type: "base_game",
              shelved: true,
              storedName: username,
            })
          );
        }
        if (username === "expansions-only") {
          return Promise.resolve(
            collectionOf({ type: "expansion", shelved: true })
          );
        }
        if (username === "unshelved") {
          return Promise.resolve(
            collectionOf({ type: "base_game", shelved: false })
          );
        }
        return Promise.resolve(undefined);
      }
    );

    expect(await loadSitemapCollections()).toEqual({
      ok: true,
      value: ["Shelved Owner"],
    });
    expect(mocks.getCollectionList).toHaveBeenCalledTimes(4);
    expect(mocks.cacheTag).toHaveBeenCalledWith("sitemap");
  });

  it("lists a collection under its stored spelling, which its page does not redirect", async () => {
    mocks.getCollectionList.mockImplementation(
      (_database: unknown, { username }: { username: string }) =>
        Promise.resolve(
          username === "Shelved Owner"
            ? collectionOf({
                type: "base_game",
                shelved: true,
                storedName: "shelved owner",
              })
            : undefined
        )
    );

    expect(await loadSitemapCollections()).toEqual({
      ok: true,
      value: ["shelved owner"],
    });
  });

  it("returns a failure, never a shorter list, when one collection cannot be read", async () => {
    mocks.getCollectionList.mockImplementation(
      (_database: unknown, { username }: { username: string }) =>
        username === "unshelved"
          ? Promise.reject(new Error("connection refused"))
          : Promise.resolve(collectionOf({ type: "base_game", shelved: true }))
    );

    expect(await loadSitemapCollections()).toEqual({ ok: false });
    expect(mocks.cacheLife).toHaveBeenCalledWith(NOT_CACHED);
  });
});
