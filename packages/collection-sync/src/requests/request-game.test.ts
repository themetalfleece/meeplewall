import { upsertGame } from "@meeplewall/db/repositories/games";
import { recordGameMarks } from "@meeplewall/db/repositories/not-found-games";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import {
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
} from "@meeplewall/jobs/queue";
import { defineTask, runJobsOnce } from "@meeplewall/jobs/runner";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { toGameInput } from "../games/game-input.ts";
import { runCleanup } from "../maintenance/maintenance.ts";
import { CollectionSyncService } from "../sync/collection-sync-service.ts";
import { THING_JOB, thingJobKey } from "../sync/jobs.ts";
import {
  bggThing,
  FakeBggThingClient,
  FakeBggUserClient,
  FakeCollectionProvider,
  RecordingLogger,
  RecordingRevalidate,
} from "../testing/bgg-fakes.ts";
import {
  GAME_FETCH_HOURLY_CAP,
  GAME_FETCH_QUEUE_CAP,
  IP_CAP_WINDOW_SECONDS,
  IP_GAME_FETCH_HOURLY_CAP,
  IP_GAME_FETCH_WAITING_CAP,
  IP_WAITING_CAP_RETRY_AFTER_SECONDS,
  QUEUE_CAP_RETRY_AFTER_SECONDS,
} from "./caps.ts";
import { GAME_MARK_MAX_AGE_SECONDS } from "./freshness.ts";
import { readGameFetchStatus, requestGameFetch } from "./request-game.ts";

const serverUrl = await resolveTestServerUrl();

const CATAN = bggThing({ bggId: 13, name: "CATAN" });
const AZUL_ID = 230_802;

/** An id no test stores, marks or queues unless it says so. */
const NEW_ID = 4_242;

const IP = "test-ip-hash";

/** The first id of the rows a test writes for fetches already done. */
const FINISHED_ID_START = 100_000;

/** The first id of the fetches a test queues to fill the queue. */
const QUEUED_ID_START = 200_000;

