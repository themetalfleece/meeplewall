import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bggTags } from "../schema/bgg-tags.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import { getCollectionList, upsertCollection } from "./collections.ts";
import { upsertGame } from "./games.ts";
import { listGameTags } from "./tags.ts";

const serverUrl = await resolveTestServerUrl();

const COOPERATIVE = { id: 2023, name: "Cooperative Game" };
const HAND_MANAGEMENT = { id: 2040, name: "Hand Management" };
const TRADING = { id: 2008, name: "Trading" };

describe.skipIf(serverUrl === undefined)("game tags", () => {
  const database = useTestDatabase(serverUrl);

  it("stores a game's tags in BGG's order, one listed twice once", async () => {
    await upsertGame(database(), {
      game: { id: 1, name: "Pandemic" },
      tags: [HAND_MANAGEMENT, COOPERATIVE, HAND_MANAGEMENT],
    });

    expect(await listGameTags(database(), { gameId: 1 })).toEqual([
      HAND_MANAGEMENT,
      COOPERATIVE,
    ]);
    expect(await listGameTags(database(), { gameId: 2 })).toEqual([]);
  });

  it("replaces them on a refetch, keeps them when none are given, and takes up a new name", async () => {
    await upsertGame(database(), {
      game: { id: 1, name: "Pandemic" },
      tags: [HAND_MANAGEMENT, COOPERATIVE],
    });
    await upsertGame(database(), { game: { id: 1, name: "Pandemic" } });
    expect(await listGameTags(database(), { gameId: 1 })).toHaveLength(2);

    const renamed = { ...COOPERATIVE, name: "Co-operative Play" };
    await upsertGame(database(), {
      game: { id: 1, name: "Pandemic" },
      tags: [renamed],
    });

    expect(await listGameTags(database(), { gameId: 1 })).toEqual([renamed]);
    const stored = await database()
      .select()
      .from(bggTags)
      .where(eq(bggTags.id, COOPERATIVE.id));
    expect(stored).toEqual([renamed]);
  });

  it("stores two games that share tags in opposite orders at once", async () => {
    const shared = [COOPERATIVE, HAND_MANAGEMENT, TRADING];

    await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        upsertGame(database(), {
          game: { id: index + 1, name: `Game ${index + 1}` },
          tags: index % 2 === 0 ? shared : shared.toReversed(),
        })
      )
    );

    expect(await listGameTags(database(), { gameId: 12 })).toEqual(
      shared.toReversed()
    );
  });

  it("lists a name BGG files as a category and a mechanic once, under one id on every game", async () => {
    const category = { id: 1045, name: "Memory" };
    const mechanic = { id: 2047, name: "Memory" };
    await upsertGame(database(), {
      game: { id: 1, name: "Simon" },
      tags: [category, TRADING, mechanic],
    });
    await upsertGame(database(), {
      game: { id: 2, name: "Hanabi" },
      tags: [mechanic],
    });
    await upsertCollection(database(), {
      username: "ann",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [
        { bggGameId: 1, owned: true, sortIndex: 0 },
        { bggGameId: 2, owned: true, sortIndex: 1 },
      ],
    });

    expect(await listGameTags(database(), { gameId: 1 })).toEqual([
      category,
      TRADING,
    ]);
    expect(await listGameTags(database(), { gameId: 2 })).toEqual([category]);
    const list = await getCollectionList(database(), { username: "ann" });
    expect(list?.gameTags).toEqual([
      { gameId: 1, tagId: 1045, name: "Memory" },
      { gameId: 1, tagId: 2008, name: "Trading" },
      { gameId: 2, tagId: 1045, name: "Memory" },
    ]);
  });

  it("gives a mechanic its category's id before any game brought the category", async () => {
    await upsertGame(database(), {
      game: { id: 1, name: "Skull" },
      tags: [{ id: 2915, name: "Negotiation" }],
    });

    expect(await listGameTags(database(), { gameId: 1 })).toEqual([
      { id: 1026, name: "Negotiation" },
    ]);
  });

  it("lists a name BGG spells two ways once, as its category does", async () => {
    await upsertGame(database(), {
      game: { id: 1, name: "Bananagrams" },
      tags: [
        { id: 1037, name: "Real-time" },
        { id: 2831, name: "Real-Time" },
      ],
    });
    await upsertGame(database(), {
      game: { id: 2, name: "Telestrations" },
      tags: [{ id: 2831, name: "Real-Time" }],
    });

    const merged = [{ id: 1037, name: "Real-time" }];
    expect(await listGameTags(database(), { gameId: 1 })).toEqual(merged);
    expect(await listGameTags(database(), { gameId: 2 })).toEqual(merged);
  });

  it("lists a collection's base games' tags, and none of its expansions'", async () => {
    await upsertGame(database(), {
      game: { id: 1, name: "Pandemic" },
      tags: [HAND_MANAGEMENT, COOPERATIVE],
    });
    await upsertGame(database(), {
      game: { id: 2, name: "On the Brink", type: "expansion" },
      tags: [COOPERATIVE],
    });
    await upsertGame(database(), {
      game: { id: 3, name: "Not in the collection" },
      tags: [TRADING],
    });
    await upsertCollection(database(), {
      username: "ann",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [
        { bggGameId: 1, owned: true, sortIndex: 0 },
        { bggGameId: 2, owned: true, sortIndex: 1 },
      ],
    });

    const list = await getCollectionList(database(), { username: "ann" });

    expect(list?.gameTags).toEqual([
      { gameId: 1, tagId: 2040, name: "Hand Management" },
      { gameId: 1, tagId: 2023, name: "Cooperative Game" },
    ]);
  });
});
