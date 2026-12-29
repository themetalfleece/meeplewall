import { defineJob, enqueueJob } from "@meeplewall/jobs/queue";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { DatabaseExecutor } from "../database.ts";
import { ipGameRequests } from "../schema/ip-game-requests.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import {
  deleteExpiredIpGameRequests,
  recordIpGameRequest,
  summarizeIpGameRequests,
} from "./ip-game-requests.ts";

const serverUrl = await resolveTestServerUrl();

const HOUR = 60 * 60;

const FETCH_JOB = defineJob({
  name: "fetch",
  payload: z.object({ ids: z.array(z.number()) }),
  maxAttempts: 2,
});

const JOB = { task: FETCH_JOB.name, idsField: "ids" };

describe.skipIf(serverUrl === undefined)("IP game requests", () => {
  const database = useTestDatabase(serverUrl);

  it("keeps a row for every request, the same game from the same IP again included", async () => {
    await database()
      .insert(ipGameRequests)
      .values([
        { ipHash: "a", bggId: 13 },
        { ipHash: "a", bggId: 13 },
      ]);

    expect(await database().select().from(ipGameRequests)).toHaveLength(2);
  });

  it("deletes only the rows past their age", async () => {
    await database()
      .insert(ipGameRequests)
      .values([
        {
          ipHash: "a",
          bggId: 1,
          requestedAt: sql`now() - make_interval(secs => ${HOUR + 1})`,
        },
        {
          ipHash: "a",
          bggId: 2,
          requestedAt: sql`now() - make_interval(secs => ${HOUR - 60})`,
        },
      ]);

    expect(
      await deleteExpiredIpGameRequests(database(), {
        maxAgeSeconds: HOUR,
        job: JOB,
      })
    ).toBe(1);
    expect(
      (await database().select().from(ipGameRequests)).map(({ bggId }) => bggId)
    ).toEqual([2]);
  });

  function queueFetch(id: number) {
    return queueFetchOn(database(), id);
  }

  function queueFetchOn(executor: DatabaseExecutor, id: number) {
    return enqueueJob(executor, {
      job: FETCH_JOB,
      payload: { ids: [id] },
      jobKey: `fetch:${id}`,
      priority: 0,
      jobKeyMode: "preserve_run_at",
    });
  }

  function summarize(ipHash = "a") {
    return summarizeIpGameRequests(database(), {
      ipHash,
      windowSeconds: HOUR,
      job: JOB,
    });
  }

  it("summarizes no rows as nothing waiting and nothing recent", async () => {
    expect(await summarize()).toEqual({
      waiting: 0,
      waitingFromIp: 0,
      recent: { count: 0, secondsUntilOldestLeaves: null },
      recentFromIp: { count: 0, secondsUntilOldestLeaves: null },
    });
  });

  it("counts every recorded row within the window, site-wide and for the IP, with when the oldest leaves", async () => {
    await recordIpGameRequest(database(), { ipHash: "a", bggId: 13 });
    await recordIpGameRequest(database(), { ipHash: "a", bggId: 13 });
    await recordIpGameRequest(database(), { ipHash: "b", bggId: 14 });
    await database().execute(sql`
      update ip_game_requests set requested_at = now() - make_interval(secs => 600)
      where ip_hash = 'b'
    `);
    await database()
      .insert(ipGameRequests)
      .values({
        ipHash: "a",
        bggId: 15,
        requestedAt: sql`now() - make_interval(secs => ${HOUR + 1})`,
      });

    const summary = await summarize();

    expect(summary.recent.count).toBe(3);
    expect(summary.recentFromIp.count).toBe(2);
    expect(summary.recent.secondsUntilOldestLeaves).toBeGreaterThan(
      HOUR - 600 - 30
    );
    expect(summary.recent.secondsUntilOldestLeaves).toBeLessThanOrEqual(
      HOUR - 600
    );
    expect(summary.recentFromIp.secondsUntilOldestLeaves).toBeGreaterThan(
      HOUR - 30
    );
  });

  it("counts a game as waiting only while the job its row queued is still to run", async () => {
    await database().transaction(async (transaction) => {
      await enqueueJob(transaction, {
        job: FETCH_JOB,
        payload: { ids: [13] },
        jobKey: "fetch:13",
        priority: 0,
        jobKeyMode: "preserve_run_at",
      });
      await recordIpGameRequest(transaction, { ipHash: "a", bggId: 13 });
    });
    await recordIpGameRequest(database(), { ipHash: "b", bggId: 14 });

    expect(await summarize()).toMatchObject({ waiting: 1, waitingFromIp: 1 });
    expect(await summarize("b")).toMatchObject({
      waiting: 1,
      waitingFromIp: 0,
    });

    await database().execute(
      sql`update graphile_worker._private_jobs set attempts = max_attempts`
    );

    expect(await summarize()).toMatchObject({ waiting: 0, waitingFromIp: 0 });
  });

  it("does not count a row as waiting for a job under its key queued after it", async () => {
    await recordIpGameRequest(database(), { ipHash: "a", bggId: 13 });
    await queueFetch(13);

    expect(await summarize()).toMatchObject({ waiting: 0, waitingFromIp: 0 });
  });

  it("keeps a row past its age while its own fetch still waits or runs, and counts it as waiting", async () => {
    await database().transaction(async (transaction) => {
      await enqueueJob(transaction, {
        job: FETCH_JOB,
        payload: { ids: [13] },
        jobKey: "fetch:13",
        priority: 0,
        jobKeyMode: "preserve_run_at",
      });
      await recordIpGameRequest(transaction, { ipHash: "a", bggId: 13 });
      await recordIpGameRequest(transaction, { ipHash: "a", bggId: 14 });
    });
    // As two hours passing would leave them: the row and its job age together.
    await database().execute(
      sql`update ip_game_requests set requested_at = requested_at - make_interval(secs => ${2 * HOUR})`
    );
    await database().execute(
      sql`update graphile_worker._private_jobs set created_at = created_at - make_interval(secs => ${2 * HOUR})`
    );

    expect(
      await deleteExpiredIpGameRequests(database(), {
        maxAgeSeconds: HOUR,
        job: JOB,
      })
    ).toBe(1);
    expect(
      (await database().select().from(ipGameRequests)).map(({ bggId }) => bggId)
    ).toEqual([13]);
    expect(await summarize()).toMatchObject({ waiting: 1, waitingFromIp: 1 });
  });

  it("counts a running fetch as waiting after a later enqueue under its key took the key over", async () => {
    await database().transaction(async (transaction) => {
      await queueFetchOn(transaction, 13);
      await recordIpGameRequest(transaction, { ipHash: "a", bggId: 13 });
    });
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now(), locked_by = 'another-worker', attempts = 1
    `);
    await queueFetch(13);

    const keys = await database().execute(
      sql`select key from graphile_worker._private_jobs order by id`
    );
    expect(keys.rows).toEqual([{ key: null }, { key: "fetch:13" }]);
    expect(await summarize()).toMatchObject({ waiting: 1, waitingFromIp: 1 });
  });

  it("counts only a job that fetches the row's game alone", async () => {
    await database().transaction(async (transaction) => {
      await enqueueJob(transaction, {
        job: FETCH_JOB,
        payload: { ids: [13, 14] },
        jobKey: "fetch:13,14",
        priority: 0,
        jobKeyMode: "preserve_run_at",
      });
      await recordIpGameRequest(transaction, { ipHash: "a", bggId: 13 });
    });

    expect(await summarize()).toMatchObject({ waiting: 0 });
  });
});
