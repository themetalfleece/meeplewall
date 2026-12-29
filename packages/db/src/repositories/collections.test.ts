import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  SEED_COLLECTION,
  SEED_EXPANSION,
  SEED_EXPANSION_ITEM,
  SEED_GAMES,
  SEED_LINKS,
  SEED_USERNAME,
} from "../dev/seed-data.ts";
import { collectionItems } from "../schema/collection-items.ts";
import { userCollections } from "../schema/user-collections.ts";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "../testing/vitest.ts";
import {
  type CollectionItemInput,
  getCollectionByUsername,
  getCollectionCopy,
  getCollectionFingerprint,
  getCollectionList,
  getCollectionShelf,
  listCollectionItems,
  listPendingCoverIds,
  readCollectionGamePlace,
  upsertCollection,
  writeCollectionItems,
} from "./collections.ts";
import { type GameInput, upsertGame } from "./games.ts";
import {
  isCoverPending,
  recordCoverGiveUp,
  saveImageAssets,
} from "./image-assets.ts";
import { ensureUser, findUser, recordCollectionView } from "./users.ts";

const serverUrl = await resolveTestServerUrl();

const FETCHED_AT = new Date("2026-01-02T03:04:05.000Z");

function seedGameAt(index: number) {
  const game = SEED_GAMES[index];
  if (game === undefined) {
    throw new Error(`The seed data has no game at ${index}`);
  }
  return game;
}

