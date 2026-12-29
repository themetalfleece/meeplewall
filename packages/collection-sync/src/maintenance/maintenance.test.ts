import {
  finishCollectionSync,
  startCollectionSync,
} from "@meeplewall/db/repositories/collection-syncs";
import { recordIpSyncRequest } from "@meeplewall/db/repositories/ip-sync-requests";
import { recordGameMarks } from "@meeplewall/db/repositories/not-found-games";
import {
  isUsernameUnknown,
  recordUnknownUsername,
} from "@meeplewall/db/repositories/not-found-usernames";
import { findUser } from "@meeplewall/db/repositories/users";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { enqueueImageJob } from "@meeplewall/jobs/image-job";
import {
  enqueueJob,
  JOB_PRIORITY,
  SPENT_JOB_RETENTION_SECONDS,
} from "@meeplewall/jobs/queue";
import { defineTask, runJobsOnce } from "@meeplewall/jobs/runner";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GAME_MARK_MAX_AGE_SECONDS } from "../requests/freshness.ts";
import { requestCollectionSync } from "../requests/request-sync.ts";
import { COLLECTION_JOB } from "../sync/jobs.ts";
import {
  CLEANUP_JOB,
  pruneSpentSyncJobs,
  runCleanup,
  runRetention,
} from "./maintenance.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("maintenance", () => {
  const database = useTestDatabase(serverUrl);

  async function finishedSync(username: string) {
    const { sync } = await startCollectionSync(database(), {
      username,
      source: "api",
      priority: 0,
    });
    await finishCollectionSync(database(), {
      syncId: sync.id,
      outcome: { status: "succeeded" },
    });
    return sync;
  }

  async function syncLogCount(): Promise<number> {
    const result = await database().execute(
      sql`select count(*)::int as total from collection_syncs`
    );
    return (
      z.array(z.object({ total: z.number() })).parse(result.rows)[0]?.total ?? 0
    );
  }

  describe("runRetention", () => {
    it("deletes a user unviewed for 180 days and sync log rows over 30 days old, and keeps the rest", async () => {
      await finishedSync("gone");
      await finishedSync("kept");
      await database().execute(sql`
        update bgg_users set last_viewed_at = now() - interval '181 days'
        where bgg_username = 'gone'
      `);
      await database().execute(sql`
        update bgg_users set last_viewed_at = now() - interval '1 day'
        where bgg_username = 'kept'
      `);
      await finishedSync("kept-old-log");
      await database().execute(sql`
        update collection_syncs set queued_at = now() - interval '31 days'
        where user_id = (select id from bgg_users where bgg_username = 'kept-old-log')
      `);

      expect(await runRetention(database())).toEqual({
        stuckSyncs: 0,
        users: 1,
        syncLogRows: 1,
      });
      expect(await findUser(database(), { username: "gone" })).toBeUndefined();
      expect(await findUser(database(), { username: "kept" })).toBeDefined();
      expect(await syncLogCount()).toBe(1);
    });
  });

  it("deletes in batches until none is left", async () => {
    for (const username of ["gone-1", "gone-2", "kept-1", "kept-2", "kept-3"]) {
      await finishedSync(username);
    }
    await database().execute(sql`
      update bgg_users set last_viewed_at = now() - interval '181 days'
      where bgg_username like 'gone-%'
    `);
    await database().execute(sql`
      update bgg_users set last_viewed_at = now() where bgg_username like 'kept-%'
    `);
    await database().execute(sql`
      update collection_syncs set queued_at = now() - interval '31 days'
    `);

    expect(await runRetention(database(), { batchSize: 1 })).toEqual({
      stuckSyncs: 0,
      users: 2,
      syncLogRows: 3,
    });
  });

  describe("runRetention with running syncs", () => {
    /** Queues a sync for `username` as a visitor would, leaving it running with its job. */
    async function runningSync(username: string) {
      const requested = await requestCollectionSync(database(), {
        username,
        source: "api",
        requester: { verified: true, ipHash: `ip-of-${username}` },
      });
      if (requested.kind !== "started") {
        throw new Error(`Expected a started sync, got ${requested.kind}`);
      }
    }

    async function unviewedFor200Days() {
      await database().execute(sql`
        update bgg_users set first_seen_at = now() - interval '200 days',
          last_viewed_at = now() - interval '200 days'
      `);
    }

    it("fails a running sync whose job is spent or gone, then deletes its unviewed user", async () => {
      await runningSync("spent");
      await runningSync("gone");
      await database().execute(sql`
        select graphile_worker.reschedule_jobs(
          array(select id from graphile_worker.jobs where key = 'collection:spent'),
          attempts := 3, max_attempts := 3
        )
      `);
      await database().execute(
        sql`select graphile_worker.remove_job('collection:gone')`
      );
      await unviewedFor200Days();

      expect(await runRetention(database())).toEqual({
        stuckSyncs: 2,
        users: 2,
        syncLogRows: 0,
      });
      expect(await findUser(database(), { username: "spent" })).toBeUndefined();
      expect(await findUser(database(), { username: "gone" })).toBeUndefined();
    });

    it("keeps an unviewed user whose running sync still has a live job", async () => {
      await runningSync("live");
      await unviewedFor200Days();

      expect(await runRetention(database())).toEqual({
        stuckSyncs: 0,
        users: 0,
        syncLogRows: 0,
      });
      expect(await findUser(database(), { username: "live" })).toBeDefined();
    });
  });

  describe("runCleanup", () => {
    it("deletes the username marks and the syncs' per-IP rows over an hour old, and keeps newer ones", async () => {
      await recordUnknownUsername(database(), { username: "old-ghost" });
      await recordUnknownUsername(database(), { username: "new-ghost" });
      await recordIpSyncRequest(database(), { ipHash: "a", username: "old" });
      await recordIpSyncRequest(database(), { ipHash: "a", username: "new" });
      await database().execute(sql`
        update not_found_usernames set recorded_at = now() - interval '61 minutes'
        where username = 'old-ghost'
      `);
      await database().execute(sql`
        update ip_sync_requests set requested_at = now() - interval '61 minutes'
        where username = 'old'
      `);

      expect(await runCleanup(database())).toEqual({
        unknownUsernames: 1,
        gameMarks: 0,
        ipSyncRequests: 1,
        ipGameRequests: 0,
      });
      expect(
        await isUsernameUnknown(database(), {
          username: "new-ghost",
          maxAgeSeconds: 60 * 60,
        })
      ).toBe(true);
      const remaining = await database().execute(
        sql`select username from ip_sync_requests`
      );
      expect(remaining.rows).toEqual([{ username: "new" }]);
    });
  });

  describe("runCleanup of games", () => {
    it("deletes each kind of game mark once its own lifetime ends, and keeps the newer ones", async () => {
      await recordGameMarks(database(), {
        lifetimes: GAME_MARK_MAX_AGE_SECONDS,
        marks: [
          { bggId: 11, kind: "unknown" },
          { bggId: 12, kind: "unknown" },
          { bggId: 21, kind: "not_board_game" },
          { bggId: 22, kind: "not_board_game" },
          { bggId: 31, kind: "unavailable" },
          { bggId: 32, kind: "unavailable" },
        ],
      });
      // Each x1 a minute past its kind's lifetime, each x2 a minute within it.
      await database().execute(sql`
        update not_found_games set recorded_at = now() - case bgg_id
          when 11 then interval '24 hours 1 minute'
          when 12 then interval '23 hours 59 minutes'
          when 21 then interval '30 days 1 minute'
          when 22 then interval '29 days 23 hours 59 minutes'
          when 31 then interval '61 minutes'
          else interval '59 minutes'
        end
      `);

      expect(await runCleanup(database())).toMatchObject({ gameMarks: 3 });
      const remaining = await database().execute(
        sql`select bgg_id, kind from not_found_games order by bgg_id`
      );
      expect(remaining.rows).toEqual([
        { bgg_id: 12, kind: "unknown" },
        { bgg_id: 22, kind: "not_board_game" },
        { bgg_id: 32, kind: "unavailable" },
      ]);
    });

    it("deletes the game fetches' per-IP rows over an hour old, and keeps newer ones", async () => {
      await database().execute(sql`
        insert into ip_game_requests (ip_hash, bgg_id, requested_at) values
          ('a', 1, now() - interval '61 minutes'),
          ('a', 1, now() - interval '59 minutes'),
          ('b', 2, now())
      `);

      expect(await runCleanup(database())).toMatchObject({
        ipGameRequests: 1,
      });
      const remaining = await database().execute(
        sql`select ip_hash, bgg_id from ip_game_requests order by ip_hash`
      );
      expect(remaining.rows).toEqual([
        { ip_hash: "a", bgg_id: 1 },
        { ip_hash: "b", bgg_id: 2 },
      ]);
    });
  });

  describe("pruneSpentSyncJobs", () => {
    it("prunes the sync worker's spent jobs after a week, and leaves the image processor's for its sweep", async () => {
      await enqueueJob(database(), {
        job: COLLECTION_JOB,
        payload: {
          username: "alice",
          syncId: "00000000-0000-4000-8000-000000000000",
        },
        jobKey: "collection:alice",
        priority: JOB_PRIORITY.newCollection,
        jobKeyMode: "replace",
      });
      await enqueueImageJob(database(), { bggGameId: 1 });
      // Spend every attempt of both, as their workers would after each failure.
      await database().execute(
        sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), attempts := 4, max_attempts := 4)`
      );

      expect(await pruneSpentSyncJobs(database())).toBe(0);
      // A week on: the prune counts from each job's last update.
      await database().execute(sql`
        update graphile_worker._private_jobs
        set updated_at = now() - make_interval(secs => ${SPENT_JOB_RETENTION_SECONDS + 60})
      `);

      expect(await pruneSpentSyncJobs(database())).toBe(1);
      const left = await database().execute(
        sql`select key from graphile_worker.jobs`
      );
      expect(left.rows).toEqual([{ key: "image:1" }]);
    });
  });

  it("runs as queued jobs with the payload a schedule gives them", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });
    await database().execute(sql`
      update not_found_usernames set recorded_at = now() - interval '2 hours'
    `);
    await enqueueJob(database(), {
      job: CLEANUP_JOB,
      payload: {},
      jobKey: CLEANUP_JOB.name,
      priority: 0,
      jobKeyMode: "replace",
    });
    // graphile-worker merges `_cron` into a scheduled job's payload; the schema must take it.
    await database().execute(sql`
      update graphile_worker._private_jobs
      set payload = '{"_cron":{"ts":"2026-12-18T00:07:00Z","backfilled":false}}'
    `);

    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(CLEANUP_JOB, async () => {
          await runCleanup(database());
        }),
      ],
    });

    const marks = await database().execute(
      sql`select username from not_found_usernames`
    );
    expect(marks.rows).toEqual([]);
    const jobs = await database().execute(
      sql`select last_error from graphile_worker.jobs`
    );
    expect(jobs.rows).toEqual([]);
  });
});
