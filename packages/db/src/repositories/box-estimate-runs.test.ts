import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import {
  addBoxSizeRevalidations,
  hasBoxEstimateRun,
  hasBoxSizeRevalidations,
  listBoxSizeRevalidations,
  recordBoxEstimateRun,
  removeBoxSizeRevalidation,
} from "./box-estimate-runs.ts";
import { upsertGame } from "./games.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("box estimate runs", () => {
  const database = useTestDatabase(serverUrl);

  it("knows only the versions recorded, and records one twice without failing", async () => {
    await recordBoxEstimateRun(database(), { version: 1 });
    await recordBoxEstimateRun(database(), { version: 1 });

    expect(await hasBoxEstimateRun(database(), { version: 1 })).toBe(true);
    expect(await hasBoxEstimateRun(database(), { version: 2 })).toBe(false);
  });

  describe("box size revalidations", () => {
    async function storeGames(ids: number[]) {
      for (const id of ids) {
        await upsertGame(database(), {
          game: { id, name: `Game ${id}` },
        });
      }
    }

    it("lists the games added, in id order, once each, until each is removed", async () => {
      await storeGames([1, 2, 3]);
      expect(await hasBoxSizeRevalidations(database())).toBe(false);

      await addBoxSizeRevalidations(database(), { bggGameIds: [3, 1] });
      await addBoxSizeRevalidations(database(), { bggGameIds: [1, 2] });
      await addBoxSizeRevalidations(database(), { bggGameIds: [] });

      expect(await listBoxSizeRevalidations(database(), { limit: 10 })).toEqual(
        [1, 2, 3]
      );
      expect(await hasBoxSizeRevalidations(database())).toBe(true);

      await removeBoxSizeRevalidation(database(), { bggGameId: 2 });

      expect(await listBoxSizeRevalidations(database(), { limit: 10 })).toEqual(
        [1, 3]
      );
    });

    it("lists at most the limit, the lowest ids first", async () => {
      await storeGames([1, 2, 3]);
      await addBoxSizeRevalidations(database(), { bggGameIds: [3, 2, 1] });

      expect(await listBoxSizeRevalidations(database(), { limit: 2 })).toEqual([
        1, 2,
      ]);
    });

    it("drops a game's mark when the game is deleted", async () => {
      await storeGames([1, 2]);
      await addBoxSizeRevalidations(database(), { bggGameIds: [1, 2] });

      await database().execute(sql`delete from bgg_games where id = 1`);

      expect(await listBoxSizeRevalidations(database(), { limit: 10 })).toEqual(
        [2]
      );
    });
  });
});
