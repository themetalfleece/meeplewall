import {
  addBoxSizeRevalidations,
  hasBoxEstimateRun,
  listBoxSizeRevalidations,
  recordBoxEstimateRun,
} from "@meeplewall/db/repositories/box-estimate-runs";
import {
  type GameInput,
  getGame,
  upsertGame,
} from "@meeplewall/db/repositories/games";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import {
  defineJob,
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
} from "@meeplewall/jobs/queue";
import { defineTask, runJobsOnce } from "@meeplewall/jobs/runner";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SYNC_WORKER_JOB_NAMES } from "../maintenance/maintenance.ts";
import type { RevalidateGame } from "../sync/revalidate-games.ts";
import {
  FakeRevalidateTimeoutError,
  RecordingLogger,
  RecordingRevalidate,
} from "../testing/bgg-fakes.ts";
import { BOX_ESTIMATE_VERSION } from "./box-estimate.ts";
import {
  enqueueBoxSizeRecomputeIfDue,
  RECOMPUTE_BOX_SIZES_JOB,
  runBoxSizeRecompute,
} from "./recompute-box-sizes.ts";

const serverUrl = await resolveTestServerUrl();

/** The wargame row's typical box, which a weight-3 wargame is estimated at. */
const WARGAME_BOX = { boxWidthMm: 229, boxHeightMm: 305, boxDepthMm: 51 };

function wargame(id: number, overrides: Partial<GameInput> = {}): GameInput {
  return {
    id,
    name: `Wargame ${id}`,
    categories: ["Wargame"],
    weight: 3,
    ...overrides,
  };
}

