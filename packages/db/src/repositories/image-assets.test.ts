import { describe, expect, it } from "vitest";
import { SEED_GAMES } from "../dev/seed-data.ts";
import type { ImageKind } from "../schema/enums.ts";
import { imageAssets } from "../schema/image-assets.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import { getCollectionList, upsertCollection } from "./collections.ts";
import { getGame, upsertGame } from "./games.ts";
import {
  listCoveredGamesWithout,
  listImageAssets,
  recordCoverGiveUp,
  saveImageAssets,
} from "./image-assets.ts";

const serverUrl = await resolveTestServerUrl();

const SOURCE_URL = "https://cf.geekdo-images.com/13/original.jpg";

const [CATAN, CARCASSONNE] = SEED_GAMES;
if (CATAN === undefined || CARCASSONNE === undefined) {
  throw new Error("The seed data needs at least two games");
}

describe.skipIf(serverUrl === undefined)("image assets", () => {
  const database = useTestDatabase(serverUrl);

  function asset({ bggGameId, kind }: { bggGameId: number; kind: ImageKind }) {
    return {
      bggGameId,
      kind,
      storageKey: `covers/${bggGameId}.${kind}.webp`,
      contentType: "image/webp",
      width: 1024,
      height: 768,
      byteSize: 1_000,
      sideColor: "#112233",
      edgeColor: "#000000",
    };
  }

  describe("listImageAssets", () => {
    it("returns nothing for no ids", async () => {
      expect(await listImageAssets(database(), { bggGameIds: [] })).toEqual([]);
    });

    it("returns every kind for the requested games and no other game's", async () => {
      await upsertGame(database(), { game: CATAN });
      await upsertGame(database(), { game: CARCASSONNE });
      await database()
        .insert(imageAssets)
        .values([
          asset({ bggGameId: CATAN.id, kind: "cover" }),
          asset({ bggGameId: CATAN.id, kind: "thumb" }),
          asset({ bggGameId: CARCASSONNE.id, kind: "cover" }),
        ]);

      const assets = await listImageAssets(database(), {
        bggGameIds: [CATAN.id],
      });

      expect(
        assets.map(({ bggGameId, kind }) => ({ bggGameId, kind }))
      ).toEqual(
        expect.arrayContaining([
          { bggGameId: CATAN.id, kind: "cover" },
          { bggGameId: CATAN.id, kind: "thumb" },
        ])
      );
      expect(assets).toHaveLength(2);
    });
  });

  describe("saveImageAssets", () => {
    it("stores a game's images, each replacing the one of its kind", async () => {
      await upsertGame(database(), {
        game: { ...CATAN, imageUrlRaw: SOURCE_URL },
      });
      const first = {
        storageKey: "covers/13.first.webp",
        contentType: "image/webp",
        width: 1024,
        height: 768,
        byteSize: 1_000,
        sideColor: "#112233",
        edgeColor: "#000000",
      };
      await saveImageAssets(database(), {
        bggGameId: CATAN.id,
        sourceUrl: SOURCE_URL,
        images: [{ kind: "cover", ...first }],
      });

      const saved = await saveImageAssets(database(), {
        bggGameId: CATAN.id,
        sourceUrl: SOURCE_URL,
        images: [
          { kind: "cover", ...first, storageKey: "covers/13.new.webp" },
          { kind: "thumb", ...first, storageKey: "covers/13.new.thumb.webp" },
        ],
      });

      expect(saved).toHaveLength(2);
      const stored = await listImageAssets(database(), {
        bggGameIds: [CATAN.id],
      });
      expect(
        Object.fromEntries(
          stored.map(({ kind, storageKey }) => [kind, storageKey])
        )
      ).toEqual({
        cover: "covers/13.new.webp",
        thumb: "covers/13.new.thumb.webp",
      });
    });

    it("stores nothing when the game's image changed since the job rendered it", async () => {
      await upsertGame(database(), {
        game: {
          ...CATAN,
          imageUrlRaw: "https://cf.geekdo-images.com/13/newer.jpg",
        },
      });

      const saved = await saveImageAssets(database(), {
        bggGameId: CATAN.id,
        sourceUrl: SOURCE_URL,
        images: [
          {
            kind: "cover",
            storageKey: "covers/13.stale.webp",
            contentType: "image/webp",
            width: 1024,
            height: 768,
            byteSize: 1_000,
            sideColor: "#112233",
            edgeColor: "#000000",
          },
        ],
      });

      expect(saved).toBeUndefined();
      expect(
        await listImageAssets(database(), { bggGameIds: [CATAN.id] })
      ).toEqual([]);
    });
  });
});

