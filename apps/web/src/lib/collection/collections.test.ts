import { COLLECTION_DATA_VERSION } from "@meeplewall/collection-sync/data-version";
import type {
  CollectionList,
  CollectionListGame,
  CollectionShelfGames,
  ShelfGame,
} from "@meeplewall/db/repositories/collections";
import type { CollectionItem } from "@meeplewall/db/schema/collection-items";
import type { CollectionSync } from "@meeplewall/db/schema/collection-syncs";
import type { ImageAsset } from "@meeplewall/db/schema/image-assets";
import type { CollectionShelf, ShelfFlags } from "@meeplewall/db/shelves";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
} from "./collection-state";

const mocks = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  getCollectionFingerprint: vi.fn(),
  getCollectionList: vi.fn(),
  getCollectionShelf: vi.fn(),
  getLatestCollectionSync: vi.fn(),
  listImageAssets: vi.fn(),
  isUsernameUnavailable: vi.fn(),
  requestCollectionSync: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheLife: mocks.cacheLife }));
vi.mock("@meeplewall/db/repositories/collections", () => ({
  getCollectionFingerprint: mocks.getCollectionFingerprint,
  getCollectionList: mocks.getCollectionList,
  getCollectionShelf: mocks.getCollectionShelf,
}));
vi.mock("@meeplewall/db/repositories/collection-syncs", () => ({
  getLatestCollectionSync: mocks.getLatestCollectionSync,
}));
vi.mock("@meeplewall/db/repositories/image-assets", () => ({
  listImageAssets: mocks.listImageAssets,
}));
vi.mock("@meeplewall/collection-sync/request-sync", () => ({
  isUsernameUnavailable: mocks.isUsernameUnavailable,
  requestCollectionSync: mocks.requestCollectionSync,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));

const {
  loadCollectionExpansion,
  loadCollectionGame,
  loadCollectionIndexable,
  loadCollectionTagIds,
  loadCollectionPage,
  loadCollectionSummary,
  loadOwnerExpansions,
} = await import("./collections");

const NOW = Date.now();
const FRESH = new Date(NOW - 60_000);
const STALE = new Date(NOW - 2 * 24 * 3_600_000);

const NO_STATUS = {
  owned: false,
  previouslyOwned: false,
  forTrade: false,
  wantInTrade: false,
  wantToPlay: false,
  wantToBuy: false,
  wishlist: false,
  wishlistPriority: null,
  preordered: false,
};

const USER = {
  id: "user-1",
  bggUsername: "Alice",
  usernameConfirmed: true,
  firstSeenAt: new Date(NOW),
  lastSyncedAt: FRESH,
  lastViewedAt: null,
};

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

function listGame(
  id: number,
  name: string,
  overrides: Partial<CollectionListGame> = {}
): CollectionListGame {
  return {
    id,
    type: "base_game",
    name,
    year: 2020,
    minPlayers: 1,
    maxPlayers: 4,
    minPlayTime: 30,
    maxPlayTime: 60,
    weight: null,
    averageRating: null,
    bestPlayerCounts: null,
    imageUrlRaw: `https://cf.geekdo-images.com/${id}.jpg`,
    thumbUrlRaw: `https://cf.geekdo-images.com/${id}.thumb.jpg`,
    coverGaveUpAt: null,
    boxWidthMm: null,
    boxHeightMm: null,
    boxDepthMm: null,
    packageShape: null,
    packageShapeParams: null,
    ...overrides,
  };
}

/** The eight shelf flags with `shelves` set. */
function shelfFlags(shelves: CollectionShelf[]): ShelfFlags {
  const flags: ShelfFlags = {
    owned: false,
    preordered: false,
    wishlist: false,
    wantToBuy: false,
    wantToPlay: false,
    wantInTrade: false,
    forTrade: false,
    previouslyOwned: false,
  };
  for (const shelf of shelves) {
    flags[shelf] = true;
  }

  return flags;
}

function item(
  bggGameId: number,
  shelves: CollectionShelf[],
  overrides: Partial<CollectionItem> = {}
): CollectionItem {
  const flags: Partial<CollectionItem> = {};
  for (const shelf of shelves) {
    flags[shelf] = true;
  }

  return {
    ...NO_STATUS,
    collectionId: "collection-1",
    bggGameId,
    userRating: null,
    sortIndex: bggGameId,
    ...flags,
    ...overrides,
  };
}

/**
 * Alice's collection: CATAN owned and rated, Azul wishlisted, Brass owned and heavy, Dune
 * previously owned; two CATAN expansions, one owned and one wishlisted, and one for Dune.
 */
function list(fetchedAt: Date): CollectionList {
  return {
    user: { ...USER, lastSyncedAt: fetchedAt },
    collection: {
      id: "collection-1",
      userId: USER.id,
      fetchedAt,
      dataVersion: COLLECTION_DATA_VERSION,
      source: "xmlapi2",
      itemCount: 4,
    },
    items: [
      {
        item: item(13, ["owned"], { userRating: 8 }),
        game: listGame(13, "CATAN", { year: 1995, weight: 2.3 }),
      },
      {
        item: item(2, ["wishlist"], { wishlistPriority: 1 }),
        game: listGame(2, "Azul", { year: 2017, weight: 1.8 }),
      },
      {
        item: item(3, ["owned"]),
        game: listGame(3, "Brass", { year: 2018, weight: 3.9 }),
      },
      {
        item: item(40, ["previouslyOwned"]),
        game: listGame(40, "Dune", { year: 2019 }),
      },
      {
        item: item(926, ["owned"]),
        game: listGame(926, "Catan: Seafarers", { type: "expansion" }),
      },
      {
        item: item(927, ["wishlist"]),
        game: listGame(927, "Catan: Cities & Knights", { type: "expansion" }),
      },
      {
        item: item(41, ["wishlist"]),
        game: listGame(41, "Dune: Immortality", { type: "expansion" }),
      },
    ],
    expansionLinks: [
      { expansionId: 926, baseGameId: 13 },
      { expansionId: 927, baseGameId: 13 },
      { expansionId: 41, baseGameId: 40 },
    ],
    gameTags: [
      { gameId: 13, tagId: 2072, name: "Dice Rolling" },
      { gameId: 13, tagId: 2008, name: "Trading" },
      { gameId: 3, tagId: 2072, name: "Dice Rolling" },
    ],
  };
}

function sync(
  status: CollectionSync["status"],
  overrides: Partial<CollectionSync> = {}
): CollectionSync {
  return {
    id: "sync-1",
    userId: "user-1",
    status,
    source: "api",
    priority: 0,
    failureReason: null,
    error: null,
    queuedAt: new Date(NOW - 2_000),
    startedAt: new Date(NOW - 1_000),
    finishedAt: status === "running" ? null : new Date(NOW),
    bggBuildingSince: null,
    fetchedItems: null,
    awaitedBatchKeys: [],
    expectedCount: null,
    storedCount: 0,
    ...overrides,
  };
}

const THUMB: ImageAsset = {
  id: 7,
  bggGameId: 13,
  kind: "thumb",
  storageKey: "covers/13.abc.thumb.webp",
  contentType: "image/webp",
  width: 320,
  height: 320,
  byteSize: 10,
  sideColor: "#111111",
  edgeColor: "#000000",
  createdAt: new Date(NOW),
};

beforeEach(() => {
  vi.stubEnv("STORAGE_PUBLIC_BASE_URL", "https://cdn.example.com");
  mocks.listImageAssets.mockResolvedValue([]);
  mocks.getLatestCollectionSync.mockResolvedValue(undefined);
  mocks.isUsernameUnavailable.mockResolvedValue(false);
  mocks.getCollectionFingerprint.mockResolvedValue("fingerprint");
  mocks.getCollectionList.mockResolvedValue(list(FRESH));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

/** Loads a page that should exist, failing the test when it answers not found. */
async function loadPage(options: Parameters<typeof loadCollectionPage>[0]) {
  const page = await loadCollectionPage(options);
  if (page === null) {
    throw new Error("Expected a collection page, got not found");
  }
  return page;
}

describe("loadCollectionPage", () => {
  it("never queues a sync itself, and says a user with no stored copy needs one", async () => {
    mocks.getCollectionList.mockResolvedValue(undefined);

    const page = await loadPage({ username: "alice" });

    expect(page).toMatchObject({
      displayName: "alice",
      items: null,
      fetchedAt: null,
      needsSync: true,
    });
    expect(page.shelves.map((tab) => tab.count)).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(page.sync.state).toBe("idle");
    expect(mocks.requestCollectionSync).not.toHaveBeenCalled();
  });

  it("sends every base game and expansion once, base games with their boxes, without starting a sync", async () => {
    mocks.getLatestCollectionSync.mockResolvedValue(sync("succeeded"));
    mocks.listImageAssets.mockResolvedValue([THUMB]);

    const page = await loadPage({ username: "alice" });

    expect(mocks.requestCollectionSync).not.toHaveBeenCalled();
    expect(page.needsSync).toBe(false);
    expect(page.displayName).toBe("Alice");
    expect(page.sync.state).toBe("succeeded");
    expect(page.items?.map((card) => card.name)).toEqual([
      "CATAN",
      "Azul",
      "Brass",
      "Dune",
      "Catan: Seafarers",
      "Catan: Cities & Knights",
      "Dune: Immortality",
    ]);
    expect(page.tags).toEqual([
      { id: 2072, name: "Dice Rolling" },
      { id: 2008, name: "Trading" },
    ]);
    expect(page.items?.[0]).toEqual({
      bggId: 13,
      name: "CATAN",
      isExpansion: false,
      year: 1995,
      averageRating: null,
      userRating: 8,
      weight: 2.3,
      minPlayers: 1,
      maxPlayers: 4,
      bestPlayerCounts: null,
      tagIds: [2072, 2008],
      minPlayTime: 30,
      maxPlayTime: 60,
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
      baseGameIds: [],
      // A thumbnail alone, its cover not processed yet: the placeholder, at the family box's size.
      box: {
        front: { kind: "pending" },
        model: {
          shape: { kind: "box" },
          size: { width: 265, height: 265, depth: 70 },
          coverAspect: 1,
          sideColor: "#2a2a2e",
          edgeColor: "#1a1a1d",
        },
        frontWidthMm: 265,
        frontHeightMm: 265,
        spineWidthMm: 70,
        spineHeightMm: 265,
      },
      badges: [
        { kind: "owned", label: "Owned" },
        { kind: "rating", label: "Rated 8" },
      ],
    });
    expect(page.items?.[2]?.box?.front).toEqual({ kind: "pending" });
    expect(page.items?.[5]).toMatchObject({
      bggId: 927,
      isExpansion: true,
      baseGameIds: [13],
      box: null,
      badges: [{ kind: "wishlist", label: "Wishlist" }],
    });
    expect(mocks.listImageAssets).toHaveBeenCalledOnce();
    expect(mocks.listImageAssets).toHaveBeenCalledWith("database", {
      bggGameIds: [13, 2, 3, 40, 926, 927, 41],
    });
  });

  it("sends a processed cover with its thumbnail and their real widths, at the box's stored size, never BGG's own image", async () => {
    mocks.getLatestCollectionSync.mockResolvedValue(sync("succeeded"));
    const stored = list(FRESH);
    const catan = stored.items[0];
    if (catan === undefined) {
      throw new Error("No CATAN in the list");
    }
    catan.game = {
      ...catan.game,
      boxWidthMm: 296,
      boxHeightMm: 296,
      boxDepthMm: 72,
      packageShape: "box",
    };
    mocks.getCollectionList.mockResolvedValue(stored);
    mocks.listImageAssets.mockResolvedValue([
      THUMB,
      {
        ...THUMB,
        id: 8,
        kind: "cover",
        storageKey: "covers/13.abc.webp",
        width: 1024,
        height: 1024,
      },
    ]);

    const page = await loadPage({ username: "alice" });

    expect(page.items?.[0]?.box).toEqual({
      front: {
        kind: "cover",
        url: "https://cdn.example.com/covers/13.abc.webp",
        srcSet:
          "https://cdn.example.com/covers/13.abc.thumb.webp 320w, https://cdn.example.com/covers/13.abc.webp 1024w",
      },
      // The cover's sampled colours paint the 3D box's sides.
      model: {
        shape: { kind: "box" },
        size: { width: 296, height: 296, depth: 72 },
        coverAspect: 1,
        sideColor: "#111111",
        edgeColor: "#000000",
      },
      frontWidthMm: 296,
      frontHeightMm: 296,
      spineWidthMm: 72,
      spineHeightMm: 296,
    });
  });

  it("sends the whole list, counting every shelf's base games", async () => {
    const page = await loadPage({ username: "alice" });

    expect(page.items).toHaveLength(7);
    expect(page.shelves).toEqual([
      { shelf: "owned", label: "Owned", count: 2 },
      { shelf: "preordered", label: "Pre-ordered", count: 0 },
      { shelf: "wishlist", label: "Wishlist", count: 1 },
      { shelf: "wantToBuy", label: "Want to buy", count: 0 },
      { shelf: "wantToPlay", label: "Want to play", count: 0 },
      { shelf: "wantInTrade", label: "Want in trade", count: 0 },
      { shelf: "forTrade", label: "For trade", count: 0 },
      { shelf: "previouslyOwned", label: "Previously owned", count: 1 },
    ]);
  });

  it.each([
    ["waiting in the queue", sync("running", { startedAt: null })],
    ["running", sync("running")],
  ])(
    "sends no list while a first sync that has stored nothing is %s",
    async (_state, latest) => {
      mocks.getCollectionList.mockResolvedValue({
        ...list(FRESH),
        collection: { ...list(FRESH).collection, fetchedAt: null },
        items: [],
        expansionLinks: [],
      });
      mocks.getLatestCollectionSync.mockResolvedValue(latest);

      const page = await loadPage({ username: "alice" });

      expect(page.items).toBeNull();
      expect(mocks.listImageAssets).not.toHaveBeenCalled();
    }
  );

  it("sends an empty list once a first sync that stored nothing has ended", async () => {
    mocks.getCollectionList.mockResolvedValue({
      ...list(FRESH),
      collection: { ...list(FRESH).collection, fetchedAt: null },
      items: [],
      expansionLinks: [],
    });
    mocks.getLatestCollectionSync.mockResolvedValue(sync("failed"));

    const page = await loadPage({ username: "alice" });

    expect(page.items).toEqual([]);
  });

  it("answers not found for a name BGG did not know within the hour, or one removed", async () => {
    mocks.getCollectionList.mockResolvedValue(undefined);
    mocks.isUsernameUnavailable.mockResolvedValue(true);

    expect(await loadCollectionPage({ username: "ghost" })).toBeNull();
    expect(mocks.isUsernameUnavailable).toHaveBeenCalledWith("database", {
      username: "ghost",
    });
  });

  it("shows a stale collection and says it needs a sync, without queuing one", async () => {
    mocks.getCollectionList.mockResolvedValue(list(STALE));
    mocks.getLatestCollectionSync.mockResolvedValue(sync("succeeded"));

    const page = await loadPage({ username: "alice" });

    expect(page.items).toHaveLength(7);
    expect(page.needsSync).toBe(true);
    expect(page.sync.state).toBe("succeeded");
    expect(mocks.requestCollectionSync).not.toHaveBeenCalled();
  });

  it("reports the latest sync as it stands", async () => {
    mocks.getCollectionList.mockResolvedValue(undefined);
    mocks.getLatestCollectionSync.mockResolvedValue(sync("failed"));

    const page = await loadPage({ username: "alice" });

    expect(page.sync.state).toBe("failed");
  });
});

describe("loadCollectionIndexable", () => {
  it("indexes a collection with games, whatever its shelves, sort and view", async () => {
    expect(
      await loadCollectionIndexable({
        username: "alice",
        query: query({ shelves: ["forTrade"], sort: "year", view: "spine" }),
      })
    ).toBe(true);
  });

  it("does not index a search or a filter", async () => {
    expect(
      await loadCollectionIndexable({
        username: "alice",
        query: query({ search: "catan" }),
      })
    ).toBe(false);
    expect(
      await loadCollectionIndexable({
        username: "alice",
        query: query({ players: 2 }),
      })
    ).toBe(false);
  });

  it("does not index a collection with no base game on any shelf", async () => {
    mocks.getCollectionList.mockResolvedValue({
      ...list(FRESH),
      items: [],
      expansionLinks: [],
    });

    expect(
      await loadCollectionIndexable({ username: "alice", query: query() })
    ).toBe(false);
  });

  it("does not index a collection never stored and not syncing", async () => {
    mocks.getCollectionList.mockResolvedValue(undefined);
    mocks.getLatestCollectionSync.mockResolvedValue(sync("failed"));

    expect(
      await loadCollectionIndexable({ username: "alice", query: query() })
    ).toBe(false);
  });

  it("does not index a stored collection with nothing on a shelf while a later sync runs", async () => {
    mocks.getCollectionList.mockResolvedValue({
      ...list(FRESH),
      items: [],
      expansionLinks: [],
    });
    mocks.getLatestCollectionSync.mockResolvedValue(sync("running"));

    expect(
      await loadCollectionIndexable({ username: "alice", query: query() })
    ).toBe(false);
  });

  it("leaves a collection indexable while its first sync runs and has stored nothing yet", async () => {
    const stored = list(FRESH);
    mocks.getCollectionList.mockResolvedValue({
      ...stored,
      collection: { ...stored.collection, fetchedAt: null },
      items: [],
      expansionLinks: [],
    });
    mocks.getLatestCollectionSync.mockResolvedValue(sync("running"));

    expect(
      await loadCollectionIndexable({ username: "alice", query: query() })
    ).toBe(true);
  });

  it.each([
    ["waiting in the queue", sync("running", { startedAt: null })],
    ["running", sync("running")],
  ])(
    "leaves a collection indexable while its first sync is %s",
    async (_state, latest) => {
      mocks.getCollectionList.mockResolvedValue(undefined);
      mocks.getLatestCollectionSync.mockResolvedValue(latest);

      expect(
        await loadCollectionIndexable({ username: "alice", query: query() })
      ).toBe(true);
    }
  );
});

describe("loadCollectionGame", () => {
  it("returns null for a game outside the collection, an expansion or an unknown user", async () => {
    expect(
      await loadCollectionGame({ username: "alice", bggId: 9, query: query() })
    ).toBeNull();
    expect(
      await loadCollectionGame({
        username: "alice",
        bggId: 926,
        query: query(),
      })
    ).toBeNull();

    mocks.getCollectionList.mockResolvedValue(undefined);
    expect(
      await loadCollectionGame({
        username: "nobody",
        bggId: 13,
        query: query(),
      })
    ).toBeNull();
  });

  it("places the game in the query's order, with its neighbours, badges and shelves", async () => {
    const state = query({
      shelves: ["owned", "wishlist"],
      sort: "year",
      direction: "desc",
    });

    expect(
      await loadCollectionGame({ username: "alice", bggId: 3, query: state })
    ).toEqual({
      displayName: "Alice",
      query: state,
      flags: shelfFlags(["owned"]),
      badges: [{ kind: "owned", label: "Owned" }],
      position: 2,
      itemCount: 4,
      previous: { bggId: 40, name: "Dune", year: 2019 },
      next: { bggId: 2, name: "Azul", year: 2017 },
    });
  });

  it("has no previous game at the start and no next game at the end", async () => {
    const first = await loadCollectionGame({
      username: "alice",
      bggId: 3,
      query: query(),
    });
    const last = await loadCollectionGame({
      username: "alice",
      bggId: 13,
      query: query(),
    });

    expect(first).toMatchObject({ position: 1, previous: null });
    expect(last).toMatchObject({
      position: 2,
      itemCount: 2,
      previous: { bggId: 3, name: "Brass" },
      next: null,
    });
  });

  it("carries every shelf the game sits on, whichever it was opened on", async () => {
    const stored = list(FRESH);
    mocks.getCollectionList.mockResolvedValue({
      ...stored,
      items: stored.items.map((entry) =>
        entry.game.id === 13
          ? { ...entry, item: item(13, ["previouslyOwned", "wishlist"]) }
          : entry
      ),
    });

    const collectionGame = await loadCollectionGame({
      username: "alice",
      bggId: 13,
      query: query({ shelves: ["previouslyOwned"] }),
    });

    expect(collectionGame?.query.shelves).toEqual(["previouslyOwned"]);
    expect(collectionGame?.flags).toEqual(
      shelfFlags(["previouslyOwned", "wishlist"])
    );
  });

  it("places a game the search leaves out on its own shelf, without the search", async () => {
    const entry = await loadCollectionGame({
      username: "alice",
      bggId: 2,
      query: query({ search: "brass", view: "grid" }),
    });

    expect(entry).toMatchObject({
      query: query({ shelves: ["wishlist"], view: "grid" }),
      position: 1,
      itemCount: 3,
      next: { bggId: 13, name: "CATAN" },
    });
  });
});

describe("the stored collection's cache", () => {
  it("is keyed by the name in lower case and the fingerprint read on this request, and kept a day at most", async () => {
    await loadPage({ username: "ALICE" });

    expect(mocks.getCollectionFingerprint).toHaveBeenCalledWith("database", {
      username: "ALICE",
    });
    expect(mocks.getCollectionList).toHaveBeenCalledWith("database", {
      username: "alice",
    });
    expect(mocks.cacheLife).toHaveBeenCalledWith({
      stale: 300,
      revalidate: 43_200,
      expire: 86_400,
    });
  });

  it("is not read for a user with nothing stored", async () => {
    mocks.getCollectionFingerprint.mockResolvedValue(undefined);

    expect((await loadPage({ username: "alice" })).items).toBeNull();
    expect(mocks.getCollectionList).not.toHaveBeenCalled();
  });

  it("counts the covers still to come, and needs a sync for a copy of an earlier data version", async () => {
    const stored = list(FRESH);
    mocks.getCollectionList.mockResolvedValue({
      ...stored,
      collection: {
        ...stored.collection,
        dataVersion: COLLECTION_DATA_VERSION - 1,
      },
    });

    const page = await loadPage({ username: "alice" });

    expect(page.sync.coversPending).toBe(4);
    expect(page.needsSync).toBe(true);
  });
});

describe("loadOwnerExpansions", () => {
  it("lists the owner's expansions on the chosen shelves, by name, with thumbnails and badges", async () => {
    mocks.listImageAssets.mockResolvedValue([{ ...THUMB, bggGameId: 927 }]);

    const expansions = await loadOwnerExpansions({
      username: "alice",
      baseGameId: 13,
      query: query({ shelves: ["owned", "wishlist"] }),
    });

    expect(expansions).toEqual([
      {
        bggId: 927,
        name: "Catan: Cities & Knights",
        year: 2020,
        thumbUrl: "https://cdn.example.com/covers/13.abc.thumb.webp",
        flags: shelfFlags(["wishlist"]),
        badges: [{ kind: "wishlist", label: "Wishlist" }],
      },
      {
        bggId: 926,
        name: "Catan: Seafarers",
        year: 2020,
        thumbUrl: "https://cf.geekdo-images.com/926.thumb.jpg",
        flags: shelfFlags(["owned"]),
        badges: [{ kind: "owned", label: "Owned" }],
      },
    ]);
  });

  it("leaves out the expansions on shelves not chosen", async () => {
    const expansions = await loadOwnerExpansions({
      username: "alice",
      baseGameId: 13,
      query: query(),
    });

    expect(expansions.map((expansion) => expansion.name)).toEqual([
      "Catan: Seafarers",
    ]);
  });

  it("is empty when none sits on a chosen shelf", async () => {
    expect(
      await loadOwnerExpansions({
        username: "alice",
        baseGameId: 3,
        query: query(),
      })
    ).toEqual([]);
  });

  it("is empty for a game that is not a base game of the collection", async () => {
    expect(
      await loadOwnerExpansions({
        username: "alice",
        baseGameId: 999,
        query: query(),
      })
    ).toEqual([]);
  });
});

describe("loadCollectionExpansion", () => {
  it("returns null for a game that is not one of the owner's expansions", async () => {
    expect(
      await loadCollectionExpansion({ username: "alice", bggId: 13 })
    ).toBeNull();
    expect(
      await loadCollectionExpansion({ username: "alice", bggId: 9 })
    ).toBeNull();
  });

  it("returns the owner's flags and the base games to link back to", async () => {
    expect(
      await loadCollectionExpansion({ username: "alice", bggId: 927 })
    ).toEqual({
      displayName: "Alice",
      firstShelf: "wishlist",
      flags: shelfFlags(["wishlist"]),
      badges: [{ kind: "wishlist", label: "Wishlist" }],
      baseGames: [{ bggId: 13, name: "CATAN" }],
    });
  });
});

describe("loadCollectionTagIds", () => {
  it("lists each tag the stored base games have once", async () => {
    expect(await loadCollectionTagIds({ username: "alice" })).toEqual([
      2072, 2008,
    ]);
  });
});

describe("loadCollectionSummary", () => {
  function shelfGame(id: number, name: string): ShelfGame {
    return {
      id,
      name,
      thumbUrlRaw: `https://cf.geekdo-images.com/${id}.thumb.jpg`,
    };
  }

  function wall(games: ShelfGame[]): CollectionShelfGames {
    return { displayName: "Alice", games };
  }

  it("takes the covers in the wall's default order, by name", async () => {
    mocks.getCollectionShelf.mockResolvedValue(
      wall([shelfGame(3, "Wingspan"), shelfGame(1, "azul")])
    );

    expect(
      (await loadCollectionSummary({ username: "alice" }))?.coverUrls
    ).toEqual([
      "https://cf.geekdo-images.com/1.thumb.jpg",
      "https://cf.geekdo-images.com/3.thumb.jpg",
    ]);
  });

  it("returns null for a collection never stored", async () => {
    mocks.getCollectionShelf.mockResolvedValue(undefined);

    expect(await loadCollectionSummary({ username: "alice" })).toBeNull();
  });

  it("summarises the main wall with BGG's thumbnails and starts no sync", async () => {
    mocks.getCollectionShelf.mockResolvedValue(
      wall([
        shelfGame(1, "Azul"),
        { ...shelfGame(2, "CATAN"), thumbUrlRaw: null },
      ])
    );

    expect(await loadCollectionSummary({ username: "alice" })).toEqual({
      displayName: "Alice",
      itemCount: 2,
      coverUrls: ["https://cf.geekdo-images.com/1.thumb.jpg"],
    });
    expect(mocks.getCollectionShelf).toHaveBeenCalledWith("database", {
      username: "alice",
      shelf: "owned",
    });
    expect(mocks.requestCollectionSync).not.toHaveBeenCalled();
  });
});
