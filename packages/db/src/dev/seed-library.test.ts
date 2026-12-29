import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getCollectionByUsername } from "../repositories/collections.ts";
import { getGame, listGameLinks } from "../repositories/games.ts";
import { listGameTags } from "../repositories/tags.ts";
import { bggGames } from "../schema/bgg-games.ts";
import { PACKAGE_SHAPES } from "../schema/package-shape.ts";
import { COLLECTION_SHELVES, isOnShelf } from "../shelves.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import { SEED_USERNAME } from "./seed-data.ts";
import { isSyncedGame, listSeedCovers, seedLibrary } from "./seed-library.ts";
import { LIBRARY_GAMES, LIBRARY_MECHANICS } from "./seed-library-data.ts";

const ROOT = 237_182;
const RIVERFOLK = 241_386;

describe("the seeded library's data", () => {
  it("names every mechanic and holds each game once", () => {
    const ids = LIBRARY_GAMES.map(({ id }) => id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const { mechanics, name } of LIBRARY_GAMES) {
      expect(
        mechanics.filter((id) => !LIBRARY_MECHANICS.has(id)),
        name
      ).toEqual([]);
    }
  });

  it("spreads over play times, weights, player counts, priorities and shapes", () => {
    const longest = LIBRARY_GAMES.map(({ minutes }) => minutes[1]);
    const weights = LIBRARY_GAMES.map(({ weight }) => weight);
    const priorities = new Set(
      LIBRARY_GAMES.map(({ wishlistPriority }) => wishlistPriority)
    );
    const shapes = new Set(LIBRARY_GAMES.map(({ shape }) => shape));

    expect(longest).toContain(15);
    expect(longest).toContain(480);
    expect(longest).toContain(null);
    expect(Math.min(...weights)).toBeLessThan(1.2);
    expect(Math.max(...weights)).toBeGreaterThan(4.5);
    expect(
      new Set(LIBRARY_GAMES.flatMap(({ bestAt }) => bestAt)).size
    ).toBeGreaterThan(7);
    expect(priorities).toEqual(new Set([undefined, 1, 2, 3, 4, 5]));
    expect([...shapes].every((shape) => shape !== "pouch")).toBe(true);
    expect(PACKAGE_SHAPES).toEqual(
      expect.arrayContaining([...shapes].filter((shape) => shape !== undefined))
    );
  });

  it("draws covers upright and landscape, and leaves some games without", () => {
    const covers = listSeedCovers();

    expect(covers.length).toBeLessThan(LIBRARY_GAMES.length + 5);
    expect(covers.some(({ widthMm, heightMm }) => widthMm > heightMm)).toBe(
      true
    );
    expect(covers.some(({ widthMm, heightMm }) => widthMm < heightMm)).toBe(
      true
    );
  });
});

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("seedLibrary", () => {
  const database = useTestDatabase(serverUrl);

  // One run after another, so with the machine busy it needs more than the default 5 seconds.
  it("fills every shelf of seed-user, and a second run keeps what a sync has stored since", {
    timeout: 60_000,
  }, async () => {
    const first = await seedLibrary(database());
    await database()
      .update(bggGames)
      .set({ imageUrlRaw: "https://cf.example.com/pic1.jpg", weight: 1 })
      .where(eq(bggGames.id, ROOT));

    expect(await seedLibrary(database())).toEqual(first);

    expect(await getGame(database(), { bggId: ROOT })).toMatchObject({
      weight: 1,
    });
    expect(first.gameCount).toBeGreaterThan(100);
    expect(first.expansionCount).toBeGreaterThan(10);
    const collection = await getCollectionByUsername(database(), {
      username: SEED_USERNAME,
    });
    const items = collection?.items ?? [];
    expect(items).toHaveLength(first.gameCount);
    for (const shelf of COLLECTION_SHELVES) {
      expect(
        items.some(({ item }) => isOnShelf({ item, shelf })),
        shelf
      ).toBe(true);
    }
    expect(
      (await listGameTags(database(), { gameId: ROOT })).length
    ).toBeGreaterThan(3);
    expect(
      await listGameLinks(database(), {
        gameIds: [RIVERFOLK],
        kind: "expansion_for",
      })
    ).toMatchObject([{ linkedId: ROOT, linkedName: "Root" }]);
  });
});

describe("isSyncedGame", () => {
  it("tells BGG's own image from a drawn cover and from none", () => {
    expect(isSyncedGame({ imageUrlRaw: null })).toBe(false);
    expect(
      isSyncedGame({
        imageUrlRaw: "http://localhost:9000/m/seed-covers/13.svg",
      })
    ).toBe(false);
    expect(isSyncedGame({ imageUrlRaw: "https://cf.example.com/a.jpg" })).toBe(
      true
    );
  });
});