describe.skipIf(serverUrl === undefined)("box size recompute", () => {
  const database = useTestDatabase(serverUrl);

  async function storeGames(games: GameInput[]) {
    for (const game of games) {
      await upsertGame(database(), { game });
    }
  }

  function recompute({
    web = new RecordingRevalidate(),
    logger = new RecordingLogger(),
    batchSize,
    revalidationsPerAttempt,
    abortSignal,
    now,
  }: {
    web?: RecordingRevalidate;
    logger?: RecordingLogger;
    batchSize?: number | undefined;
    revalidationsPerAttempt?: number | undefined;
    abortSignal?: AbortSignal | undefined;
    now?: (() => Date) | undefined;
  } = {}) {
    return runBoxSizeRecompute(database(), {
      revalidate: web.revalidate,
      logger,
      batchSize,
      revalidationsPerAttempt,
      abortSignal,
      now,
    });
  }

  /** Every game still marked, more than any test marks. */
  function markedGames() {
    return listBoxSizeRevalidations(database(), { limit: 1_000 });
  }

  function enqueueIfDue(runAt = new Date()) {
    return enqueueBoxSizeRecomputeIfDue(database(), { runAt });
  }

  function queuedRecomputes() {
    return listQueuedJobs(database(), { task: RECOMPUTE_BOX_SIZES_JOB.name });
  }

  const QUEUED_RECOMPUTE = {
    key: RECOMPUTE_BOX_SIZES_JOB.name,
    priority: JOB_PRIORITY.staleRefetch,
    running: false,
  };

  describe("enqueueBoxSizeRecomputeIfDue", () => {
    it("queues the recompute once under its fixed key while the table's version has not run", async () => {
      expect(await enqueueIfDue()).toBe(true);
      expect(await enqueueIfDue()).toBe(true);

      expect(
        await listQueuedJobs(database(), {
          task: RECOMPUTE_BOX_SIZES_JOB.name,
        })
      ).toEqual([
        {
          key: RECOMPUTE_BOX_SIZES_JOB.name,
          priority: expect.any(Number),
          running: false,
        },
      ]);
    });

    it("runs no sooner than the time it is given, which a later start moves on", async () => {
      await storeGames([wargame(1)]);
      const web = new RecordingRevalidate();
      const inAMinute = new Date(Date.now() + 60_000);
      const later = new Date(Date.now() + 120_000);
      const recomputeTask = defineTask(RECOMPUTE_BOX_SIZES_JOB, async () => {
        await recompute({ web });
      });
      await enqueueIfDue(inAMinute);

      await runJobsOnce({
        pgPool: database().$client,
        tasks: [recomputeTask],
      });

      expect(web.bggGameIds).toEqual([]);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        boxSizeSource: null,
      });
      await enqueueIfDue(later);
      const queued = await database().execute(
        sql`select extract(epoch from run_at)::float8 * 1000 as run_at from graphile_worker.jobs`
      );
      expect(queued.rows).toEqual([{ run_at: later.getTime() }]);
    });

    it("queues nothing once a recompute finished under the table's version", async () => {
      await recompute();

      expect(await enqueueIfDue()).toBe(false);
      expect(
        await listQueuedJobs(database(), {
          task: RECOMPUTE_BOX_SIZES_JOB.name,
        })
      ).toEqual([]);
    });

    it("queues it again while a game it changed still waits for its pages to be re-rendered", async () => {
      await storeGames([wargame(1)]);
      const web = new RecordingRevalidate();
      web.failWith(new Error("fetch failed"));
      await expect(recompute({ web })).rejects.toThrow();

      expect(await enqueueIfDue()).toBe(true);
      expect(
        await listQueuedJobs(database(), {
          task: RECOMPUTE_BOX_SIZES_JOB.name,
        })
      ).toEqual([
        {
          key: RECOMPUTE_BOX_SIZES_JOB.name,
          priority: expect.any(Number),
          running: false,
        },
      ]);
    });
  });

  describe("runBoxSizeRecompute", () => {
    it("marks a size stored before sources measured, and estimates every unmeasured or estimated one", async () => {
      await storeGames([
        wargame(1, {
          boxWidthMm: 200,
          boxHeightMm: 280,
          boxDepthMm: 60,
          boxSizeSource: null,
        }),
        wargame(2),
        wargame(3, {
          boxWidthMm: 1,
          boxHeightMm: 1,
          boxDepthMm: 1,
          boxSizeSource: "estimated",
        }),
      ]);

      await recompute();

      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        boxWidthMm: 200,
        boxHeightMm: 280,
        boxDepthMm: 60,
        boxSizeSource: "measured",
      });
      for (const bggId of [2, 3]) {
        expect(await getGame(database(), { bggId })).toMatchObject({
          ...WARGAME_BOX,
          boxSizeSource: "estimated",
        });
      }
    });

    it("leaves a size set by hand or measured alone", async () => {
      const handSet = {
        boxWidthMm: 130,
        boxHeightMm: 130,
        boxDepthMm: 50,
      };
      await storeGames([
        wargame(1, { ...handSet, boxSizeSource: "manual" }),
        wargame(2, { ...handSet, boxSizeSource: "measured" }),
        wargame(3, {
          boxWidthMm: null,
          boxHeightMm: null,
          boxDepthMm: null,
          boxSizeSource: "manual",
        }),
      ]);

      const result = await recompute();

      expect(result.changed).toBe(0);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        ...handSet,
        boxSizeSource: "manual",
      });
      expect(await getGame(database(), { bggId: 2 })).toMatchObject({
        ...handSet,
        boxSizeSource: "measured",
      });
      expect(await getGame(database(), { bggId: 3 })).toMatchObject({
        boxWidthMm: null,
        boxSizeSource: "manual",
      });
    });

    it("re-renders the games whose size or estimated note changed, not one only marked measured, then records the version and logs", async () => {
      await storeGames([
        wargame(1),
        wargame(2, { ...WARGAME_BOX, boxSizeSource: "estimated" }),
        wargame(3, { ...WARGAME_BOX, boxSizeSource: "manual" }),
        wargame(4, { ...WARGAME_BOX, boxSizeSource: null }),
        wargame(5, {
          boxWidthMm: 1,
          boxHeightMm: 1,
          boxDepthMm: 1,
          boxSizeSource: "estimated",
        }),
      ]);
      const web = new RecordingRevalidate();
      const logger = new RecordingLogger();

      const result = await recompute({ web, logger });

      expect(web.bggGameIds).toEqual([1, 5]);
      expect(await markedGames()).toEqual([]);
      expect(result).toEqual({
        changed: 3,
        revalidated: 2,
        failed: 0,
        timedOut: 0,
        skipped: 0,
        stopped: false,
      });
      expect(
        await hasBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION })
      ).toBe(true);
      expect(logger.infos).toEqual([
        {
          message: "Box sizes recomputed",
          fields: {
            version: BOX_ESTIMATE_VERSION,
            changed: 3,
            revalidated: 2,
            failed: 0,
            timedOut: 0,
            skipped: 0,
            stopped: false,
          },
        },
      ]);
    });

    it("once the version is recorded, sizes and re-renders only the games with no size source, and does not read an estimated one", async () => {
      await recordBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION });
      const stale = { boxWidthMm: 1, boxHeightMm: 1, boxDepthMm: 1 };
      await storeGames([
        wargame(1, { ...stale, boxSizeSource: "estimated" }),
        wargame(2, { ...WARGAME_BOX, boxSizeSource: "estimated" }),
        wargame(3, { ...WARGAME_BOX, boxSizeSource: null }),
        wargame(4),
      ]);
      const web = new RecordingRevalidate();

      const result = await recompute({ web });

      expect(result.changed).toBe(2);
      expect(web.bggGameIds).toEqual([4]);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        ...stale,
        boxSizeSource: "estimated",
      });
      expect(await getGame(database(), { bggId: 3 })).toMatchObject({
        ...WARGAME_BOX,
        boxSizeSource: "measured",
      });
      expect(await getGame(database(), { bggId: 4 })).toMatchObject({
        ...WARGAME_BOX,
        boxSizeSource: "estimated",
      });
    });

    it("changes and re-renders nothing when it runs again", async () => {
      await storeGames([wargame(1), wargame(2)]);
      await recompute();
      const web = new RecordingRevalidate();

      const result = await recompute({ web });

      expect(result.changed).toBe(0);
      expect(web.bggGameIds).toEqual([]);
    });

    it("reaches every game when they span several batches", async () => {
      await storeGames([1, 2, 3, 4, 5].map((id) => wargame(id)));

      const result = await recompute({ batchSize: 2 });

      expect(result.changed).toBe(5);
      const missing = await database().execute(
        sql`select count(*)::int as count from bgg_games where box_size_source is null`
      );
      expect(missing.rows[0]?.count).toBe(0);
    });

    it("keeps the new sizes, records the version, keeps every game not re-rendered marked and throws when a re-render fails or is skipped", async () => {
      // Ten games: the first group of eight fails, so the last two are skipped.
      const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      await storeGames(ids.map((id) => wargame(id)));
      const web = new RecordingRevalidate();
      web.failWith(new Error("fetch failed"));
      const logger = new RecordingLogger();

      await expect(recompute({ web, logger })).rejects.toThrow(
        "The box size recompute could not re-render 10 game pages"
      );

      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        ...WARGAME_BOX,
        boxSizeSource: "estimated",
      });
      expect(
        await hasBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION })
      ).toBe(true);
      expect(await markedGames()).toEqual(ids);
      expect(logger.warnings.map(({ message }) => message)).toEqual([
        "Revalidating the game pages failed",
        "Box size recompute left game pages stale",
      ]);
      expect(logger.warnings[1]?.fields).toEqual({
        version: BOX_ESTIMATE_VERSION,
        changed: 10,
        revalidated: 0,
        failed: 8,
        timedOut: 0,
        skipped: 2,
        stopped: true,
      });
      expect(logger.infos).toEqual([]);
    });

    it("stops re-rendering at the first group with a timeout and throws", async () => {
      // Twenty games: the first group of eight has a timeout, so the other twelve are skipped.
      const ids = [...Array(20).keys()].map((index) => index + 1);
      await storeGames(ids.map((id) => wargame(id)));
      const web = new RecordingRevalidate();
      web.failGame({ bggGameId: 2, error: new FakeRevalidateTimeoutError() });
      const logger = new RecordingLogger();

      await expect(recompute({ web, logger })).rejects.toThrow(
        "The box size recompute could not re-render 13 game pages"
      );

      expect(web.bggGameIds).toEqual(ids.slice(0, 8));
      expect(logger.warnings[1]?.fields).toEqual({
        version: BOX_ESTIMATE_VERSION,
        changed: 20,
        revalidated: 7,
        failed: 1,
        timedOut: 1,
        skipped: 12,
        stopped: true,
      });
    });

    it("retries only the games whose re-render failed or was skipped", async () => {
      // Twenty games: game 2 times out, so 1 and 3 to 8 are re-rendered and 9 to 20 skipped.
      const ids = [...Array(20).keys()].map((index) => index + 1);
      await storeGames(ids.map((id) => wargame(id)));
      const web = new RecordingRevalidate();
      web.failGame({ bggGameId: 2, error: new FakeRevalidateTimeoutError() });
      await expect(recompute({ web })).rejects.toThrow();
      const answering = new RecordingRevalidate();

      const result = await recompute({ web: answering });

      expect(answering.bggGameIds).toEqual([2, ...ids.slice(8)]);
      expect(result).toEqual({
        changed: 0,
        revalidated: 13,
        failed: 0,
        timedOut: 0,
        skipped: 0,
        stopped: false,
      });
      expect(await markedGames()).toEqual([]);
    });

    it("re-renders the games a run wrote when it stopped before re-rendering them", async () => {
      await storeGames([wargame(1), wargame(2), wargame(3)]);
      // The first run writes every batch, then never gets an answer, as a worker killed mid-run.
      const asked: number[] = [];
      const hanging: RevalidateGame = ({ bggGameId }) => {
        asked.push(bggGameId);
        return new Promise(() => undefined);
      };
      void runBoxSizeRecompute(database(), {
        revalidate: hanging,
        logger: new RecordingLogger(),
        batchSize: 2,
      });
      await vi.waitFor(() => expect(asked).toEqual([1, 2, 3]));
      expect(
        await hasBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION })
      ).toBe(true);
      const web = new RecordingRevalidate();

      const result = await recompute({ web });

      expect(result.changed).toBe(0);
      expect(web.bggGameIds).toEqual([1, 2, 3]);
      expect(await markedGames()).toEqual([]);
    });

    it("re-renders a game an earlier run marked even when this run writes nothing", async () => {
      await recordBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION });
      await storeGames([
        wargame(1, { ...WARGAME_BOX, boxSizeSource: "estimated" }),
      ]);
      await addBoxSizeRevalidations(database(), { bggGameIds: [1] });
      const web = new RecordingRevalidate();

      await recompute({ web });

      expect(web.bggGameIds).toEqual([1]);
    });

    it("leaves the queued job for a retry when the web cannot be reached", async () => {
      await storeGames([wargame(1)]);
      const web = new RecordingRevalidate();
      web.failWith(new Error("fetch failed"));
      await enqueueIfDue();

      await runJobsOnce({
        pgPool: database().$client,
        tasks: [
          defineTask(RECOMPUTE_BOX_SIZES_JOB, () =>
            runBoxSizeRecompute(database(), {
              revalidate: web.revalidate,
              logger: new RecordingLogger(),
            }).then(() => undefined)
          ),
        ],
      });

      expect(web.bggGameIds).toEqual([1]);
      expect(
        await listQueuedJobs(database(), {
          task: RECOMPUTE_BOX_SIZES_JOB.name,
        })
      ).toEqual([
        {
          key: RECOMPUTE_BOX_SIZES_JOB.name,
          priority: expect.any(Number),
          running: false,
        },
      ]);
      expect(await markedGames()).toEqual([1]);
    });

    it("runs as the sync worker's queued job, which it prunes and releases with the others", async () => {
      await storeGames([wargame(1)]);
      const web = new RecordingRevalidate();
      await enqueueIfDue();

      await runJobsOnce({
        pgPool: database().$client,
        tasks: [
          defineTask(RECOMPUTE_BOX_SIZES_JOB, () =>
            runBoxSizeRecompute(database(), {
              revalidate: web.revalidate,
              logger: new RecordingLogger(),
            }).then(() => undefined)
          ),
        ],
      });

      expect(web.bggGameIds).toEqual([1]);
      expect(
        await listQueuedJobs(database(), {
          task: RECOMPUTE_BOX_SIZES_JOB.name,
        })
      ).toEqual([]);
      expect(SYNC_WORKER_JOB_NAMES).toContain(RECOMPUTE_BOX_SIZES_JOB.name);
    });

    it("re-renders only the first games past the per-attempt cap, keeps the rest marked and queues the recompute again", async () => {
      await storeGames([1, 2, 3, 4, 5].map((id) => wargame(id)));
      const web = new RecordingRevalidate();
      const logger = new RecordingLogger();

      const result = await recompute({
        web,
        logger,
        revalidationsPerAttempt: 2,
      });

      expect(web.bggGameIds).toEqual([1, 2]);
      expect(await markedGames()).toEqual([3, 4, 5]);
      expect(result).toEqual({
        changed: 5,
        revalidated: 2,
        failed: 0,
        timedOut: 0,
        skipped: 0,
        stopped: false,
      });
      expect(await queuedRecomputes()).toEqual([QUEUED_RECOMPUTE]);
      expect(logger.infos.map(({ message }) => message)).toEqual([
        "Box size recompute queued again for the rest",
      ]);
    });

    it("queues the recompute again, throwing nothing, once a slow web used up the time budget", async () => {
      const ids = [...Array(20).keys()].map((index) => index + 1);
      await storeGames(ids.map((id) => wargame(id)));
      const web = new RecordingRevalidate();
      // Every group of eight answers just inside the web's 10 second timeout.
      const now = () => new Date(Math.ceil(web.bggGameIds.length / 8) * 9_900);

      const result = await recompute({ web, now });

      expect(web.bggGameIds).toEqual(ids.slice(0, 8));
      expect(result).toMatchObject({ revalidated: 8, failed: 0, skipped: 12 });
      expect(await markedGames()).toEqual(ids.slice(8));
      expect(await queuedRecomputes()).toEqual([QUEUED_RECOMPUTE]);
    });

    it("queues nothing again when exactly the cap is marked", async () => {
      await storeGames([1, 2].map((id) => wargame(id)));
      const web = new RecordingRevalidate();

      await recompute({ web, revalidationsPerAttempt: 2 });

      expect(web.bggGameIds).toEqual([1, 2]);
      expect(await markedGames()).toEqual([]);
      expect(await queuedRecomputes()).toEqual([]);
    });

    it("lets a more urgent job queued meanwhile run before the next capped attempt, and re-renders every game across attempts", async () => {
      await storeGames([1, 2, 3, 4, 5].map((id) => wargame(id)));
      await enqueueIfDue();
      const URGENT_JOB = defineJob({
        name: "test-urgent-sync",
        payload: z.object({}),
        maxAttempts: 2,
      });
      const order: string[] = [];
      const web = new RecordingRevalidate();
      let urgentQueued = false;
      const revalidate: RevalidateGame = async ({ bggGameId }) => {
        order.push(`revalidate ${bggGameId}`);
        await web.revalidate({ bggGameId });
        if (!urgentQueued) {
          urgentQueued = true;
          // A visitor's refresh arriving while the first attempt runs.
          await enqueueJob(database(), {
            job: URGENT_JOB,
            payload: {},
            jobKey: URGENT_JOB.name,
            priority: JOB_PRIORITY.refresh,
            jobKeyMode: "replace",
          });
        }
      };

      await runJobsOnce({
        pgPool: database().$client,
        tasks: [
          defineTask(RECOMPUTE_BOX_SIZES_JOB, () =>
            runBoxSizeRecompute(database(), {
              revalidate,
              logger: new RecordingLogger(),
              revalidationsPerAttempt: 2,
            }).then(() => undefined)
          ),
          defineTask(URGENT_JOB, async () => {
            order.push("urgent");
          }),
        ],
      });

      expect(order).toEqual([
        "revalidate 1",
        "revalidate 2",
        "urgent",
        "revalidate 3",
        "revalidate 4",
        "revalidate 5",
      ]);
      expect(await markedGames()).toEqual([]);
      expect(await queuedRecomputes()).toEqual([]);
    });

    it("writes nothing and queues the recompute again when the worker is already stopping", async () => {
      await storeGames([wargame(1)]);
      const web = new RecordingRevalidate();

      const result = await recompute({ web, abortSignal: AbortSignal.abort() });

      expect(result.changed).toBe(0);
      expect(web.bggGameIds).toEqual([]);
      expect(await getGame(database(), { bggId: 1 })).toMatchObject({
        boxSizeSource: null,
      });
      expect(
        await hasBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION })
      ).toBe(false);
      expect(await queuedRecomputes()).toEqual([QUEUED_RECOMPUTE]);
    });

    it("stops before the next batch once the worker stops, leaving the version unrecorded", async () => {
      await storeGames([1, 2, 3, 4].map((id) => wargame(id)));
      const stopping = new AbortController();
      const logger = new RecordingLogger();
      const web = new RecordingRevalidate();
      // The worker is asked to stop while the first batch is written.
      const transaction = database().transaction.bind(database());
      const writing = vi
        .spyOn(database(), "transaction")
        .mockImplementationOnce(async (write, config) => {
          const written = await transaction(write, config);
          stopping.abort();

          return written;
        });

      await recompute({
        web,
        logger,
        batchSize: 2,
        abortSignal: stopping.signal,
      });
      writing.mockRestore();

      const sources = await database().execute(
        sql`select id, box_size_source from bgg_games order by id`
      );
      expect(sources.rows).toEqual([
        { id: 1, box_size_source: "estimated" },
        { id: 2, box_size_source: "estimated" },
        { id: 3, box_size_source: null },
        { id: 4, box_size_source: null },
      ]);
      expect(web.bggGameIds).toEqual([]);
      expect(
        await hasBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION })
      ).toBe(false);
      expect(await queuedRecomputes()).toEqual([QUEUED_RECOMPUTE]);
      expect(logger.infos.map(({ message }) => message)).toEqual([
        "Box size recompute stopped with the worker",
      ]);
    });

    it("stops re-rendering at the next group once the worker stops, keeps the rest marked and does not throw", async () => {
      const ids = [...Array(20).keys()].map((index) => index + 1);
      await storeGames(ids.map((id) => wargame(id)));
      const stopping = new AbortController();
      const asked: number[] = [];
      const revalidate: RevalidateGame = async ({ bggGameId }) => {
        asked.push(bggGameId);
        if (bggGameId === 8) {
          stopping.abort();
        }
      };
      const logger = new RecordingLogger();

      const result = await runBoxSizeRecompute(database(), {
        revalidate,
        logger,
        abortSignal: stopping.signal,
      });

      expect(asked).toEqual(ids.slice(0, 8));
      expect(await markedGames()).toEqual(ids.slice(8));
      expect(result).toEqual({
        changed: 20,
        revalidated: 8,
        failed: 0,
        timedOut: 0,
        skipped: 12,
        stopped: false,
      });
      expect(await queuedRecomputes()).toEqual([QUEUED_RECOMPUTE]);
      expect(logger.warnings.map(({ message }) => message)).toEqual([
        "Revalidating the game pages stopped before the last",
      ]);
      expect(logger.infos.map(({ message }) => message)).toEqual([
        "Box size recompute stopped with the worker",
      ]);
    });
  });
});