// Read through a constant of its own, since a function below does not keep the check above.
const GAME = CATAN;

describe.skipIf(serverUrl === undefined)("a cover given up on", () => {
  const database = useTestDatabase(serverUrl);
  const COVER = {
    storageKey: "covers/13.first.webp",
    contentType: "image/webp",
    width: 1024,
    height: 768,
    byteSize: 1_000,
    sideColor: "#112233",
    edgeColor: "#000000",
  };

  async function storeCatan(imageUrlRaw: string | null = SOURCE_URL) {
    await upsertGame(database(), { game: { ...GAME, imageUrlRaw } });
  }

  function giveUp(sourceUrl = SOURCE_URL) {
    return recordCoverGiveUp(database(), { bggGameId: GAME.id, sourceUrl });
  }

  async function gaveUpAt() {
    return (await getGame(database(), { bggId: GAME.id }))?.coverGaveUpAt;
  }

  it("is recorded on the game once, keeping the first time, and read with it and with a collection's games", async () => {
    await storeCatan();
    expect(await gaveUpAt()).toBeNull();

    expect(await giveUp()).toBe(true);
    const first = await gaveUpAt();
    expect(first).toBeInstanceOf(Date);
    expect(await giveUp()).toBe(false);
    expect(await gaveUpAt()).toEqual(first);

    await upsertCollection(database(), {
      username: "alice",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [{ bggGameId: GAME.id, owned: true, sortIndex: 0 }],
    });
    const list = await getCollectionList(database(), { username: "alice" });
    expect(list?.items.map(({ game }) => game.coverGaveUpAt)).toEqual([first]);
  });

  it("is not recorded for an image the game no longer has", async () => {
    await storeCatan("https://cf.geekdo-images.com/13/newer.jpg");

    expect(await giveUp()).toBe(false);
    expect(await gaveUpAt()).toBeNull();
  });

  it("stays through a sync with the same image or none given, and is cleared by a changed image", async () => {
    await storeCatan();
    await giveUp();

    await storeCatan();
    expect(await gaveUpAt()).toBeInstanceOf(Date);
    await upsertGame(database(), {
      game: { id: GAME.id, name: GAME.name },
    });
    expect(await gaveUpAt()).toBeInstanceOf(Date);

    await storeCatan("https://cf.geekdo-images.com/13/newer.jpg");
    expect(await gaveUpAt()).toBeNull();
  });

  it("is cleared when BGG no longer has an image", async () => {
    await storeCatan();
    await giveUp();

    await storeCatan(null);

    expect(await gaveUpAt()).toBeNull();
  });

  it("is cleared by the cover once stored, not by another size", async () => {
    await storeCatan();
    await giveUp();
    const source = { bggGameId: GAME.id, sourceUrl: SOURCE_URL };

    await saveImageAssets(database(), {
      ...source,
      images: [{ kind: "thumb", ...COVER }],
    });
    expect(await gaveUpAt()).toBeInstanceOf(Date);

    await saveImageAssets(database(), {
      ...source,
      images: [{ kind: "cover", ...COVER }],
    });
    expect(await gaveUpAt()).toBeNull();
  });
});

describe.skipIf(serverUrl === undefined)("listCoveredGamesWithout", () => {
  const database = useTestDatabase(serverUrl);

  it("lists only the games with a source and a cover but no image of the kind, in id order", async () => {
    const kindsByGame: [number, ImageKind[], string | null][] = [
      [5, ["cover"], SOURCE_URL],
      [1, ["cover", "thumb"], SOURCE_URL],
      [2, ["cover", "thumb", "medium"], SOURCE_URL],
      [3, ["thumb"], SOURCE_URL],
      [4, ["cover"], null],
      [6, [], SOURCE_URL],
    ];
    for (const [id, kinds, imageUrlRaw] of kindsByGame) {
      await upsertGame(database(), {
        game: { id, name: `Game ${id}`, imageUrlRaw },
      });
      for (const kind of kinds) {
        await database()
          .insert(imageAssets)
          .values({
            bggGameId: id,
            kind,
            storageKey: `covers/${id}.${kind}.webp`,
            contentType: "image/webp",
            width: 1024,
            height: 768,
            byteSize: 1_000,
          });
      }
    }

    expect(
      await listCoveredGamesWithout(database(), { kind: "medium" })
    ).toEqual([1, 5]);
  });
});
