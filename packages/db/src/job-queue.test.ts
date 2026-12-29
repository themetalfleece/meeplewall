import {
  defineJob,
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
  pruneSpentJobs,
  raiseJobPriority,
  releaseJobsOfGoneWorkers,
  retrySpentJobs,
} from "@meeplewall/jobs/queue";
import {
  defineTask,
  type JobContext,
  runJobsOnce,
} from "@meeplewall/jobs/runner";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { resolveTestServerUrl, useTestDatabase } from "./testing/vitest.ts";

// The queue's contract, run on the database this package migrates: @meeplewall/jobs cannot have a
// database suite of its own, since this package depends on it.

const serverUrl = await resolveTestServerUrl();

const ECHO_JOB = defineJob({
  name: "echo",
  payload: z.object({ label: z.string() }),
  maxAttempts: 2,
});

/** A job of another task, as the image processor's are to the sync worker. */
const OTHER_JOB = defineJob({
  name: "other",
  payload: z.object({ label: z.string() }),
  maxAttempts: 2,
});

describe.skipIf(serverUrl === undefined)("the job queue", () => {
  const database = useTestDatabase(serverUrl);

  function enqueueEcho({
    label,
    priority = 0,
    jobKey = `echo:${label}`,
  }: {
    label: string;
    priority?: number;
    jobKey?: string;
  }) {
    return enqueueJob(database(), {
      job: ECHO_JOB,
      payload: { label },
      jobKey,
      priority,
      jobKeyMode: "preserve_run_at",
    });
  }

  async function lastErrors(): Promise<(string | null)[]> {
    const result = await database().execute(
      sql`select last_error from graphile_worker.jobs order by id`
    );
    return z
      .array(z.object({ last_error: z.string().nullable() }))
      .parse(result.rows)
      .map((row) => row.last_error);
  }

  it("queues nothing when the caller's transaction rolls back, and one job when it commits", async () => {
    await database()
      .transaction(async (transaction) => {
        await enqueueJob(transaction, {
          job: ECHO_JOB,
          payload: { label: "rolled back" },
          jobKey: "echo:rolled back",
          priority: 0,
          jobKeyMode: "replace",
        });
        throw new Error("roll back");
      })
      .catch(() => undefined);
    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([]);

    await database().transaction(async (transaction) => {
      await enqueueJob(transaction, {
        job: ECHO_JOB,
        payload: { label: "kept" },
        jobKey: "echo:kept",
        priority: 0,
        jobKeyMode: "replace",
      });
    });

    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([
      { key: "echo:kept", priority: 0, running: false },
    ]);
  });

  it("refuses a payload that does not match the job's schema", async () => {
    await expect(
      enqueueJob(database(), {
        job: ECHO_JOB,
        // @ts-expect-error: the wrong shape on purpose.
        payload: { label: 7 },
        jobKey: "echo:bad",
        priority: 0,
        jobKeyMode: "replace",
      })
    ).rejects.toThrow();
  });

  it("merges a second enqueue under a waiting job's key, taking its priority", async () => {
    await enqueueEcho({ label: "one", priority: JOB_PRIORITY.staleRefetch });
    await enqueueEcho({ label: "one", priority: JOB_PRIORITY.refresh });

    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([
      { key: "echo:one", priority: JOB_PRIORITY.refresh, running: false },
    ]);
  });

  /**
   * Marks a job as a worker took it, as only the runner otherwise can: the vendor skill allows
   * this one write to the private table, to stage a job a dead worker left locked.
   */
  async function lockAsWorker({
    key,
    workerId,
    attemptsLeft,
    lockedSecondsAgo = 600,
  }: {
    key: string;
    workerId: string;
    attemptsLeft: number;
    lockedSecondsAgo?: number;
  }) {
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now() - make_interval(secs => ${lockedSecondsAgo}),
        locked_by = ${workerId},
        attempts = max_attempts - ${attemptsLeft}
      where key = ${key}
    `);
  }

  async function lockedBy(key: string): Promise<string | null> {
    const result = await database().execute(
      sql`select locked_by from graphile_worker.jobs where key = ${key}`
    );
    const [row] = z
      .array(z.object({ locked_by: z.string().nullable() }))
      .parse(result.rows);
    return row?.locked_by ?? null;
  }

  it("moves a waiting job up to a priority without replacing its payload", async () => {
    await enqueueEcho({ label: "first", priority: JOB_PRIORITY.staleRefetch });

    await raiseJobPriority(database(), {
      task: "echo",
      keys: ["echo:first"],
      priority: JOB_PRIORITY.refresh,
    });
    await raiseJobPriority(database(), {
      task: "echo",
      keys: ["echo:first"],
      priority: JOB_PRIORITY.image,
    });

    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([
      { key: "echo:first", priority: JOB_PRIORITY.refresh, running: false },
    ]);
    const seen: string[] = [];
    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(ECHO_JOB, (payload) => {
          seen.push(payload.label);
          return Promise.resolve();
        }),
      ],
    });
    expect(seen).toEqual(["first"]);
  });

  it("releases the jobs a gone worker left locked so they run again, and leaves other tasks' locks alone", async () => {
    await enqueueEcho({ label: "stuck" });
    await lockAsWorker({
      key: "echo:stuck",
      workerId: "gone-sync-worker",
      attemptsLeft: 1,
    });
    await enqueueJob(database(), {
      job: OTHER_JOB,
      payload: { label: "busy" },
      jobKey: "other:busy",
      priority: 0,
      jobKeyMode: "replace",
    });
    await lockAsWorker({
      key: "other:busy",
      workerId: "live-image-worker",
      attemptsLeft: 1,
    });

    expect(
      await releaseJobsOfGoneWorkers(database(), {
        tasks: ["echo"],
        lockedBefore: new Date(Date.now() - 60_000),
      })
    ).toEqual(["gone-sync-worker"]);

    expect(await lockedBy("other:busy")).toBe("live-image-worker");
    const seen: string[] = [];
    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(ECHO_JOB, (payload) => {
          seen.push(payload.label);
          return Promise.resolve();
        }),
      ],
    });
    expect(seen).toEqual(["stuck"]);
  });

  it("keeps the locks of a worker that took a job since the time given, as a lost lock's holder may still run it", async () => {
    await enqueueEcho({ label: "in-hand" });
    await lockAsWorker({
      key: "echo:in-hand",
      workerId: "previous-sync-worker",
      attemptsLeft: 1,
      lockedSecondsAgo: 10,
    });

    expect(
      await releaseJobsOfGoneWorkers(database(), {
        tasks: ["echo"],
        lockedBefore: new Date(Date.now() - 60_000),
      })
    ).toEqual([]);
    expect(await lockedBy("echo:in-hand")).toBe("previous-sync-worker");
  });

  it("leaves a released job that used every attempt dead, out of the queued list", async () => {
    await enqueueEcho({ label: "spent" });
    await lockAsWorker({
      key: "echo:spent",
      workerId: "gone-sync-worker",
      attemptsLeft: 0,
    });
    expect(await listQueuedJobs(database(), { task: "echo" })).toHaveLength(1);

    await releaseJobsOfGoneWorkers(database(), {
      tasks: ["echo"],
      lockedBefore: new Date(Date.now() - 60_000),
    });

    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([]);
  });

  it("lists only the keys asked for", async () => {
    await enqueueEcho({ label: "one" });
    await enqueueEcho({ label: "two" });

    expect(
      await listQueuedJobs(database(), { task: "echo", keys: ["echo:two"] })
    ).toEqual([{ key: "echo:two", priority: 0, running: false }]);
    expect(
      await listQueuedJobs(database(), { task: "echo", keys: [] })
    ).toEqual([]);
  });

  it("lists only the keys whose list after the prefix holds the value, waiting or running, and no spent one", async () => {
    for (const jobKey of [
      "echo:1,13",
      "echo:130",
      "echo:13",
      "other:13",
      "echo:7,13,9",
    ]) {
      await enqueueEcho({ label: jobKey, jobKey });
    }
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now(), locked_by = 'another-worker', attempts = 1
      where key = 'echo:13'
    `);
    await database().execute(sql`
      update graphile_worker._private_jobs set attempts = max_attempts
      where key = 'echo:7,13,9'
    `);

    const listed = await listQueuedJobs(database(), {
      task: "echo",
      keyListing: { prefix: "echo:", value: "13" },
    });

    expect(listed.map((job) => job.key).sort()).toEqual([
      "echo:1,13",
      "echo:13",
    ]);
  });

  it("runs waiting jobs in the queue's order: a refresh, a new collection, a new game page, then stale refetches", async () => {
    const order = [
      ["stale", JOB_PRIORITY.staleRefetch],
      ["game page", JOB_PRIORITY.newGamePage],
      ["new collection", JOB_PRIORITY.newCollection],
      ["refresh", JOB_PRIORITY.refresh],
    ] as const;
    for (const [label, priority] of order) {
      await enqueueEcho({ label, priority });
    }
    const ran: string[] = [];

    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(ECHO_JOB, async ({ label }) => {
          ran.push(label);
        }),
      ],
    });

    expect(ran).toEqual(["refresh", "new collection", "game page", "stale"]);
    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([]);
  });

  it("retries a failed job, tells the handler its last attempt, then keeps it out of the queued list", async () => {
    await enqueueEcho({ label: "flaky" });
    const contexts: JobContext[] = [];
    const tasks = [
      defineTask(ECHO_JOB, async ({ label }, context) => {
        contexts.push(context);
        throw new Error(`${label} attempt ${context.attempt} failed`);
      }),
    ];

    await runJobsOnce({ pgPool: database().$client, tasks });
    await database().execute(
      sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), run_at := now())`
    );
    await runJobsOnce({ pgPool: database().$client, tasks });

    expect(contexts).toEqual([
      { attempt: 1, maxAttempts: 2, isLastAttempt: false },
      { attempt: 2, maxAttempts: 2, isLastAttempt: true },
    ]);
    expect(await lastErrors()).toEqual(["flaky attempt 2 failed"]);
    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([]);
  });

  /** Runs every due job with a handler that always fails, until each has used every attempt. */
  async function spendEveryJob() {
    const failing = [
      defineTask(ECHO_JOB, async () => {
        throw new Error("echo failed");
      }),
      defineTask(OTHER_JOB, async () => {
        throw new Error("other failed");
      }),
    ];
    await runJobsOnce({ pgPool: database().$client, tasks: failing });
    await database().execute(
      sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), run_at := now())`
    );
    await runJobsOnce({ pgPool: database().$client, tasks: failing });
  }

  async function jobKeys(): Promise<string[]> {
    const result = await database().execute(
      sql`select key from graphile_worker.jobs order by key`
    );
    return z
      .array(z.object({ key: z.string() }))
      .parse(result.rows)
      .map((row) => row.key);
  }

  it("prunes the spent jobs of the tasks given once old enough, and leaves other tasks' and live ones", async () => {
    await enqueueEcho({ label: "spent" });
    await enqueueJob(database(), {
      job: OTHER_JOB,
      payload: { label: "spent" },
      jobKey: "other:spent",
      priority: 0,
      jobKeyMode: "replace",
    });
    await spendEveryJob();
    await enqueueEcho({ label: "waiting" });

    expect(
      await pruneSpentJobs(database(), {
        tasks: ["echo"],
        olderThanSeconds: 60 * 60,
      })
    ).toBe(0);
    expect(
      await pruneSpentJobs(database(), { tasks: ["echo"], olderThanSeconds: 0 })
    ).toBe(1);
    expect(await jobKeys()).toEqual(["echo:waiting", "other:spent"]);
  });

  /**
   * Runs `work` to its end while another transaction holds an enqueue under `echo:<label>`
   * uncommitted, then commits it. The sweeps skip a row another transaction holds, so one that
   * waited for it instead would never end, and the test would time out.
   */
  async function whileEnqueueHolds<Result>({
    label,
    work,
  }: {
    label: string;
    work: () => Promise<Result>;
  }): Promise<Result> {
    let commitEnqueue: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      commitEnqueue = resolve;
    });
    let enqueueStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      enqueueStarted = resolve;
    });
    const enqueue = database().transaction(async (transaction) => {
      await enqueueJob(transaction, {
        job: ECHO_JOB,
        payload: { label },
        jobKey: `echo:${label}`,
        priority: 0,
        jobKeyMode: "replace",
      });
      enqueueStarted();
      await held;
    });
    await started;

    try {
      return await work();
    } finally {
      commitEnqueue();
      await enqueue;
    }
  }

  it("never prunes the job an enqueue queues under a spent job's key at the same time", async () => {
    await enqueueEcho({ label: "revived" });
    await spendEveryJob();

    await whileEnqueueHolds({
      label: "revived",
      work: () =>
        pruneSpentJobs(database(), { tasks: ["echo"], olderThanSeconds: 0 }),
    });

    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([
      { key: "echo:revived", priority: 0, running: false },
    ]);
  });

  it("never retries a spent job an enqueue supersedes during the sweep", async () => {
    await enqueueEcho({ label: "cover" });
    await spendEveryJob();

    const retried = await whileEnqueueHolds({
      label: "cover",
      work: () => retrySpentJobs(database(), { task: "echo" }),
    });

    expect(retried).toBe(0);
    const rows = await database().execute(
      sql`select key, attempts < max_attempts as runnable from graphile_worker.jobs order by id`
    );
    expect(rows.rows).toEqual([
      { key: null, runnable: false },
      { key: "echo:cover", runnable: true },
    ]);
  });

  it("deletes a spent job a newer enqueue under its key superseded, instead of retrying it", async () => {
    await enqueueEcho({ label: "cover" });
    await spendEveryJob();
    await enqueueEcho({ label: "cover" });

    expect(await retrySpentJobs(database(), { task: "echo" })).toBe(0);
    const rows = await database().execute(
      sql`select key, attempts from graphile_worker.jobs`
    );
    expect(rows.rows).toEqual([{ key: "echo:cover", attempts: 0 }]);
  });

  it("gives each spent job of a task one attempt more, due now, which a failure spends again", async () => {
    await enqueueEcho({ label: "cover" });
    await enqueueJob(database(), {
      job: OTHER_JOB,
      payload: { label: "spent" },
      jobKey: "other:spent",
      priority: 0,
      jobKeyMode: "replace",
    });
    await spendEveryJob();

    expect(await retrySpentJobs(database(), { task: "echo" })).toBe(1);
    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([
      { key: "echo:cover", priority: 0, running: false },
    ]);
    expect(await listQueuedJobs(database(), { task: "other" })).toEqual([]);

    const contexts: JobContext[] = [];
    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(ECHO_JOB, async (_payload, context) => {
          contexts.push(context);
          throw new Error("still failing");
        }),
      ],
    });
    expect(contexts).toEqual([
      { attempt: 3, maxAttempts: 3, isLastAttempt: true },
    ]);
    expect(await listQueuedJobs(database(), { task: "echo" })).toEqual([]);
  });

  it("reports a job's last failure once, and not the attempt a sweep grants it", async () => {
    await enqueueEcho({ label: "cover" });
    const reports: { message: string; error: unknown; fields: unknown }[] = [];
    const failing = [
      defineTask(ECHO_JOB, async ({ label }, context) => {
        throw new Error(`${label} attempt ${context.attempt} failed`);
      }),
    ];
    const runFailing = () =>
      runJobsOnce({
        pgPool: database().$client,
        tasks: failing,
        reportError: (report) => reports.push(report),
      });

    await runFailing();
    expect(reports).toEqual([]);
    await database().execute(
      sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), run_at := now())`
    );
    await runFailing();
    expect(reports).toEqual([
      {
        message: "Job failed on its last attempt",
        error: new Error("cover attempt 2 failed"),
        fields: {
          task: "echo",
          jobId: expect.any(String),
          attempt: 2,
          maxAttempts: 2,
        },
      },
    ]);

    // Two days of the sweep: each attempt runs and fails, and neither is reported again.
    for (const day of [1, 2]) {
      expect(await retrySpentJobs(database(), { task: "echo" })).toBe(1);
      await runFailing();
      expect(await lastErrors()).toEqual([`cover attempt ${2 + day} failed`]);
    }
    expect(reports).toHaveLength(1);
  });

  it("keeps a failed query's bound values out of the job's error", async () => {
    await enqueueEcho({ label: "secret-value" });

    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(ECHO_JOB, async ({ label }) => {
          await database().execute(
            sql`select ${label}::text from a_table_that_does_not_exist`
          );
        }),
      ],
    });

    const [error] = await lastErrors();
    expect(error).toMatch(/^A database query failed: /);
    expect(error).not.toContain("secret-value");
  });

  it("sends an error on one of the pool's connections to the pool's error listeners", async () => {
    const pool = database().$client;
    const seen: Error[] = [];
    const listener = (error: Error) => {
      seen.push(error);
    };
    pool.on("error", listener);
    const client = await pool.connect();
    try {
      client.emit("error", new Error("connection reset"));
    } finally {
      client.release(true);
      pool.off("error", listener);
    }

    expect(seen.map((error) => error.message)).toEqual(["connection reset"]);
  });
});
