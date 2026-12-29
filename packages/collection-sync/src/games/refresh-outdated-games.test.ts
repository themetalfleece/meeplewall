import { getGame, upsertGame } from "@meeplewall/db/repositories/games";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { JOB_PRIORITY, listQueuedJobs } from "@meeplewall/jobs/queue";
import { describe, expect, it } from "vitest";
import { CollectionSyncService } from "../sync/collection-sync-service.ts";
import { THING_BATCH_SIZE } from "../sync/jobs.ts";
import { bggThing } from "../testing/bgg-fakes.ts";
import { GAME_DATA_VERSION } from "./data-version.ts";
import {
  enqueueOutdatedGamesRefresh,
  REFRESH_OUTDATED_GAMES_JOB,
} from "./refresh-outdated-games.ts";

const serverUrl = await resolveTestServerUrl();

const ATTEMPT = { attempt: 1, maxAttempts: 3, isLastAttempt: false };

describe.skipIf(serverUrl === undefined)("the outdated games refresh", () => {
  const database = useTestDatabase(serverUrl);

  async function storeGames({
    ids,
    dataVersion,
  }: {
    ids: number[];
    dataVersion: number;
  }) {
    for (const id of ids) {
      await upsertGame(database(), {
        game: { id, name: `Old ${id}`, dataVersion },
      });
    }
  }

  function createService(
    fetchThings: (options: { bggIds: number[] }) => Promise<{
      things: ReturnType<typeof bggThing>[];
      others: [];
      rejected: [];
    }>
  ) {
    return new CollectionSyncService({
      database: database(),
      bgg: { fetchThings },
      provider: {
        transport: "xmlapi2",
        fetchCollection: () => Promise.reject(new Error("unused")),
      },
      users: { fetchSpelling: () => Promise.reject(new Error("unused")) },
      logger: { info: () => undefined, warn: () => undefined },
      revalidate: async () => undefined,
    });
  }

  function answerAll({ bggIds }: { bggIds: number[] }) {
    return Promise.resolve({
      things: bggIds.map((bggId) => bggThing({ bggId, name: `New ${bggId}` })),
      others: [] satisfies [],
      rejected: [] satisfies [],
    });
  }

  function queued() {
    return listQueuedJobs(database(), {
      task: REFRESH_OUTDATED_GAMES_JOB.name,
    });
  }

  async function queuedPayload(): Promise<unknown> {
    const { rows } = await database().$client.query(
      `select job.payload from graphile_worker._private_jobs as job
       join graphile_worker._private_tasks as task on task.id = job.task_id
       where task.identifier = $1`,
      [REFRESH_OUTDATED_GAMES_JOB.name]
    );
    expect(rows).toHaveLength(1);

    return rows[0]?.payload;
  }

  it("is queued only while a game was stored by an earlier version, behind every job a visitor waits on", async () => {
    await storeGames({ ids: [1], dataVersion: GAME_DATA_VERSION });
    expect(await enqueueOutdatedGamesRefresh(database())).toBe(false);
    expect(await queued()).toEqual([]);

    await storeGames({ ids: [2], dataVersion: GAME_DATA_VERSION - 1 });
    expect(await enqueueOutdatedGamesRefresh(database())).toBe(true);
    expect(await enqueueOutdatedGamesRefresh(database())).toBe(true);
    expect(await queued()).toEqual([
      {
        key: REFRESH_OUTDATED_GAMES_JOB.name,
        priority: JOB_PRIORITY.outdatedRefetch,
        running: false,
      },
    ]);
  });

  it("refetches one batch, leaves current games alone and queues the next", async () => {
    const ids = Array.from({ length: THING_BATCH_SIZE + 1 }, (_, i) => i + 1);
    await storeGames({ ids, dataVersion: GAME_DATA_VERSION - 1 });
    await storeGames({ ids: [100], dataVersion: GAME_DATA_VERSION });
    const asked: number[][] = [];
    const service = createService((options) => {
      asked.push(options.bggIds);
      return answerAll(options);
    });

    await service.runOutdatedGamesRefresh({ afterId: 0, failed: 0 }, ATTEMPT);

    expect(asked).toEqual([ids.slice(0, THING_BATCH_SIZE)]);
    expect(await getGame(database(), { bggId: 1 })).toMatchObject({
      name: "New 1",
      dataVersion: GAME_DATA_VERSION,
    });
    expect(await queued()).toHaveLength(1);

    await service.runOutdatedGamesRefresh(
      { afterId: THING_BATCH_SIZE, failed: 0 },
      ATTEMPT
    );
    expect(asked[1]).toEqual([THING_BATCH_SIZE + 1]);
    expect(await enqueueOutdatedGamesRefresh(database())).toBe(false);
  });

  it("ends its pass at a game BGG no longer lists rather than asking for it forever", async () => {
    await storeGames({ ids: [5], dataVersion: GAME_DATA_VERSION - 1 });
    const service = createService(() =>
      Promise.resolve({ things: [], others: [], rejected: [] })
    );

    await service.runOutdatedGamesRefresh({ afterId: 0, failed: 0 }, ATTEMPT);

    expect(await queued()).toEqual([]);
    expect(await getGame(database(), { bggId: 5 })).toMatchObject({
      name: "Old 5",
    });
  });

  it("passes over a batch only once its last attempt fails", async () => {
    const ids = Array.from({ length: THING_BATCH_SIZE + 1 }, (_, i) => i + 1);
    await storeGames({ ids, dataVersion: GAME_DATA_VERSION - 1 });
    const service = createService(() => Promise.reject(new Error("BGG down")));

    await expect(
      service.runOutdatedGamesRefresh({ afterId: 0, failed: 0 }, ATTEMPT)
    ).rejects.toThrow("BGG down");
    expect(await queued()).toEqual([]);

    await expect(
      service.runOutdatedGamesRefresh(
        { afterId: 0, failed: 0 },
        { attempt: 3, maxAttempts: 3, isLastAttempt: true }
      )
    ).rejects.toThrow("BGG down");
    expect(await queued()).toHaveLength(1);
  });

  it("ends its pass at the third batch in a row to fail, and counts from none after one stored", async () => {
    const ids = Array.from({ length: THING_BATCH_SIZE + 1 }, (_, i) => i + 1);
    await storeGames({ ids, dataVersion: GAME_DATA_VERSION - 1 });
    const lastAttempt = { attempt: 3, maxAttempts: 3, isLastAttempt: true };
    const failing = createService(() => Promise.reject(new Error("BGG down")));

    await expect(
      failing.runOutdatedGamesRefresh({ afterId: 0, failed: 2 }, lastAttempt)
    ).rejects.toThrow("BGG down");
    expect(await queued()).toEqual([]);

    await expect(
      failing.runOutdatedGamesRefresh({ afterId: 0, failed: 1 }, lastAttempt)
    ).rejects.toThrow("BGG down");
    expect(await queuedPayload()).toEqual({
      afterId: THING_BATCH_SIZE,
      failed: 2,
    });

    await createService(answerAll).runOutdatedGamesRefresh(
      { afterId: 0, failed: 2 },
      ATTEMPT
    );
    expect(await queuedPayload()).toEqual({
      afterId: THING_BATCH_SIZE,
      failed: 0,
    });
  });
});