describe.skipIf(serverUrl === undefined)("collections", () => {
  const database = useTestDatabase(serverUrl);

  async function seedGames() {
    for (const game of SEED_GAMES) {
      await upsertGame(database(), { game });
    }
  }

  describe("getCollectionByUsername", () => {
    it("returns undefined for an unknown user", async () => {
      expect(
        await getCollectionByUsername(database(), { username: "nobody" })
      ).toBeUndefined();
    });

    it("returns undefined for a known user that was never synced", async () => {
      await seedGames();
      await upsertCollection(database(), {
        username: "other",
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [],
      });

      expect(
        await getCollectionByUsername(database(), { username: SEED_USERNAME })
      ).toBeUndefined();
    });

    it("returns the items in sort order with their games, matching the username in any case", async () => {
      await seedGames();
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [...SEED_COLLECTION].reverse(),
      });

      const result = await getCollectionByUsername(database(), {
        username: SEED_USERNAME.toUpperCase(),
      });

      expect(result?.collection).toMatchObject({
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        itemCount: SEED_COLLECTION.length,
      });
      expect(result?.items.map(({ game }) => game.id)).toEqual(
        SEED_GAMES.map((game) => game.id)
      );
      expect(result?.items[0]?.item.wantToPlay).toBe(true);
    });
  });

  describe("getCollectionShelf", () => {
    it("reads the base games on the one shelf, matching the username in any case", async () => {
      await seedGames();
      await upsertGame(database(), { game: SEED_EXPANSION });
      const [first, second] = [seedGameAt(0), seedGameAt(1)];
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [
          { bggGameId: first.id, owned: true, sortIndex: 0 },
          { bggGameId: second.id, wishlist: true, sortIndex: 1 },
          { bggGameId: SEED_EXPANSION.id, owned: true, sortIndex: 2 },
        ],
      });
      const username = SEED_USERNAME.toUpperCase();

      expect(
        await getCollectionShelf(database(), { username, shelf: "owned" })
      ).toEqual({
        displayName: SEED_USERNAME,
        games: [
          {
            id: first.id,
            name: first.name,
            thumbUrlRaw: first.thumbUrlRaw ?? null,
          },
        ],
      });
      expect(
        (await getCollectionShelf(database(), { username, shelf: "wishlist" }))
          ?.games
      ).toMatchObject([{ id: second.id }]);
    });

    it("tells an empty shelf from a collection never stored", async () => {
      await ensureUser(database(), { username: "unsynced" });
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [],
      });

      expect(
        await getCollectionShelf(database(), {
          username: SEED_USERNAME,
          shelf: "owned",
        })
      ).toEqual({ displayName: SEED_USERNAME, games: [] });
      for (const username of ["unsynced", "nobody"]) {
        expect(
          await getCollectionShelf(database(), { username, shelf: "owned" })
        ).toBeUndefined();
      }
    });
  });

  describe("getCollectionFingerprint", () => {
    function fingerprint() {
      return getCollectionFingerprint(database(), {
        username: SEED_USERNAME.toUpperCase(),
      });
    }

    async function storeOne() {
      const [game] = SEED_GAMES;
      if (game === undefined) {
        throw new Error("The seed data needs a game");
      }
      await upsertGame(database(), { game: { ...game, imageUrlRaw: "cover" } });
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [{ bggGameId: game.id, owned: true, sortIndex: 0 }],
      });

      return game;
    }

    it("is undefined without a collection, and the same until something in it is written", async () => {
      expect(await fingerprint()).toBeUndefined();

      await storeOne();
      const first = await fingerprint();
      const viewed = await recordCollectionView(database(), {
        username: SEED_USERNAME,
        minIntervalSeconds: 0,
      });
      expect(viewed).toBe(true);

      expect(first).toEqual(expect.any(String));
      expect(await fingerprint()).toBe(first);
    });

    it("changes with an item, a game, an image and a correction by hand, and not with another game", async () => {
      const game = await storeOne();
      const seen = [await fingerprint()];

      await database().update(collectionItems).set({ owned: false });
      seen.push(await fingerprint());
      await upsertGame(database(), { game: { id: game.id, name: "Renamed" } });
      seen.push(await fingerprint());
      await saveImageAssets(database(), {
        bggGameId: game.id,
        sourceUrl: "cover",
        images: [
          {
            kind: "cover",
            storageKey: "covers/1.webp",
            contentType: "image/webp",
            width: 600,
            height: 600,
            byteSize: 1,
            sideColor: null,
            edgeColor: null,
          },
        ],
      });
      seen.push(await fingerprint());
      await database().execute(sql`update bgg_games set box_width_mm = 123`);
      seen.push(await fingerprint());

      await upsertGame(database(), {
        game: { id: game.id, name: "Renamed" },
        links: [{ linkedId: 5, kind: "expansion_for", linkedName: "Base" }],
        tags: [{ id: 3, name: "Hand Management" }],
      });
      seen.push(await fingerprint());
      await database().execute(sql`update bgg_tags set name = 'Hands'`);
      seen.push(await fingerprint());
      await database().execute(sql`update bgg_game_tags set position = 7`);
      seen.push(await fingerprint());
      await database().execute(sql`delete from bgg_game_links`);
      seen.push(await fingerprint());

      expect(new Set(seen).size).toBe(seen.length);
      await upsertGame(database(), { game: { id: 999_999, name: "Other" } });
      expect(await fingerprint()).toBe(seen.at(-1));
    });
  });

  describe("listPendingCoverIds", () => {
    it("lists the base games whose cover is still to come, and no other", async () => {
      const games: GameInput[] = [
        { id: 1, name: "Waiting", imageUrlRaw: "a.jpg" },
        { id: 2, name: "No image", imageUrlRaw: null },
        { id: 3, name: "Stored", imageUrlRaw: "c.jpg" },
        { id: 4, name: "Given up", imageUrlRaw: "d.jpg" },
        { id: 5, name: "Pouch", imageUrlRaw: "e.jpg", packageShape: "pouch" },
        { id: 6, name: "Extra", imageUrlRaw: "f.jpg", type: "expansion" },
        { id: 7, name: "Elsewhere", imageUrlRaw: "g.jpg" },
        {
          id: 9,
          name: "Pouch with its cutout",
          imageUrlRaw: "h.jpg",
          packageShape: "pouch",
          packageShapeParams: {
            cutout: "cutout.webp",
            outline: {
              aspect: 1,
              points: [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
            },
          },
        },
      ];
      for (const game of games) {
        await upsertGame(database(), { game });
      }
      await recordCoverGiveUp(database(), { bggGameId: 4, sourceUrl: "d.jpg" });
      await saveImageAssets(database(), {
        bggGameId: 3,
        sourceUrl: "c.jpg",
        images: [
          {
            kind: "cover",
            storageKey: "covers/3.webp",
            contentType: "image/webp",
            width: 600,
            height: 600,
            byteSize: 1,
            sideColor: null,
            edgeColor: null,
          },
        ],
      });
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [1, 2, 3, 4, 5, 6, 9].map((bggGameId) => ({
          bggGameId,
          owned: true,
          sortIndex: bggGameId,
        })),
      });

      expect(
        await listPendingCoverIds(database(), {
          username: SEED_USERNAME.toUpperCase(),
        })
      ).toEqual([1, 5]);
      const pending = await Promise.all(
        [1, 2, 3, 4, 5, 7, 8, 9].map((bggGameId) =>
          isCoverPending(database(), { bggGameId })
        )
      );
      expect(pending).toEqual([
        true,
        false,
        false,
        false,
        true,
        true,
        false,
        false,
      ]);
    });
  });

  describe("getCollectionCopy", () => {
    it("is when a sync stored the collection, matching any case, and undefined otherwise", async () => {
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [],
      });

      expect(
        await getCollectionCopy(database(), {
          username: SEED_USERNAME.toUpperCase(),
        })
      ).toEqual({ fetchedAt: FETCHED_AT, dataVersion: 1 });
      expect(
        await getCollectionCopy(database(), { username: "nobody" })
      ).toBeUndefined();
    });

    it("is undefined while the first sync has not finished", async () => {
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [],
      });
      await database().update(userCollections).set({ fetchedAt: null });

      expect(
        await getCollectionCopy(database(), { username: SEED_USERNAME })
      ).toBeUndefined();
    });
  });

  describe("readCollectionGamePlace", () => {
    async function storeSeedCollection() {
      await seedGames();
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [...SEED_COLLECTION],
      });
    }

    it("is lacks_game for a game a stored collection holds no item of, matching the username in any case", async () => {
      await storeSeedCollection();

      expect(
        await readCollectionGamePlace(database(), {
          username: SEED_USERNAME.toUpperCase(),
          bggGameId: 999_999,
        })
      ).toBe("lacks_game");
    });

    it("is holds_game for a game the stored collection holds", async () => {
      await storeSeedCollection();

      expect(
        await readCollectionGamePlace(database(), {
          username: SEED_USERNAME,
          bggGameId: seedGameAt(0).id,
        })
      ).toBe("holds_game");
    });

    it("is no_user when no user is stored under the name, whoever else is", async () => {
      await storeSeedCollection();

      expect(
        await readCollectionGamePlace(database(), {
          username: "nobody",
          bggGameId: seedGameAt(0).id,
        })
      ).toBe("no_user");
    });

    it("is not_stored_to_end for a stored user with no collection row, whatever the game", async () => {
      await ensureUser(database(), { username: SEED_USERNAME });

      expect(
        await readCollectionGamePlace(database(), {
          username: SEED_USERNAME,
          bggGameId: 999_999,
        })
      ).toBe("not_stored_to_end");
    });

    it("is not_stored_to_end while the first sync has not stored the collection to the end, even for a game it holds", async () => {
      await storeSeedCollection();
      await database().update(userCollections).set({ fetchedAt: null });

      for (const bggGameId of [999_999, seedGameAt(0).id]) {
        expect(
          await readCollectionGamePlace(database(), {
            username: SEED_USERNAME,
            bggGameId,
          })
        ).toBe("not_stored_to_end");
      }
    });
  });

  describe("upsertCollection", () => {
    it("replaces the previous items instead of merging them", async () => {
      await seedGames();
      const upsert = (items: typeof SEED_COLLECTION) =>
        upsertCollection(database(), {
          username: SEED_USERNAME,
          source: "xmlapi2",
          fetchedAt: FETCHED_AT,
          items,
        });
      const first = await upsert(SEED_COLLECTION);

      const second = await upsert(SEED_COLLECTION.slice(0, 1));

      expect(second.id).toBe(first.id);
      const result = await getCollectionByUsername(database(), {
        username: SEED_USERNAME,
      });
      expect(result?.items).toHaveLength(1);
      expect(result?.collection.itemCount).toBe(1);
    });

    it("stores an empty collection", async () => {
      const collection = await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [],
      });

      expect(collection.itemCount).toBe(0);
    });

    it("keeps the first entry when a game is listed twice", async () => {
      await seedGames();
      const [firstItem] = SEED_COLLECTION;
      if (firstItem === undefined) {
        throw new Error("The seed collection is empty");
      }

      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [firstItem, { ...firstItem, sortIndex: 99 }],
      });

      const result = await getCollectionByUsername(database(), {
        username: SEED_USERNAME,
      });
      expect(result?.items.map(({ item }) => item.sortIndex)).toEqual([
        firstItem.sortIndex,
      ]);
      expect(result?.collection.itemCount).toBe(1);
    });

    it("records the sync time on the user", async () => {
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [],
      });

      const user = await findUser(database(), { username: SEED_USERNAME });
      expect(user?.lastSyncedAt).toEqual(FETCHED_AT);
    });

    it("rejects an item whose game is not stored, leaving nothing behind", async () => {
      await expect(
        upsertCollection(database(), {
          username: SEED_USERNAME,
          source: "xmlapi2",
          fetchedAt: FETCHED_AT,
          items: [{ bggGameId: 424_242, sortIndex: 0 }],
        })
      ).rejects.toThrow();

      expect(
        await findUser(database(), { username: SEED_USERNAME })
      ).toBeUndefined();
    });
  });

  describe("writeCollectionItems", () => {
    const CATAN = seedGameAt(0);
    const CARCASSONNE = seedGameAt(1);
    const THIRD = seedGameAt(2);

    async function userId() {
      return (await ensureUser(database(), { username: SEED_USERNAME })).id;
    }

    it("starts an unfetched collection and adds to it, keeping the items not given", async () => {
      await seedGames();
      const id = await userId();

      await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [{ bggGameId: CATAN.id, sortIndex: 0 }],
      });
      const collection = await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [
          { bggGameId: CARCASSONNE.id, sortIndex: 0, wishlist: true },
          { bggGameId: CATAN.id, sortIndex: 1, owned: true },
        ],
      });

      expect(collection).toMatchObject({ fetchedAt: null, itemCount: 2 });
      expect(
        (await listCollectionItems(database(), { userId: id }))
          .map(({ bggGameId, sortIndex, owned, wishlist }) => ({
            bggGameId,
            sortIndex,
            owned,
            wishlist,
          }))
          .sort((first, second) => first.sortIndex - second.sortIndex)
      ).toEqual([
        {
          bggGameId: CARCASSONNE.id,
          sortIndex: 0,
          owned: false,
          wishlist: true,
        },
        { bggGameId: CATAN.id, sortIndex: 1, owned: true, wishlist: false },
      ]);
    });

    it("on the last write removes every item not given and records when it was fetched", async () => {
      await seedGames();
      const id = await userId();
      await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [
          { bggGameId: CATAN.id, sortIndex: 0 },
          { bggGameId: THIRD.id, sortIndex: 1 },
        ],
      });

      const collection = await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [{ bggGameId: CARCASSONNE.id, sortIndex: 0 }],
        fetchedAt: FETCHED_AT,
      });

      expect(collection).toMatchObject({ fetchedAt: FETCHED_AT, itemCount: 1 });
      expect(
        (await listCollectionItems(database(), { userId: id })).map(
          ({ bggGameId }) => bggGameId
        )
      ).toEqual([CARCASSONNE.id]);
      expect(
        (await findUser(database(), { username: SEED_USERNAME }))?.lastSyncedAt
      ).toEqual(FETCHED_AT);
    });

    /** The transaction that last wrote each stored item, by game id. */
    async function itemWriters(): Promise<Map<number, string>> {
      const rows = await database()
        .select({
          bggGameId: collectionItems.bggGameId,
          writer: sql<string>`${collectionItems}.xmin::text`,
        })
        .from(collectionItems);

      return new Map(rows.map(({ bggGameId, writer }) => [bggGameId, writer]));
    }

    it("writes an item again only when one of its fields changed", async () => {
      await seedGames();
      const id = await userId();
      const kept = { bggGameId: CATAN.id, owned: true, sortIndex: 0 };
      const base = { bggGameId: CARCASSONNE.id, sortIndex: 1 };
      const write = (items: CollectionItemInput[]) =>
        writeCollectionItems(database(), {
          userId: id,
          source: "xmlapi2",
          items,
        });
      const changes: Omit<CollectionItemInput, "bggGameId" | "sortIndex">[] = [
        { owned: true },
        { previouslyOwned: true },
        { forTrade: true },
        { wantInTrade: true },
        { wantToPlay: true },
        { wantToBuy: true },
        { wishlist: true },
        { wishlistPriority: 2 },
        { preordered: true },
        { userRating: 7.5 },
      ];
      await write([kept, base]);

      for (const change of changes) {
        await write([kept, base]);
        const before = await itemWriters();
        await write([kept, { ...base, ...change }]);
        const after = await itemWriters();

        expect(after.get(kept.bggGameId)).toBe(before.get(kept.bggGameId));
        expect(after.get(base.bggGameId), JSON.stringify(change)).not.toBe(
          before.get(base.bggGameId)
        );
        expect(
          (await listCollectionItems(database(), { userId: id })).find(
            ({ bggGameId }) => bggGameId === base.bggGameId
          )
        ).toMatchObject(change);
      }
    });

    it("leaves an item whose place alone moved until the last write, which sets every place", async () => {
      await seedGames();
      const id = await userId();
      const write = ({ fetchedAt }: { fetchedAt?: Date }) =>
        writeCollectionItems(database(), {
          userId: id,
          source: "xmlapi2",
          items: [
            { bggGameId: CARCASSONNE.id, sortIndex: 0 },
            { bggGameId: CATAN.id, sortIndex: 1 },
          ],
          fetchedAt,
        });
      const placeOfCatan = async () =>
        (await listCollectionItems(database(), { userId: id })).find(
          ({ bggGameId }) => bggGameId === CATAN.id
        )?.sortIndex;
      await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [{ bggGameId: CATAN.id, sortIndex: 0 }],
      });
      const before = await itemWriters();

      await write({});
      expect((await itemWriters()).get(CATAN.id)).toBe(before.get(CATAN.id));

      await write({ fetchedAt: FETCHED_AT });
      expect(await placeOfCatan()).toBe(1);
    });

    it("waits for a write halfway through, then compares with what that one stored", async () => {
      await seedGames();
      const id = await userId();
      const write = ({ owned }: { owned: boolean }) =>
        writeCollectionItems(database(), {
          userId: id,
          source: "xmlapi2",
          items: [{ bggGameId: CATAN.id, owned, sortIndex: 0 }],
        });
      await write({ owned: true });

      const writes: Promise<unknown>[] = [];
      await database().transaction(async (transaction) => {
        // Holds the first write at its item, after it has compared and before it has stored.
        await transaction.select().from(collectionItems).for("update");
        writes.push(write({ owned: false }));
        await waitForBlockedQueries({ database: database(), count: 1 });
        writes.push(write({ owned: true }));
        await waitForBlockedQueries({ database: database(), count: 2 });
      });
      await Promise.all(writes);

      expect(
        await listCollectionItems(database(), { userId: id })
      ).toMatchObject([{ bggGameId: CATAN.id, owned: true }]);
    });

    it("on the last write with no items empties the collection", async () => {
      await seedGames();
      const id = await userId();
      await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [{ bggGameId: CATAN.id, sortIndex: 0 }],
      });

      const collection = await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [],
        fetchedAt: FETCHED_AT,
      });

      expect(collection.itemCount).toBe(0);
      expect(await listCollectionItems(database(), { userId: id })).toEqual([]);
    });

    it("keeps an earlier fetch time on a write that is not the last", async () => {
      await seedGames();
      const id = await userId();
      await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [],
        fetchedAt: FETCHED_AT,
      });

      const collection = await writeCollectionItems(database(), {
        userId: id,
        source: "xmlapi2",
        items: [{ bggGameId: CATAN.id, sortIndex: 0 }],
      });

      expect(collection.fetchedAt).toEqual(FETCHED_AT);
    });

    // Postgres binds at most 65,535 values a statement.
    it.each([
      { bound: "written", itemCount: 5_042 },
      { bound: "kept", itemCount: 65_536 },
    ])(
      "stores $itemCount items, more than one statement can bind when $bound, and removes the one not given",
      async ({ itemCount }) => {
        await database().execute(sql`
        insert into bgg_games (id, name)
        select id, 'Game ' || id from generate_series(1, ${itemCount + 1}::int) as id
      `);
        const id = await userId();
        await writeCollectionItems(database(), {
          userId: id,
          source: "xmlapi2",
          items: [{ bggGameId: itemCount + 1, sortIndex: 0 }],
        });

        const collection = await writeCollectionItems(database(), {
          userId: id,
          source: "xmlapi2",
          items: Array.from({ length: itemCount }, (_, index) => ({
            bggGameId: index + 1,
            owned: true,
            previouslyOwned: false,
            forTrade: false,
            wantInTrade: false,
            wantToPlay: false,
            wantToBuy: false,
            wishlist: false,
            wishlistPriority: null,
            preordered: false,
            userRating: null,
            sortIndex: index,
          })),
          fetchedAt: FETCHED_AT,
        });

        expect(collection).toMatchObject({ fetchedAt: FETCHED_AT, itemCount });
        const stored = await listCollectionItems(database(), { userId: id });
        expect(
          stored
            .map(({ bggGameId }) => bggGameId)
            .sort((first, second) => first - second)
        ).toEqual(Array.from({ length: itemCount }, (_, index) => index + 1));
      }
    );
  });

  describe("expansions in a collection", () => {
    async function seedWithExpansion() {
      await seedGames();
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: SEED_LINKS.get(SEED_EXPANSION.id) ?? [],
      });

      return upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items: [...SEED_COLLECTION, SEED_EXPANSION_ITEM],
      });
    }

    it("stores the expansion's item but counts base games only", async () => {
      const collection = await seedWithExpansion();

      const stored = await database()
        .select({ bggGameId: collectionItems.bggGameId })
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, collection.id));
      expect(stored.map((item) => item.bggGameId)).toContain(SEED_EXPANSION.id);
      expect(collection.itemCount).toBe(SEED_GAMES.length);
    });

    it("deletes the items of base games and expansions alike with their collection", async () => {
      const collection = await seedWithExpansion();

      await database()
        .delete(userCollections)
        .where(eq(userCollections.id, collection.id));

      expect(
        await database()
          .select({ bggGameId: collectionItems.bggGameId })
          .from(collectionItems)
          .where(eq(collectionItems.collectionId, collection.id))
      ).toEqual([]);
    });

    it("leaves expansions out of the collection read", async () => {
      await seedWithExpansion();

      const result = await getCollectionByUsername(database(), {
        username: SEED_USERNAME,
      });

      expect(result?.items.map(({ game }) => game.id)).toEqual(
        SEED_GAMES.map((game) => game.id)
      );
    });
  });
  describe("an expansion under its base games", () => {
    const CATAN = seedGameAt(0);
    const CARCASSONNE = seedGameAt(1);
    const OTHER_EXPANSION = {
      ...SEED_EXPANSION,
      id: 2807,
      name: "Carcassonne: Inns & Cathedrals",
    };

    /** Stores the seed games, the seeded expansion for `baseIds`, and another for Carcassonne. */
    async function seedExpansions({
      baseIds,
      items,
    }: {
      baseIds: number[];
      items: typeof SEED_COLLECTION;
    }) {
      await seedGames();
      await upsertGame(database(), {
        game: SEED_EXPANSION,
        links: baseIds.map((baseId) => ({
          linkedId: baseId,
          linkedName: `Game ${baseId}`,
          kind: "expansion_for" as const,
        })),
      });
      await upsertGame(database(), {
        game: OTHER_EXPANSION,
        links: [
          {
            linkedId: CARCASSONNE.id,
            linkedName: CARCASSONNE.name,
            kind: "expansion_for",
          },
        ],
      });
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: FETCHED_AT,
        items,
      });
    }

    const EXPANSION_ITEMS = [
      { ...SEED_EXPANSION_ITEM, wishlist: true },
      { ...SEED_EXPANSION_ITEM, bggGameId: OTHER_EXPANSION.id, sortIndex: 99 },
    ];

    describe("getCollectionList", () => {
      it("reads every item, base games and expansions, with each game's sort and filter fields", async () => {
        await seedExpansions({
          baseIds: [CATAN.id],
          items: [...SEED_COLLECTION, ...EXPANSION_ITEMS],
        });

        const list = await getCollectionList(database(), {
          username: SEED_USERNAME.toUpperCase(),
        });

        expect(list?.user.bggUsername).toBe(SEED_USERNAME);
        expect(list?.collection.itemCount).toBe(SEED_GAMES.length);
        expect(
          list?.items
            .map(({ game }) => game.id)
            .sort((first, second) => first - second)
        ).toEqual(
          [
            ...SEED_GAMES.map((game) => game.id),
            SEED_EXPANSION.id,
            OTHER_EXPANSION.id,
          ].sort((first, second) => first - second)
        );
        const expansion = list?.items.find(
          ({ game }) => game.id === SEED_EXPANSION.id
        );
        expect(expansion?.item).toMatchObject({ owned: true, wishlist: true });
        expect(expansion?.game).toEqual({
          id: SEED_EXPANSION.id,
          type: "expansion",
          name: "Catan: Cities & Knights",
          year: 1998,
          minPlayers: 3,
          maxPlayers: 4,
          minPlayTime: 90,
          maxPlayTime: 90,
          weight: 2.8,
          averageRating: 7.47,
          bestPlayerCounts: [4],
          imageUrlRaw: null,
          thumbUrlRaw: null,
          coverGaveUpAt: null,
          boxWidthMm: 296,
          boxHeightMm: 296,
          boxDepthMm: 72,
          packageShape: "box",
          packageShapeParams: null,
        });
      });

      it("links each expansion to the base games it is for that sit in the collection", async () => {
        await seedExpansions({
          baseIds: [CARCASSONNE.id, CATAN.id, 999_999, OTHER_EXPANSION.id],
          items: [...SEED_COLLECTION, ...EXPANSION_ITEMS],
        });

        const list = await getCollectionList(database(), {
          username: SEED_USERNAME,
        });

        expect(
          [...(list?.expansionLinks ?? [])].sort(
            (first, second) =>
              first.expansionId - second.expansionId ||
              first.baseGameId - second.baseGameId
          )
        ).toEqual(
          [
            { expansionId: SEED_EXPANSION.id, baseGameId: CATAN.id },
            { expansionId: SEED_EXPANSION.id, baseGameId: CARCASSONNE.id },
            { expansionId: OTHER_EXPANSION.id, baseGameId: CARCASSONNE.id },
          ].sort(
            (first, second) =>
              first.expansionId - second.expansionId ||
              first.baseGameId - second.baseGameId
          )
        );
      });

      it("links no base game the user does not have, nor another user's items", async () => {
        await seedExpansions({
          baseIds: [CATAN.id],
          items: [
            ...SEED_COLLECTION.filter((item) => item.bggGameId !== CATAN.id),
            ...EXPANSION_ITEMS,
          ],
        });
        await upsertCollection(database(), {
          username: "other",
          source: "xmlapi2",
          fetchedAt: FETCHED_AT,
          items: SEED_COLLECTION,
        });

        const list = await getCollectionList(database(), {
          username: SEED_USERNAME,
        });
        const other = await getCollectionList(database(), {
          username: "other",
        });

        expect(
          list?.expansionLinks.filter(
            (link) => link.expansionId === SEED_EXPANSION.id
          )
        ).toEqual([]);
        expect(other?.expansionLinks).toEqual([]);
        expect(other?.items).toHaveLength(SEED_COLLECTION.length);
      });

      it("returns undefined for an unknown user or one with no collection", async () => {
        await seedGames();
        await ensureUser(database(), { username: SEED_USERNAME });

        expect(
          await getCollectionList(database(), { username: "nobody" })
        ).toBeUndefined();
        expect(
          await getCollectionList(database(), { username: SEED_USERNAME })
        ).toBeUndefined();
      });

      it("reads the games a first sync stored so far", async () => {
        await seedGames();
        const user = await ensureUser(database(), { username: SEED_USERNAME });
        await writeCollectionItems(database(), {
          userId: user.id,
          source: "xmlapi2",
          items: SEED_COLLECTION.slice(0, 1),
        });

        const list = await getCollectionList(database(), {
          username: SEED_USERNAME,
        });

        expect(list?.collection.fetchedAt).toBeNull();
        expect(list?.items.map(({ game }) => game.id)).toEqual([CATAN.id]);
      });
    });
  });
});
