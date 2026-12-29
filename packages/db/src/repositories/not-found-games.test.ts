import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { DatabaseExecutor } from "../database.ts";
import { SEED_GAMES } from "../dev/seed-data.ts";
import { bggGames } from "../schema/bgg-games.ts";
import type { NotFoundGameKind } from "../schema/enums.ts";
import { notFoundGames } from "../schema/not-found-games.ts";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "../testing/vitest.ts";
import { getGameName, upsertGame } from "./games.ts";
import {
  deleteExpiredGameMarks,
  type GameMarkLifetimes,
  getFreshGameMark,
  getGameNameOrMark,
  lockGameMark,
  recordGameMarks,
} from "./not-found-games.ts";

const serverUrl = await resolveTestServerUrl();

const HOUR = 60 * 60;

const LIFETIMES: GameMarkLifetimes = {
  unknown: 24 * HOUR,
  not_board_game: 30 * 24 * HOUR,
  unavailable: HOUR,
};

const [CATAN] = SEED_GAMES;
if (CATAN === undefined) {
  throw new Error("The seed data has no game");
}

const UNSTORED_ID = 99_999_999;

describe.skipIf(serverUrl === undefined)("not-found games", () => {
  const database = useTestDatabase(serverUrl);

  async function age({ bggId, seconds }: { bggId: number; seconds: number }) {
    await database()
      .update(notFoundGames)
      .set({ recordedAt: sql`now() - make_interval(secs => ${seconds})` })
      .where(eq(notFoundGames.bggId, bggId));
  }

  /** Every stored mark as `<id>:<kind>`, by id. */
  async function storedMarks(): Promise<string[]> {
    const rows = await database()
      .select()
      .from(notFoundGames)
      .orderBy(notFoundGames.bggId);
    return rows.map(({ bggId, kind }) => `${bggId}:${kind}`);
  }

  /** Writes a mark straight into the table, as a mark left beside a stored game would be. */
  async function insertMark({
    bggId,
    kind,
  }: {
    bggId: number;
    kind: NotFoundGameKind;
  }) {
    await database().insert(notFoundGames).values({ bggId, kind });
  }

  /**
   * Opens a transaction that takes `bggId`'s mark lock and runs `work`, then holds it open until
   * the returned `commit` is called.
   */
  async function holdMarkLock({
    bggId,
    work,
  }: {
    bggId: number;
    work: (transaction: DatabaseExecutor) => Promise<void>;
  }) {
    let release: (() => void) | undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markLocked: (() => void) | undefined;
    const locked = new Promise<void>((resolve) => {
      markLocked = resolve;
    });
    const done = database().transaction(async (transaction) => {
      await lockGameMark(transaction, { bggId });
      await work(transaction);
      markLocked?.();
      await released;
    });
    await locked;

    return {
      commit: async () => {
        release?.();
        await done;
      },
    };
  }

  /** Within 5 seconds of `seconds`, since a busy machine spends some between a write and its read. */
  function aboutSeconds(seconds: number): number {
    return expect.closeTo(seconds, -2);
  }

  describe("recordGameMarks", () => {
    it("marks each id with its kind and returns the ids marked", async () => {
      expect(
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [
            { bggId: 30, kind: "unavailable" },
            { bggId: 10, kind: "unknown" },
            { bggId: 20, kind: "not_board_game" },
          ],
        })
      ).toEqual([10, 20, 30]);

      expect(await storedMarks()).toEqual([
        "10:unknown",
        "20:not_board_game",
        "30:unavailable",
      ]);
    });

    it("writes nothing for no marks", async () => {
      expect(
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [],
        })
      ).toEqual([]);
      expect(await storedMarks()).toEqual([]);
    });

    it("writes no mark for a stored game and marks the others", async () => {
      await upsertGame(database(), { game: CATAN });

      expect(
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [
            { bggId: CATAN.id, kind: "unknown" },
            { bggId: UNSTORED_ID, kind: "unknown" },
          ],
        })
      ).toEqual([UNSTORED_ID]);

      expect(await storedMarks()).toEqual([`${UNSTORED_ID}:unknown`]);
    });

    it("renews a mark recorded again, with its new kind", async () => {
      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [{ bggId: UNSTORED_ID, kind: "unavailable" }],
      });
      await age({ bggId: UNSTORED_ID, seconds: HOUR + 1 });

      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [{ bggId: UNSTORED_ID, kind: "unknown" }],
      });

      expect(await storedMarks()).toEqual([`${UNSTORED_ID}:unknown`]);
      expect(
        await getFreshGameMark(database(), {
          bggId: UNSTORED_ID,
          lifetimes: LIFETIMES,
        })
      ).toEqual({ kind: "unknown", secondsLeft: aboutSeconds(24 * HOUR) });
    });

    it.each(["unknown", "not_board_game"] satisfies NotFoundGameKind[])(
      "keeps a %s mark, its time unchanged, when the id is marked unavailable after it",
      async (kind) => {
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [{ bggId: UNSTORED_ID, kind }],
        });
        await age({ bggId: UNSTORED_ID, seconds: HOUR });

        expect(
          await recordGameMarks(database(), {
            lifetimes: LIFETIMES,
            marks: [
              { bggId: UNSTORED_ID, kind: "unavailable" },
              { bggId: 10, kind: "unavailable" },
            ],
          })
        ).toEqual([10]);

        expect(await storedMarks()).toEqual([
          "10:unavailable",
          `${UNSTORED_ID}:${kind}`,
        ]);
        expect(
          await getFreshGameMark(database(), {
            bggId: UNSTORED_ID,
            lifetimes: LIFETIMES,
          })
        ).toEqual({ kind, secondsLeft: aboutSeconds(LIFETIMES[kind] - HOUR) });
      }
    );

    it.each(["unknown", "not_board_game"] satisfies NotFoundGameKind[])(
      "replaces an expired %s mark with an unavailable one",
      async (kind) => {
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [{ bggId: UNSTORED_ID, kind }],
        });
        await age({ bggId: UNSTORED_ID, seconds: LIFETIMES[kind] + 1 });

        expect(
          await recordGameMarks(database(), {
            lifetimes: LIFETIMES,
            marks: [{ bggId: UNSTORED_ID, kind: "unavailable" }],
          })
        ).toEqual([UNSTORED_ID]);

        expect(
          await getFreshGameMark(database(), {
            bggId: UNSTORED_ID,
            lifetimes: LIFETIMES,
          })
        ).toEqual({ kind: "unavailable", secondsLeft: aboutSeconds(HOUR) });
      }
    );

    it.each(["unknown", "unavailable"] satisfies NotFoundGameKind[])(
      "renews a %s mark recorded again with the same kind",
      async (kind) => {
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [{ bggId: UNSTORED_ID, kind }],
        });
        await age({ bggId: UNSTORED_ID, seconds: HOUR / 2 });

        expect(
          await recordGameMarks(database(), {
            lifetimes: LIFETIMES,
            marks: [{ bggId: UNSTORED_ID, kind }],
          })
        ).toEqual([UNSTORED_ID]);

        expect(
          await getFreshGameMark(database(), {
            bggId: UNSTORED_ID,
            lifetimes: LIFETIMES,
          })
        ).toEqual({ kind, secondsLeft: aboutSeconds(LIFETIMES[kind]) });
      }
    );

    it("waits for a game being stored, and then writes no mark for it", async () => {
      const storing = await holdMarkLock({
        bggId: CATAN.id,
        work: async (transaction) => {
          await transaction.insert(bggGames).values(CATAN);
        },
      });

      const marking = recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [{ bggId: CATAN.id, kind: "unknown" }],
      });
      try {
        await waitForBlockedQueries({ database: database(), count: 1 });
      } finally {
        await storing.commit();
      }

      expect(await marking).toEqual([]);
      expect(await storedMarks()).toEqual([]);
    });
  });

  describe("upsertGame", () => {
    it("deletes the mark of the game it stores, and keeps the others", async () => {
      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [
          { bggId: CATAN.id, kind: "unknown" },
          { bggId: UNSTORED_ID, kind: "unavailable" },
        ],
      });

      await upsertGame(database(), { game: CATAN });

      expect(await storedMarks()).toEqual([`${UNSTORED_ID}:unavailable`]);
    });

    it("waits for a mark being written, and then deletes it", async () => {
      const marking = await holdMarkLock({
        bggId: CATAN.id,
        work: async (transaction) => {
          await transaction
            .insert(notFoundGames)
            .values({ bggId: CATAN.id, kind: "unknown" });
        },
      });

      const storing = upsertGame(database(), { game: CATAN });
      try {
        await waitForBlockedQueries({ database: database(), count: 1 });
      } finally {
        await marking.commit();
      }
      await storing;

      expect(await storedMarks()).toEqual([]);
    });
  });

  describe("getFreshGameMark", () => {
    it.each([
      ["unknown", 24 * HOUR],
      ["not_board_game", 30 * 24 * HOUR],
      ["unavailable", HOUR],
    ] as const)(
      "reads a %s mark until its lifetime ends, with the seconds left",
      async (kind, lifetime) => {
        await recordGameMarks(database(), {
          lifetimes: LIFETIMES,
          marks: [{ bggId: UNSTORED_ID, kind }],
        });
        await age({ bggId: UNSTORED_ID, seconds: lifetime - 60 });

        expect(
          await getFreshGameMark(database(), {
            bggId: UNSTORED_ID,
            lifetimes: LIFETIMES,
          })
        ).toEqual({ kind, secondsLeft: aboutSeconds(60) });

        await age({ bggId: UNSTORED_ID, seconds: lifetime + 1 });

        expect(
          await getFreshGameMark(database(), {
            bggId: UNSTORED_ID,
            lifetimes: LIFETIMES,
          })
        ).toBeUndefined();
      }
    );

    it("reads no mark for an id never marked", async () => {
      expect(
        await getFreshGameMark(database(), {
          bggId: UNSTORED_ID,
          lifetimes: LIFETIMES,
        })
      ).toBeUndefined();
    });

    it("reads no mark for a stored game, even with one left beside it", async () => {
      await upsertGame(database(), { game: CATAN });
      await insertMark({ bggId: CATAN.id, kind: "unknown" });

      expect(
        await getFreshGameMark(database(), {
          bggId: CATAN.id,
          lifetimes: LIFETIMES,
        })
      ).toBeUndefined();
    });
  });

  describe("getGameNameOrMark", () => {
    it("reads a stored game's name, over a mark left beside it", async () => {
      await upsertGame(database(), { game: CATAN });
      await insertMark({ bggId: CATAN.id, kind: "not_board_game" });

      expect(
        await getGameNameOrMark(database(), {
          bggId: CATAN.id,
          lifetimes: LIFETIMES,
        })
      ).toEqual({ state: "stored", name: CATAN.name });
      expect(await getGameName(database(), { bggId: CATAN.id })).toBe(
        CATAN.name
      );
    });

    it("reads a fresh mark's kind for a game not stored", async () => {
      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [{ bggId: UNSTORED_ID, kind: "not_board_game" }],
      });

      expect(
        await getGameNameOrMark(database(), {
          bggId: UNSTORED_ID,
          lifetimes: LIFETIMES,
        })
      ).toEqual({ state: "marked", kind: "not_board_game" });
    });

    it("reads not stored for an id with no mark, or a mark past its lifetime", async () => {
      expect(
        await getGameNameOrMark(database(), {
          bggId: UNSTORED_ID,
          lifetimes: LIFETIMES,
        })
      ).toEqual({ state: "not_stored" });

      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [{ bggId: UNSTORED_ID, kind: "unavailable" }],
      });
      await age({ bggId: UNSTORED_ID, seconds: HOUR + 1 });

      expect(
        await getGameNameOrMark(database(), {
          bggId: UNSTORED_ID,
          lifetimes: LIFETIMES,
        })
      ).toEqual({ state: "not_stored" });
    });
  });

  describe("deleteExpiredGameMarks", () => {
    it("skips an expired mark a writer holds, without waiting for it, and deletes the rest", async () => {
      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [
          { bggId: 11, kind: "unavailable" },
          { bggId: 12, kind: "unavailable" },
        ],
      });
      await age({ bggId: 11, seconds: HOUR + 1 });
      await age({ bggId: 12, seconds: HOUR + 1 });
      const writer = await holdMarkLock({
        bggId: 11,
        work: async (transaction) => {
          await transaction
            .update(notFoundGames)
            .set({ kind: "unknown" })
            .where(eq(notFoundGames.bggId, 11));
        },
      });
      let deleted: number | "waited";
      try {
        deleted = await Promise.race([
          deleteExpiredGameMarks(database(), { lifetimes: LIFETIMES }),
          new Promise<"waited">((resolve) => {
            setTimeout(() => resolve("waited"), 2_000);
          }),
        ]);
      } finally {
        await writer.commit();
      }

      expect(deleted).toBe(1);
      expect(await storedMarks()).toEqual(["11:unknown"]);
    });

    it("deletes each kind once its own lifetime ends, and keeps the marks still within theirs", async () => {
      await recordGameMarks(database(), {
        lifetimes: LIFETIMES,
        marks: [
          { bggId: 11, kind: "unknown" },
          { bggId: 12, kind: "unknown" },
          { bggId: 21, kind: "not_board_game" },
          { bggId: 22, kind: "not_board_game" },
          { bggId: 31, kind: "unavailable" },
          { bggId: 32, kind: "unavailable" },
        ],
      });
      // Each x1 just past its kind's lifetime, each x2 just within it.
      await age({ bggId: 11, seconds: LIFETIMES.unknown + 1 });
      await age({ bggId: 12, seconds: LIFETIMES.unknown - 60 });
      await age({ bggId: 21, seconds: LIFETIMES.not_board_game + 1 });
      await age({ bggId: 22, seconds: LIFETIMES.not_board_game - 60 });
      await age({ bggId: 31, seconds: LIFETIMES.unavailable + 1 });
      await age({ bggId: 32, seconds: LIFETIMES.unavailable - 60 });

      expect(
        await deleteExpiredGameMarks(database(), { lifetimes: LIFETIMES })
      ).toBe(3);
      expect(await storedMarks()).toEqual([
        "12:unknown",
        "22:not_board_game",
        "32:unavailable",
      ]);
    });
  });
});