describe.skipIf(serverUrl === undefined)("requestGameFetch", () => {
  const database = useTestDatabase(serverUrl);

  function request({
    bggId = CATAN.bggId,
    ipHash = IP,
  }: {
    bggId?: number;
    ipHash?: string;
  } = {}) {
    return requestGameFetch(database(), {
      bggId,
      requester: { verified: true, ipHash },
    });
  }

  function queuedFetches() {
    return listQueuedJobs(database(), { task: THING_JOB.name });
  }

  async function countedRows() {
    const result = await database().execute(
      sql`select ip_hash, bgg_id from ip_game_requests order by bgg_id, ip_hash`
    );
    return result.rows;
  }

  function storeCatan() {
    return upsertGame(database(), { game: toGameInput({ thing: CATAN }) });
  }

  /** Queues a batch as a collection sync would, at `priority`. */
  function queueBatch({
    bggIds,
    priority,
  }: {
    bggIds: number[];
    priority: number;
  }) {
    return enqueueJob(database(), {
      job: THING_JOB,
      payload: { bggIds },
      jobKey: thingJobKey(bggIds),
      priority,
      jobKeyMode: "preserve_run_at",
    });
  }

  /** Has a worker take every waiting `thing` job, as the sync worker does once it starts one. */
  async function startEveryFetch() {
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now(), locked_by = 'another-worker', attempts = 1
    `);
  }

  /** Completes every queued job, as the sync worker does once a fetch is done. */
  async function finishEveryFetch() {
    await database().execute(
      sql`select graphile_worker.complete_jobs(array(select id from graphile_worker.jobs))`
    );
  }

  /** Writes `count` rows for `ipHash`, the oldest `oldestAgeSeconds` old, with no job behind them. */
  async function writeFinishedRows({
    count,
    ipHash,
    oldestAgeSeconds,
  }: {
    count: number;
    ipHash: (index: number) => string;
    oldestAgeSeconds: number;
  }) {
    for (let index = 0; index < count; index += 1) {
      await database().execute(sql`
        insert into ip_game_requests (ip_hash, bgg_id, requested_at)
        values (${ipHash(index)}, ${FINISHED_ID_START + index},
          now() - make_interval(secs => ${index === 0 ? oldestAgeSeconds : 60}))
      `);
    }
  }

  /** Queues `count` fetches of new ids, five from each IP so no per-IP cap is met. */
  async function fillQueue({
    count,
    firstIpHashes = [],
  }: {
    count: number;
    firstIpHashes?: string[];
  }) {
    for (let index = 0; index < count; index += 1) {
      const group = Math.floor(index / IP_GAME_FETCH_WAITING_CAP);
      const ipHash = firstIpHashes[group] ?? `filler-ip-${group}`;
      expect(
        (await request({ bggId: QUEUED_ID_START + index, ipHash })).kind
      ).toBe("started");
    }
  }

  it("queues one fetch of the game at the game page's priority, and writes its row", async () => {
    expect(await request()).toEqual({ kind: "started" });

    expect(await queuedFetches()).toEqual([
      {
        key: thingJobKey([CATAN.bggId]),
        priority: JOB_PRIORITY.newGamePage,
        running: false,
      },
    ]);
    expect(await countedRows()).toEqual([{ ip_hash: IP, bgg_id: CATAN.bggId }]);
  });

  it("leaves neither the job nor the row when the caller's transaction rolls back", async () => {
    await database()
      .transaction(async (transaction) => {
        await requestGameFetch(transaction, {
          bggId: CATAN.bggId,
          requester: { verified: true, ipHash: IP },
        });
        throw new Error("roll back");
      })
      .catch(() => undefined);

    expect(await queuedFetches()).toEqual([]);
    expect(await countedRows()).toEqual([]);
  });

  it("joins the fetch already queued for the game, writing no row", async () => {
    await request();

    expect(await request({ ipHash: "second-ip" })).toEqual({ kind: "queued" });
    expect(await queuedFetches()).toHaveLength(1);
    expect(await countedRows()).toEqual([{ ip_hash: IP, bgg_id: CATAN.bggId }]);
  });

  it("finds the one batch holding the game among many others, an id that only starts like it included", async () => {
    for (let index = 0; index < 50; index += 1) {
      await queueBatch({
        bggIds: [1_000 + index, 2_000 + index],
        priority: JOB_PRIORITY.staleRefetch,
      });
    }
    await queueBatch({
      bggIds: [CATAN.bggId * 10, CATAN.bggId * 100 + 1],
      priority: JOB_PRIORITY.staleRefetch,
    });
    await queueBatch({
      bggIds: [7, CATAN.bggId, 9_999],
      priority: JOB_PRIORITY.staleRefetch,
    });

    expect(await request()).toEqual({ kind: "queued" });
    const raised = (await queuedFetches()).filter(
      (job) => job.priority === JOB_PRIORITY.newGamePage
    );
    expect(raised.map((job) => job.key)).toEqual([
      thingJobKey([7, CATAN.bggId, 9_999]),
    ]);
  });

  it("joins a collection's waiting batch that holds the game, raising it to the game page's priority", async () => {
    await queueBatch({
      bggIds: [AZUL_ID, CATAN.bggId],
      priority: JOB_PRIORITY.staleRefetch,
    });

    expect(await request()).toEqual({ kind: "queued" });
    expect(await queuedFetches()).toEqual([
      {
        key: thingJobKey([AZUL_ID, CATAN.bggId]),
        priority: JOB_PRIORITY.newGamePage,
        running: false,
      },
    ]);
    expect(await countedRows()).toEqual([]);
  });

  it("never moves a batch it joins down from a more urgent priority", async () => {
    await queueBatch({
      bggIds: [AZUL_ID, CATAN.bggId],
      priority: JOB_PRIORITY.refresh,
    });

    expect(await request()).toEqual({ kind: "queued" });
    expect(await queuedFetches()).toEqual([
      expect.objectContaining({ priority: JOB_PRIORITY.refresh }),
    ]);
  });

  it("joins a batch already running that holds the game, queuing nothing and writing no row", async () => {
    await request();
    await startEveryFetch();

    expect(await request({ ipHash: "second-ip" })).toEqual({ kind: "queued" });
    const jobs = await database().execute(
      sql`select key, attempts, locked_by from graphile_worker.jobs`
    );
    expect(jobs.rows).toEqual([
      {
        key: thingJobKey([CATAN.bggId]),
        attempts: 1,
        locked_by: "another-worker",
      },
    ]);
    expect(await countedRows()).toEqual([{ ip_hash: IP, bgg_id: CATAN.bggId }]);
  });

  it("joins a collection's running batch that holds the game, even at every cap", async () => {
    for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
      await request({ bggId: 300 + index });
    }
    await queueBatch({
      bggIds: [AZUL_ID, CATAN.bggId],
      priority: JOB_PRIORITY.newCollection,
    });
    await startEveryFetch();

    expect(await request()).toEqual({ kind: "queued" });
    expect(await queuedFetches()).toHaveLength(IP_GAME_FETCH_WAITING_CAP + 1);
    expect(await countedRows()).toHaveLength(IP_GAME_FETCH_WAITING_CAP);
  });

  it("answers a stored game, queuing nothing and writing no row", async () => {
    await storeCatan();

    expect(await request()).toEqual({ kind: "stored", name: CATAN.name });
    expect(await queuedFetches()).toEqual([]);
    expect(await countedRows()).toEqual([]);
  });

  it("answers a stored game over a mark left beside it", async () => {
    await storeCatan();
    await database().execute(
      sql`insert into not_found_games (bgg_id, kind) values (${CATAN.bggId}, 'unknown')`
    );

    expect(await request()).toEqual({ kind: "stored", name: CATAN.name });
  });

  it.each(["unknown", "not_board_game"] as const)(
    "answers a fresh %s mark as not found, queuing nothing and writing no row",
    async (kind) => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: CATAN.bggId, kind }],
      });

      expect(await request()).toEqual({ kind: "not_found", mark: kind });
      expect(await queuedFetches()).toEqual([]);
      expect(await countedRows()).toEqual([]);
    }
  );

  it("answers a fresh unavailable mark with the seconds it has left, queuing nothing", async () => {
    await recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: CATAN.bggId, kind: "unavailable" }],
    });
    await database().execute(
      sql`update not_found_games set recorded_at = recorded_at - make_interval(secs => 600)`
    );

    const answer = await request();

    expect(answer).toMatchObject({ kind: "unavailable" });
    if (answer.kind !== "unavailable") {
      throw new Error("Expected unavailable");
    }
    const lifetime = GAME_MARK_MAX_AGE_SECONDS.unavailable;
    expect(answer.retryAfterSeconds).toBeGreaterThan(lifetime - 600 - 30);
    expect(answer.retryAfterSeconds).toBeLessThanOrEqual(lifetime - 600);
    expect(await queuedFetches()).toEqual([]);
    expect(await countedRows()).toEqual([]);
  });

  it.each(["unknown", "not_board_game", "unavailable"] as const)(
    "joins a collection's batch holding the game over a fresh %s mark, answering queued and writing no row",
    async (kind) => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: CATAN.bggId, kind }],
      });
      await queueBatch({
        bggIds: [AZUL_ID, CATAN.bggId],
        priority: JOB_PRIORITY.staleRefetch,
      });

      expect(await request()).toEqual({ kind: "queued" });
      expect(await queuedFetches()).toEqual([
        {
          key: thingJobKey([AZUL_ID, CATAN.bggId]),
          priority: JOB_PRIORITY.newGamePage,
          running: false,
        },
      ]);
      expect(await countedRows()).toEqual([]);
    }
  );

  it.each(["unknown", "not_board_game", "unavailable"] as const)(
    "queues the game once its %s mark is past its lifetime",
    async (kind) => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: CATAN.bggId, kind }],
      });
      await database().execute(
        sql`update not_found_games set recorded_at = recorded_at - make_interval(secs => ${GAME_MARK_MAX_AGE_SECONDS[kind] + 1})`
      );

      expect(await request()).toEqual({ kind: "started" });
    }
  );

  it("queues a game again once its spent fetch's unavailable mark has expired, with every attempt back", async () => {
    const bgg = new FakeBggThingClient({ things: [] });
    bgg.failWith(new Error("BGG is down"));
    const service = new CollectionSyncService({
      database: database(),
      bgg,
      provider: new FakeCollectionProvider({ collections: {} }),
      users: new FakeBggUserClient(),
      logger: new RecordingLogger(),
      revalidate: new RecordingRevalidate().revalidate,
      now: () => new Date(),
    });
    const tasks = [
      defineTask(THING_JOB, (payload, context) =>
        service.runThingJob(payload, context)
      ),
    ];
    expect(await request()).toEqual({ kind: "started" });
    for (let attempt = 0; attempt < THING_JOB.maxAttempts; attempt += 1) {
      await runJobsOnce({ pgPool: database().$client, tasks });
      await database().execute(sql`
        select graphile_worker.reschedule_jobs(
          array(select id from graphile_worker.jobs where attempts < max_attempts),
          run_at := now()
        )
      `);
    }

    expect(await queuedFetches()).toEqual([]);
    expect(await request()).toMatchObject({ kind: "unavailable" });

    await database().execute(
      sql`update not_found_games set recorded_at = recorded_at - make_interval(secs => ${GAME_MARK_MAX_AGE_SECONDS.unavailable + 1})`
    );

    expect(await request()).toEqual({ kind: "started" });
    const jobs = await database().execute(
      sql`select attempts from graphile_worker.jobs where key = ${thingJobKey([CATAN.bggId])}`
    );
    expect(jobs.rows).toEqual([{ attempts: 0 }]);
    expect(await queuedFetches()).toEqual([
      {
        key: thingJobKey([CATAN.bggId]),
        priority: JOB_PRIORITY.newGamePage,
        running: false,
      },
    ]);
  });

  it("queues one fetch for concurrent requests for one game, and writes one row", async () => {
    const answers = await Promise.all(
      ["a", "b", "c", "d"].map((ipHash) => request({ ipHash }))
    );

    expect(answers.filter((answer) => answer.kind === "started")).toHaveLength(
      1
    );
    expect(answers.filter((answer) => answer.kind === "queued")).toHaveLength(
      3
    );
    expect(await queuedFetches()).toHaveLength(1);
    expect(await countedRows()).toHaveLength(1);
  });

  describe("the caps", () => {
    it(`refuses a new fetch once ${GAME_FETCH_QUEUE_CAP} fetches wait or run across the site, queuing nothing`, async () => {
      await fillQueue({ count: GAME_FETCH_QUEUE_CAP });

      expect(await request({ ipHash: "fresh-ip" })).toEqual({
        kind: "busy",
        cap: "queue",
        retryAfterSeconds: QUEUE_CAP_RETRY_AFTER_SECONDS,
      });
      expect(await queuedFetches()).toHaveLength(GAME_FETCH_QUEUE_CAP);
      expect(await countedRows()).toHaveLength(GAME_FETCH_QUEUE_CAP);
    });

    it("queues a new fetch while one place is left in the queue", async () => {
      await fillQueue({ count: GAME_FETCH_QUEUE_CAP - 1 });

      expect((await request({ ipHash: "fresh-ip" })).kind).toBe("started");
    });

    it("counts a running fetch as waiting", async () => {
      await fillQueue({ count: GAME_FETCH_QUEUE_CAP });
      await startEveryFetch();

      expect(await request({ ipHash: "fresh-ip" })).toMatchObject({
        kind: "busy",
        cap: "queue",
      });
    });

    it("counts by its own rows: a collection batch a game page raised is not counted", async () => {
      await fillQueue({ count: GAME_FETCH_QUEUE_CAP - 1 });
      await queueBatch({
        bggIds: [AZUL_ID, CATAN.bggId],
        priority: JOB_PRIORITY.staleRefetch,
      });
      expect(await request({ ipHash: "fresh-ip" })).toEqual({
        kind: "queued",
      });

      expect((await request({ bggId: NEW_ID, ipHash: "fresh-ip" })).kind).toBe(
        "started"
      );
    });

    it("stops counting a fetch as waiting once it has spent every attempt", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await request({ bggId: 300 + index });
      }
      await database().execute(
        sql`update graphile_worker._private_jobs set attempts = max_attempts`
      );

      expect((await request({ bggId: NEW_ID })).kind).toBe("started");
    });

    it("keeps counting a running fetch whose key a collection's later batch of the game alone took over", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await request({ bggId: 300 + index });
      }
      await startEveryFetch();
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await queueBatch({
          bggIds: [300 + index],
          priority: JOB_PRIORITY.newCollection,
        });
      }

      expect(await request({ bggId: NEW_ID })).toMatchObject({
        kind: "busy",
        cap: "ip_waiting",
      });
    });

    it("keeps counting a fetch still waiting after the hour, through the hourly cleanup, and lets its row go once it is done", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await request({ bggId: 300 + index });
      }
      // As an hour and more of waiting would leave them: each row and its job age together.
      const age = IP_CAP_WINDOW_SECONDS + 60;
      await database().execute(
        sql`update ip_game_requests set requested_at = requested_at - make_interval(secs => ${age})`
      );
      await database().execute(
        sql`update graphile_worker._private_jobs set created_at = created_at - make_interval(secs => ${age})`
      );

      await runCleanup(database());

      expect(await countedRows()).toHaveLength(IP_GAME_FETCH_WAITING_CAP);
      expect(await request({ bggId: NEW_ID })).toMatchObject({
        kind: "busy",
        cap: "ip_waiting",
      });

      await finishEveryFetch();
      await runCleanup(database());

      expect(await countedRows()).toEqual([]);
    });

    it("stops counting a fetch once it is done, even when a collection queues the same game alone later", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await request({ bggId: 300 + index });
      }
      await finishEveryFetch();
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await queueBatch({
          bggIds: [300 + index],
          priority: JOB_PRIORITY.newCollection,
        });
      }

      expect((await request({ bggId: NEW_ID })).kind).toBe("started");
    });

    it(`refuses a new fetch once the site queued ${GAME_FETCH_HOURLY_CAP} within the hour, until the oldest leaves it`, async () => {
      await writeFinishedRows({
        count: GAME_FETCH_HOURLY_CAP,
        ipHash: (index) => `hourly-ip-${index}`,
        oldestAgeSeconds: IP_CAP_WINDOW_SECONDS - 600,
      });

      const refused = await request({ ipHash: "fresh-ip" });

      expect(refused).toMatchObject({ kind: "busy", cap: "hourly" });
      if (refused.kind !== "busy") {
        throw new Error("Expected a refusal");
      }
      expect(refused.retryAfterSeconds).toBeGreaterThan(600 - 30);
      expect(refused.retryAfterSeconds).toBeLessThanOrEqual(600);
      expect(await queuedFetches()).toEqual([]);
    });

    it("queues a new fetch while one place is left in the site's hour, rows over an hour old not counted", async () => {
      await writeFinishedRows({
        count: GAME_FETCH_HOURLY_CAP,
        ipHash: (index) => `hourly-ip-${index}`,
        oldestAgeSeconds: IP_CAP_WINDOW_SECONDS + 1,
      });

      expect((await request({ ipHash: "fresh-ip" })).kind).toBe("started");
    });

    it(`refuses the ${IP_GAME_FETCH_HOURLY_CAP + 1}st fetch from one IP within the hour, the same game again counting`, async () => {
      for (let index = 0; index < IP_GAME_FETCH_HOURLY_CAP; index += 1) {
        expect((await request()).kind).toBe("started");
        await finishEveryFetch();
      }

      const refused = await request();

      expect(refused).toMatchObject({ kind: "busy", cap: "ip_hourly" });
      if (refused.kind !== "busy") {
        throw new Error("Expected a refusal");
      }
      expect(refused.retryAfterSeconds).toBeGreaterThan(
        IP_CAP_WINDOW_SECONDS - 60
      );
      expect(refused.retryAfterSeconds).toBeLessThanOrEqual(
        IP_CAP_WINDOW_SECONDS
      );
      expect(await queuedFetches()).toEqual([]);
      expect((await request({ ipHash: "other-ip" })).kind).toBe("started");
    });

    it("lets an IP queue while one place is left in its hour, rows over an hour old not counted", async () => {
      await writeFinishedRows({
        count: IP_GAME_FETCH_HOURLY_CAP,
        ipHash: () => IP,
        oldestAgeSeconds: IP_CAP_WINDOW_SECONDS + 1,
      });

      expect((await request()).kind).toBe("started");
    });

    it(`refuses a fetch from an IP with ${IP_GAME_FETCH_WAITING_CAP} waiting, until one is done`, async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        expect((await request({ bggId: 300 + index })).kind).toBe("started");
      }

      expect(await request({ bggId: NEW_ID })).toEqual({
        kind: "busy",
        cap: "ip_waiting",
        retryAfterSeconds: IP_WAITING_CAP_RETRY_AFTER_SECONDS,
      });
      expect(await countedRows()).toHaveLength(IP_GAME_FETCH_WAITING_CAP);
      expect((await request({ bggId: NEW_ID, ipHash: "other-ip" })).kind).toBe(
        "started"
      );

      await finishEveryFetch();

      expect((await request({ bggId: NEW_ID + 1 })).kind).toBe("started");
    });

    it("lets an IP queue while one of its waiting places is left", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP - 1; index += 1) {
        await request({ bggId: 300 + index });
      }

      expect((await request({ bggId: NEW_ID })).kind).toBe("started");
    });

    it("checks the caps in order: the queue, the site's hour, the IP's hour, then the IP's waiting fetches", async () => {
      await fillQueue({ count: GAME_FETCH_QUEUE_CAP, firstIpHashes: [IP] });
      await writeFinishedRows({
        count: GAME_FETCH_HOURLY_CAP,
        ipHash: () => IP,
        oldestAgeSeconds: 60,
      });

      expect(await request({ bggId: NEW_ID })).toMatchObject({ cap: "queue" });

      await database().execute(sql`
        select graphile_worker.complete_jobs(array(
          select id from graphile_worker.jobs where key not in (
            select 'thing:' || bgg_id from ip_game_requests where ip_hash = ${IP}
          )
        ))
      `);
      expect(await request({ bggId: NEW_ID })).toMatchObject({
        cap: "hourly",
      });

      await database().execute(
        sql`delete from ip_game_requests where ip_hash <> ${IP} or bgg_id between ${FINISHED_ID_START + IP_GAME_FETCH_HOURLY_CAP} and ${QUEUED_ID_START - 1}`
      );
      expect(await request({ bggId: NEW_ID })).toMatchObject({
        cap: "ip_hourly",
      });

      await database().execute(
        sql`delete from ip_game_requests where bgg_id < ${QUEUED_ID_START}`
      );
      expect(await request({ bggId: NEW_ID })).toMatchObject({
        cap: "ip_waiting",
      });
    });

    it("lets a request at every cap join a waiting fetch, and answers a stored game and a mark", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP; index += 1) {
        await request({ bggId: 300 + index });
      }
      await storeCatan();
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: AZUL_ID, kind: "unknown" }],
      });

      expect(await request({ bggId: 300 })).toEqual({ kind: "queued" });
      expect(await request()).toEqual({ kind: "stored", name: CATAN.name });
      expect(await request({ bggId: AZUL_ID })).toEqual({
        kind: "not_found",
        mark: "unknown",
      });
      expect(await countedRows()).toHaveLength(IP_GAME_FETCH_WAITING_CAP);
    });

    it("lets only one of several concurrent requests from one IP take its last waiting place", async () => {
      for (let index = 0; index < IP_GAME_FETCH_WAITING_CAP - 1; index += 1) {
        await request({ bggId: 300 + index });
      }

      const answers = await Promise.all(
        [1, 2, 3, 4].map((offset) => request({ bggId: NEW_ID + offset }))
      );

      expect(
        answers.filter((answer) => answer.kind === "started")
      ).toHaveLength(1);
      expect(answers.filter((answer) => answer.kind === "busy")).toHaveLength(
        3
      );
      expect(await countedRows()).toHaveLength(IP_GAME_FETCH_WAITING_CAP);
    });
  });
});

describe.skipIf(serverUrl === undefined)("readGameFetchStatus", () => {
  const database = useTestDatabase(serverUrl);

  function status(bggId = CATAN.bggId) {
    return readGameFetchStatus(database(), { bggId });
  }

  function queueBatch(bggIds: number[]) {
    return enqueueJob(database(), {
      job: THING_JOB,
      payload: { bggIds },
      jobKey: thingJobKey(bggIds),
      priority: JOB_PRIORITY.newCollection,
      jobKeyMode: "preserve_run_at",
    });
  }

  it("is idle when nothing is stored, marked or queued for the id", async () => {
    await queueBatch([AZUL_ID]);

    expect(await status()).toEqual({ state: "idle" });
  });

  it("is queued while a batch holding the game waits", async () => {
    await queueBatch([AZUL_ID, CATAN.bggId]);

    expect(await status()).toEqual({ state: "queued" });
  });

  it("is running while a worker holds a batch with the game", async () => {
    await queueBatch([AZUL_ID, CATAN.bggId]);
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now(), locked_by = 'another-worker', attempts = 1
    `);

    expect(await status()).toEqual({ state: "running" });
  });

  it("is running while a worker holds the game's fetch, even once a batch of the game alone took over its key", async () => {
    await queueBatch([CATAN.bggId]);
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now(), locked_by = 'another-worker', attempts = 1
    `);
    await queueBatch([CATAN.bggId]);

    expect(
      (await listQueuedJobs(database(), { task: THING_JOB.name })).map(
        (job) => job.running
      )
    ).toEqual([false]);
    expect(await status()).toEqual({ state: "running" });
    expect(await status(AZUL_ID)).toEqual({ state: "idle" });
  });

  it("is idle once the batch holding the game has spent every attempt", async () => {
    await queueBatch([CATAN.bggId]);
    await database().execute(
      sql`update graphile_worker._private_jobs set attempts = max_attempts`
    );

    expect(await status()).toEqual({ state: "idle" });
  });

  it("is stored with the game's name, over a mark left beside it and a batch still holding it", async () => {
    await upsertGame(database(), { game: toGameInput({ thing: CATAN }) });
    await database().execute(
      sql`insert into not_found_games (bgg_id, kind) values (${CATAN.bggId}, 'unknown')`
    );
    await queueBatch([CATAN.bggId]);

    expect(await status()).toEqual({ state: "stored", name: CATAN.name });
  });

  it.each(["unknown", "not_board_game"] as const)(
    "is not found with the kind of a fresh %s mark",
    async (kind) => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: CATAN.bggId, kind }],
      });
      await queueBatch([AZUL_ID]);

      expect(await status()).toEqual({ state: "not_found", kind });
    }
  );

  it.each(["unknown", "not_board_game", "unavailable"] as const)(
    "is queued, over a fresh %s mark, while a batch a collection sync queued since holds the game",
    async (kind) => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [{ bggId: CATAN.bggId, kind }],
      });
      await queueBatch([AZUL_ID, CATAN.bggId]);

      expect(await status()).toEqual({ state: "queued" });
    }
  );

  it("is running, over a fresh unavailable mark, while a worker holds a batch with the game", async () => {
    await recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: CATAN.bggId, kind: "unavailable" }],
    });
    await queueBatch([AZUL_ID, CATAN.bggId]);
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now(), locked_by = 'another-worker', attempts = 1
    `);

    expect(await status()).toEqual({ state: "running" });
  });

  it("is unavailable with the seconds a fresh unavailable mark has left", async () => {
    await recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: CATAN.bggId, kind: "unavailable" }],
    });

    const answer = await status();

    expect(answer).toMatchObject({ state: "unavailable" });
    if (answer.state !== "unavailable") {
      throw new Error("Expected unavailable");
    }
    expect(answer.retryAfterSeconds).toBeGreaterThan(
      GAME_MARK_MAX_AGE_SECONDS.unavailable - 30
    );
    expect(answer.retryAfterSeconds).toBeLessThanOrEqual(
      GAME_MARK_MAX_AGE_SECONDS.unavailable
    );
  });

  it("is idle once a mark is past its lifetime", async () => {
    await recordGameMarks(database(), {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: CATAN.bggId, kind: "unknown" }],
    });
    await database().execute(
      sql`update not_found_games set recorded_at = recorded_at - make_interval(secs => ${GAME_MARK_MAX_AGE_SECONDS.unknown + 1})`
    );

    expect(await status()).toEqual({ state: "idle" });
  });
});
