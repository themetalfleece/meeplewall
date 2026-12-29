import { blockUsername } from "@meeplewall/db/repositories/blocked-usernames";
import {
  finishCollectionSync,
  getCollectionSync,
  getLatestCollectionSync,
  markCollectionSyncStarted,
  recordFetchedCollection,
} from "@meeplewall/db/repositories/collection-syncs";
import { upsertCollection } from "@meeplewall/db/repositories/collections";
import { recordUnknownUsername } from "@meeplewall/db/repositories/not-found-usernames";
import type { RefreshSource } from "@meeplewall/db/schema/enums";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import {
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
  releaseJobsOfGoneWorkers,
} from "@meeplewall/jobs/queue";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { COLLECTION_JOB, collectionJobKey, THING_JOB } from "../sync/jobs.ts";
import {
  IP_CAP_WINDOW_SECONDS,
  IP_NEW_USERNAME_CAP,
  QUEUE_CAP_RETRY_AFTER_SECONDS,
  SYNC_QUEUE_CAP,
} from "./caps.ts";
import { SYNC_THROTTLE_SECONDS } from "./freshness.ts";
import { hasQueuedWork, requestCollectionSync } from "./request-sync.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("requestCollectionSync", () => {
  const database = useTestDatabase(serverUrl);

  /** Asks for a sync and returns the row, failing the test when nothing was queued. */
  async function requestSync(options: {
    username: string;
    source?: RefreshSource;
    ipHash?: string;
  }) {
    const requested = await request(options);
    if (requested.kind === "unknown" || requested.kind === "busy") {
      throw new Error(`Expected a sync, got ${requested.kind}`);
    }
    return requested;
  }

  function request({
    username,
    source = "user",
    ipHash = "test-ip-hash",
  }: {
    username: string;
    source?: RefreshSource;
    ipHash?: string;
  }) {
    return requestCollectionSync(database(), {
      username,
      source,
      requester: { verified: true, ipHash },
    });
  }

  /** Moves every sync's `queued_at` back by `seconds`, as if they were asked for that long ago. */
  async function ageSyncs(seconds: number) {
    await database().execute(
      sql`update collection_syncs set queued_at = queued_at - make_interval(secs => ${seconds})`
    );
  }

  /** Runs `work` with the app's clock set `seconds` ahead of the database's. */
  async function withAppClockAhead<Result>(
    seconds: number,
    work: () => Promise<Result>
  ): Promise<Result> {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + seconds * 1000);
    try {
      return await work();
    } finally {
      vi.useRealTimers();
    }
  }

  /** Requests a sync and finishes it with success, as the sync worker would. */
  async function requestAndFinish({ username }: { username: string }) {
    const { sync } = await requestSync({ username });
    await finishCollectionSync(database(), {
      syncId: sync.id,
      outcome: { status: "succeeded" },
    });
  }

  function queuedCollectionJobs() {
    return listQueuedJobs(database(), { task: COLLECTION_JOB.name });
  }

  it("creates the sync row and its collection job together, for a user seen for the first time", async () => {
    const started = await requestSync({ username: "Alice" });

    expect(started.kind).toBe("started");
    expect(started.sync).toMatchObject({
      status: "running",
      source: "user",
      startedAt: null,
    });
    expect(
      await getCollectionSync(database(), { syncId: started.sync.id })
    ).toEqual(started.sync);
    expect(await queuedCollectionJobs()).toEqual([
      {
        key: "collection:alice",
        priority: JOB_PRIORITY.refresh,
        running: false,
      },
    ]);
  });

  it("leaves neither the row nor the job when the caller's transaction rolls back", async () => {
    await database()
      .transaction(async (transaction) => {
        await requestCollectionSync(transaction, {
          username: "alice",
          source: "user",
          requester: { verified: true, ipHash: "test-ip-hash" },
        });
        throw new Error("roll back");
      })
      .catch(() => undefined);

    expect(await queuedCollectionJobs()).toEqual([]);
    expect(
      await database().execute(sql`select id from collection_syncs`)
    ).toMatchObject({ rows: [] });
  });

  it("queues the same collection once when it is asked for twice", async () => {
    const first = await requestSync({ username: "alice", source: "api" });

    const second = await requestSync({ username: "ALICE", source: "api" });

    expect(second).toEqual({ kind: "joined", sync: first.sync });
    expect(await queuedCollectionJobs()).toHaveLength(1);
  });

  it("queues a never-synced collection at the new-collection priority", async () => {
    const { sync } = await requestSync({ username: "alice", source: "api" });

    expect(sync.priority).toBe(JOB_PRIORITY.newCollection);
  });

  it("queues a visit-started resync of a stored collection with the stale refetches", async () => {
    await upsertCollection(database(), {
      username: "alice",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [],
    });

    const { sync } = await requestSync({ username: "alice", source: "api" });

    expect(sync.priority).toBe(JOB_PRIORITY.staleRefetch);
    expect(await queuedCollectionJobs()).toEqual([
      {
        key: "collection:alice",
        priority: JOB_PRIORITY.staleRefetch,
        running: false,
      },
    ]);
  });

  it("moves a waiting visit-started sync up to a refresh's priority", async () => {
    await requestSync({ username: "alice", source: "api" });

    const refresh = await requestSync({ username: "alice", source: "user" });

    expect(refresh.kind).toBe("joined");
    expect(refresh.sync.priority).toBe(JOB_PRIORITY.refresh);
    expect(
      (await getCollectionSync(database(), { syncId: refresh.sync.id }))
        ?.priority
    ).toBe(JOB_PRIORITY.refresh);
    expect(await queuedCollectionJobs()).toEqual([
      {
        key: "collection:alice",
        priority: JOB_PRIORITY.refresh,
        running: false,
      },
    ]);
  });

  it("never moves a sync down when a visit joins a refresh", async () => {
    await requestSync({ username: "alice", source: "user" });

    const visit = await requestSync({ username: "alice", source: "api" });

    expect(visit.sync.priority).toBe(JOB_PRIORITY.refresh);
    expect(await queuedCollectionJobs()).toEqual([
      {
        key: "collection:alice",
        priority: JOB_PRIORITY.refresh,
        running: false,
      },
    ]);
  });

  it("fails a running sync whose jobs are gone, and starts a new one", async () => {
    const first = await requestSync({ username: "alice" });
    await database().execute(
      sql`select graphile_worker.complete_jobs(array(select id from graphile_worker.jobs))`
    );

    const second = await requestSync({ username: "alice" });

    expect(second.kind).toBe("started");
    expect(
      await getCollectionSync(database(), { syncId: first.sync.id })
    ).toMatchObject({ status: "failed", failureReason: "fetch_failed" });
  });

  it("replaces a sync whose collection job a gone worker held through its last attempt, once the restarted worker releases it", async () => {
    const first = await requestSync({ username: "alice" });
    // As only the runner can: the vendor skill allows this write to stage a dead worker's lock.
    await database().execute(sql`
      update graphile_worker._private_jobs
      set locked_at = now() - interval '10 minutes', locked_by = 'gone-sync-worker', attempts = max_attempts
      where key = ${collectionJobKey("alice")}
    `);
    expect((await requestSync({ username: "alice" })).kind).toBe("joined");

    await releaseJobsOfGoneWorkers(database(), {
      tasks: [COLLECTION_JOB.name, THING_JOB.name],
      lockedBefore: new Date(Date.now() - 60_000),
    });
    const second = await requestSync({ username: "alice" });

    expect(second.kind).toBe("started");
    expect(
      await getCollectionSync(database(), { syncId: first.sync.id })
    ).toMatchObject({ status: "failed", failureReason: "fetch_failed" });
  });

  it("counts a batch the sync's collection job committed after the caller read the row", async () => {
    const { sync: staleRow } = await requestSync({ username: "alice" });
    await enqueueJob(database(), {
      job: THING_JOB,
      payload: { bggIds: [1] },
      jobKey: "thing:1",
      priority: staleRow.priority,
      jobKeyMode: "replace",
    });
    await recordFetchedCollection(database(), {
      syncId: staleRow.id,
      fetchedItems: [],
      awaitedBatchKeys: ["thing:1"],
      storedCount: 0,
    });
    await database().execute(
      sql`select graphile_worker.complete_jobs(array(select id from graphile_worker.jobs where task_identifier = 'collection'))`
    );

    expect(
      await hasQueuedWork(database(), { sync: staleRow, username: "alice" })
    ).toBe(true);
  });

  it("keeps joining a running sync while a batch it waits on is queued", async () => {
    const first = await requestSync({ username: "alice" });
    await database().execute(
      sql`select graphile_worker.complete_jobs(array(select id from graphile_worker.jobs))`
    );
    await database().execute(
      sql`select graphile_worker.add_job('thing', '{"bggIds":[1]}'::json, job_key => 'thing:1')`
    );
    await recordFetchedCollection(database(), {
      syncId: first.sync.id,
      fetchedItems: [],
      awaitedBatchKeys: ["thing:1"],
      storedCount: 0,
    });

    const second = await requestSync({ username: "alice" });

    expect(second.kind).toBe("joined");
  });

  it("declines a name BGG did not know within the hour, and queues nothing", async () => {
    await recordUnknownUsername(database(), { username: "Ghost" });

    expect(await request({ username: "ghost" })).toEqual({ kind: "unknown" });
    expect(await queuedCollectionJobs()).toEqual([]);
  });

  it("asks BGG again for a name once its not-found mark is over an hour old", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });
    await database().execute(
      sql`update not_found_usernames set recorded_at = now() - interval '61 minutes'`
    );

    expect((await request({ username: "ghost" })).kind).toBe("started");
  });

  it("declines a username removed on request", async () => {
    await blockUsername(database(), { username: "alice" });

    expect(await request({ username: "Alice" })).toEqual({ kind: "unknown" });
    expect(await queuedCollectionJobs()).toEqual([]);
  });

  it("keeps a waiting collection job's first request time when a refresh moves it up", async () => {
    const { sync } = await requestSync({ username: "alice", source: "api" });
    const firstRequestAt = "2026-12-18T10:00:00.000Z";
    await enqueueJob(database(), {
      job: COLLECTION_JOB,
      payload: { username: "alice", syncId: sync.id, firstRequestAt },
      jobKey: collectionJobKey("alice"),
      priority: sync.priority,
      jobKeyMode: "replace",
    });

    await requestSync({ username: "alice", source: "user" });

    const payloads = await database().execute(
      sql`select payload, priority from graphile_worker._private_jobs where key = ${collectionJobKey("alice")}`
    );
    expect(payloads.rows).toEqual([
      {
        payload: { username: "alice", syncId: sync.id, firstRequestAt },
        priority: JOB_PRIORITY.refresh,
      },
    ]);
  });

  it("moves the batches a started sync waits on up when a refresh joins it", async () => {
    const { sync } = await requestSync({ username: "alice", source: "api" });
    await markCollectionSyncStarted(database(), { syncId: sync.id });
    await enqueueJob(database(), {
      job: THING_JOB,
      payload: { bggIds: [1] },
      jobKey: "thing:1",
      priority: sync.priority,
      jobKeyMode: "replace",
    });
    await recordFetchedCollection(database(), {
      syncId: sync.id,
      fetchedItems: [],
      awaitedBatchKeys: ["thing:1"],
      storedCount: 0,
    });

    const joined = await requestSync({ username: "alice", source: "user" });

    expect(joined.sync.priority).toBe(JOB_PRIORITY.refresh);
    expect(await listQueuedJobs(database(), { task: THING_JOB.name })).toEqual([
      { key: "thing:1", priority: JOB_PRIORITY.refresh, running: false },
    ]);
  });

  it("declines a new sync within the throttle window after the last one finished", async () => {
    await requestAndFinish({ username: "alice" });

    const throttled = await requestSync({ username: "alice" });

    expect(throttled.kind).toBe("throttled");
    expect(
      throttled.kind === "throttled" && throttled.retryAfterSeconds
    ).toBeGreaterThan(0);
  });

  it("starts again once the throttle window has passed", async () => {
    await requestAndFinish({ username: "alice" });
    await ageSyncs(SYNC_THROTTLE_SECONDS + 1);

    expect((await requestSync({ username: "alice" })).kind).toBe("started");
  });

  it("counts the throttle on the database clock, whatever the app's clock says", async () => {
    await requestAndFinish({ username: "alice" });

    const throttled = await withAppClockAhead(2 * SYNC_THROTTLE_SECONDS, () =>
      request({ username: "alice" })
    );

    expect(throttled.kind).toBe("throttled");
  });

  describe("the caps on never-synced usernames", () => {
    /** Fills the queue with `count` waiting collection jobs of other users. */
    async function fillQueue(count: number) {
      for (let index = 0; index < count; index += 1) {
        await enqueueJob(database(), {
          job: COLLECTION_JOB,
          payload: {
            username: `waiting${index}`,
            syncId: "00000000-0000-4000-8000-000000000000",
          },
          jobKey: collectionJobKey(`waiting${index}`),
          priority: JOB_PRIORITY.newCollection,
          jobKeyMode: "replace",
        });
      }
    }

    function storedCollection(username: string) {
      return upsertCollection(database(), {
        username,
        source: "xmlapi2",
        fetchedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        items: [],
      });
    }

    async function countedNames(ipHash: string) {
      const result = await database().execute(
        sql`select username from ip_sync_requests where ip_hash = ${ipHash} order by username`
      );
      return result.rows.map((row) => row.username);
    }

    it("refuses a never-synced name once 50 collection jobs wait or run, queuing nothing", async () => {
      await fillQueue(SYNC_QUEUE_CAP);

      expect(await request({ username: "alice", source: "api" })).toEqual({
        kind: "busy",
        cap: "queue",
        retryAfterSeconds: QUEUE_CAP_RETRY_AFTER_SECONDS,
      });
      expect(await queuedCollectionJobs()).toHaveLength(SYNC_QUEUE_CAP);
      expect(
        await getLatestCollectionSync(database(), { username: "alice" })
      ).toBeUndefined();
      expect(await countedNames("test-ip-hash")).toEqual([]);
    });

    it("queues a never-synced name while one place is left", async () => {
      await fillQueue(SYNC_QUEUE_CAP - 1);

      expect((await request({ username: "alice", source: "api" })).kind).toBe(
        "started"
      );
    });

    it("counts the per-IP wait on the database clock, whatever the app's clock says", async () => {
      for (let index = 0; index < IP_NEW_USERNAME_CAP; index += 1) {
        await requestSync({ username: `name${index}`, ipHash: "drift-ip" });
      }

      const refused = await withAppClockAhead(2 * IP_CAP_WINDOW_SECONDS, () =>
        request({ username: "one-more", ipHash: "drift-ip" })
      );

      if (refused.kind !== "busy") {
        throw new Error("Expected a refusal");
      }
      expect(refused.retryAfterSeconds).toBeGreaterThan(
        IP_CAP_WINDOW_SECONDS - 60
      );
    });

    it("lets a stored collection resync and a refresh through at the queue cap", async () => {
      await fillQueue(SYNC_QUEUE_CAP);
      await storedCollection("alice");
      await storedCollection("bob");

      expect((await request({ username: "alice", source: "api" })).kind).toBe(
        "started"
      );
      expect((await request({ username: "bob", source: "user" })).kind).toBe(
        "started"
      );
    });

    it("refuses the 11th never-synced name from one IP within the hour, until the oldest leaves the window", async () => {
      for (let index = 0; index < IP_NEW_USERNAME_CAP; index += 1) {
        expect(
          (await request({ username: `name${index}`, ipHash: "busy-ip" })).kind
        ).toBe("started");
      }

      const refused = await request({
        username: "one-more",
        ipHash: "busy-ip",
      });

      expect(refused).toMatchObject({ kind: "busy", cap: "ip" });
      if (refused.kind !== "busy") {
        throw new Error("Expected a refusal");
      }
      expect(refused.retryAfterSeconds).toBeGreaterThan(
        IP_CAP_WINDOW_SECONDS - 60
      );
      expect(refused.retryAfterSeconds).toBeLessThanOrEqual(
        IP_CAP_WINDOW_SECONDS
      );
      expect(
        (await request({ username: "one-more", ipHash: "other-ip" })).kind
      ).toBe("started");
    });

    it("counts only the new syncs an IP started: neither a merged nor a refused request counts", async () => {
      await requestSync({ username: "alice", ipHash: "first-ip" });
      await requestSync({ username: "alice", ipHash: "second-ip" });
      await fillQueue(SYNC_QUEUE_CAP);
      await request({ username: "bob", ipHash: "second-ip", source: "api" });

      expect(await countedNames("first-ip")).toEqual(["alice"]);
      expect(await countedNames("second-ip")).toEqual([]);
    });

    it("leaves a name the IP already queued out of its count, so asking again is never refused", async () => {
      for (let index = 0; index < IP_NEW_USERNAME_CAP; index += 1) {
        await requestAndFinish({ username: `name${index}` });
      }
      await ageSyncs(SYNC_THROTTLE_SECONDS + 1);

      expect((await request({ username: "name0" })).kind).toBe("started");
    });

    it("lets only one of several concurrent never-synced requests take an IP's last place", async () => {
      for (let index = 0; index < IP_NEW_USERNAME_CAP - 1; index += 1) {
        await requestSync({ username: `name${index}`, ipHash: "racing-ip" });
      }

      const results = await Promise.all(
        ["x", "y", "z", "w"].map((username) =>
          request({ username, ipHash: "racing-ip" })
        )
      );

      expect(
        results.filter((result) => result.kind === "started")
      ).toHaveLength(1);
      expect(results.filter((result) => result.kind === "busy")).toHaveLength(
        3
      );
      expect(await countedNames("racing-ip")).toHaveLength(IP_NEW_USERNAME_CAP);
    });

    it("lets only one of several concurrent never-synced requests take the queue's last place", async () => {
      await fillQueue(SYNC_QUEUE_CAP - 1);

      const results = await Promise.all(
        ["x", "y", "z", "w"].map((username, index) =>
          request({ username, ipHash: `ip${index}`, source: "api" })
        )
      );

      expect(
        results.filter((result) => result.kind === "started")
      ).toHaveLength(1);
      expect(await queuedCollectionJobs()).toHaveLength(SYNC_QUEUE_CAP);
    });
  });
});
