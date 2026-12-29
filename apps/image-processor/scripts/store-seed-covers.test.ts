import { getGame, upsertGame } from "@meeplewall/db/repositories/games";
import { listImageAssets } from "@meeplewall/db/repositories/image-assets";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  resolveTestServices,
  TestServices,
} from "../src/testing/test-services.ts";
import { storeSeedCovers } from "./store-seed-covers.ts";

const config = await resolveTestServices();

// Ids no seeded game has, since the bucket is the one local development uses.
const DRAWN_ID = 999_999_801;
const SYNCED_ID = 999_999_802;
const MISSING_ID = 999_999_803;
const BGG_IMAGE = "https://cf.example.com/pic1.jpg";

function coverOf(id: number) {
  return { id, name: "A game", designer: null, widthMm: 200, heightMm: 300 };
}

describe.skipIf(config === undefined)("storeSeedCovers", () => {
  let services: TestServices;

  beforeAll(async () => {
    if (config === undefined) {
      throw new Error(
        "The suite ran without services; it should have been skipped"
      );
    }
    services = await TestServices.create(config);
  });

  beforeEach(() => services.reset());

  afterEach(async () => {
    const assets = await listImageAssets(services.database, {
      bggGameIds: [DRAWN_ID],
    });
    for (const key of [
      `seed-covers/${DRAWN_ID}.svg`,
      ...assets.map(({ storageKey }) => storageKey),
    ]) {
      await services.storage.deleteObject({ key });
    }
  });

  afterAll(() => services.destroy());

  it("draws every size for a stored game, and leaves a synced or a missing one", async () => {
    await upsertGame(services.database, {
      game: { id: DRAWN_ID, name: "A game" },
    });
    await upsertGame(services.database, {
      game: { id: SYNCED_ID, name: "A synced game", imageUrlRaw: BGG_IMAGE },
    });

    const drawn = await storeSeedCovers({
      database: services.database,
      storage: services.storage,
      covers: [coverOf(DRAWN_ID), coverOf(SYNCED_ID), coverOf(MISSING_ID)],
    });

    expect(drawn).toEqual([DRAWN_ID]);
    const assets = await listImageAssets(services.database, {
      bggGameIds: [DRAWN_ID, SYNCED_ID],
    });
    expect(
      assets.map(({ kind, width, height }) => [kind, width, height]).sort()
    ).toEqual([
      ["cover", 683, 1024],
      ["medium", 427, 640],
      ["thumb", 213, 320],
    ]);
    const original = await services.storage.headObject({
      key: `seed-covers/${DRAWN_ID}.svg`,
    });
    expect(original?.contentType).toBe("image/svg+xml");
    expect(
      await getGame(services.database, { bggId: SYNCED_ID })
    ).toMatchObject({ imageUrlRaw: BGG_IMAGE });
  });
});
