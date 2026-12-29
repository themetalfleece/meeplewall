import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { DatabaseExecutor } from "../database.ts";
import {
  collectionSyncs,
  type FetchedItem,
} from "../schema/collection-syncs.ts";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "../testing/vitest.ts";
import {
  type CollectionSyncOutcome,
  deleteOldCollectionSyncs,
  finishCollectionSync,
  getCollectionSync,
  getLatestCollectionSync,
  listRunningCollectionSyncs,
  listSyncsAwaitingBatch,
  lockCollectionSync,
  markCollectionSyncBuilding,
  markCollectionSyncStarted,
  recordCollectionSyncProgress,
  recordFetchedCollection,
  removeAwaitedBatch,
  setCollectionSyncPriority,
  startCollectionSync,
} from "./collection-syncs.ts";
import { recordUnknownUsername } from "./not-found-usernames.ts";
import { findUser } from "./users.ts";

const serverUrl = await resolveTestServerUrl();

/** The advisory lock a test holds to stop another transaction right after its insert. */
const AFTER_INSERT_LOCK_KEY = 4_071;

function fetched(bggGameId: number): FetchedItem {
  return {
    bggGameId,
    owned: true,
    previouslyOwned: false,
    forTrade: false,
    wantInTrade: false,
    wantToPlay: false,
    wantToBuy: false,
    wishlist: false,
    wishlistPriority: null,
    preordered: false,
    userRating: null,
  };
}

describe.skipIf(serverUrl === undefined)("collection syncs", () => {
  const database = useTestDatabase(serverUrl);

  function start(username: string, priority = 0) {
    return startCollectionSync(database(), {
      username,
      source: "api",
      priority,
    });
  }

  describe("lockCollectionSync", () => {
    it("makes a priority change wait until the locking transaction ends", async () => {
      const { sync } = await start("alice", 10);
      const order: string[] = [];
      let raising: Promise<void> | undefined;

      await database().transaction(async (transaction) => {
        const locked = await lockCollectionSync(transaction, {
          syncId: sync.id,
        });
        expect(locked?.priority).toBe(10);
        raising = setCollectionSyncPriority(database(), {
          syncId: sync.id,
          priority: -10,
        }).then(() => {
          order.push("raised");
        });
        await waitForBlockedQueries({ database: database(), count: 1 });
        order.push("committing");
      });
      await raising;

      expect(order).toEqual(["committing", "raised"]);
      expect(
        (await getCollectionSync(database(), { syncId: sync.id }))?.priority
      ).toBe(-10);
    });
  });

  describe("startCollectionSync", () => {
    it("creates the user and a queued running sync at its priority", async () => {
      const { sync, started } = await start("alice", -10);

      expect(started).toBe(true);
      expect(sync).toMatchObject({
        status: "running",
        source: "api",
        priority: -10,
        failureReason: null,
        error: null,
        startedAt: null,
        finishedAt: null,
        fetchedItems: null,
        awaitedBatchKeys: [],
        expectedCount: null,
        storedCount: 0,
      });
      expect(sync.queuedAt).toBeInstanceOf(Date);
      expect((await findUser(database(), { username: "alice" }))?.id).toBe(
        sync.userId
      );
    });

    it("joins the running sync instead of starting a second one", async () => {
      const first = await start("alice");

      const second = await start("ALICE", -10);

      expect(second).toEqual({ sync: first.sync, started: false });
    });

    it("starts exactly one sync for concurrent requests", async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () => start("racer"))
      );

      expect(results.filter(({ started }) => started)).toHaveLength(1);
      expect(new Set(results.map(({ sync }) => sync.id)).size).toBe(1);
    });

    it("starts a new sync once the previous one finished", async () => {
      const first = await start("alice");
      await finishCollectionSync(database(), {
        syncId: first.sync.id,
        outcome: { status: "succeeded" },
      });

      const second = await start("alice");

      expect(second.started).toBe(true);
      expect(second.sync.id).not.toBe(first.sync.id);
      expect(
        (await getLatestCollectionSync(database(), { username: "alice" }))?.id
      ).toBe(second.sync.id);
    });

    it.each([
      {
        ending: "finishes",
        end: async (executor: DatabaseExecutor, syncId: string) => {
          await finishCollectionSync(executor, {
            syncId,
            outcome: { status: "succeeded" },
          });
        },
      },
      {
        ending: "is deleted with its unknown user",
        end: (executor: DatabaseExecutor) =>
          recordUnknownUsername(executor, { username: "alice" }),
      },
    ])(
      "starts a new sync when the running one $ending between the insert and the read",
      async ({ end }) => {
        const first = await start("alice");
        // A statement trigger fires even when ON CONFLICT inserts no row.
        await database().execute(sql`
        create function wait_after_insert() returns trigger language plpgsql as $$
        begin
          perform pg_advisory_xact_lock(${sql.raw(String(AFTER_INSERT_LOCK_KEY))});
          return null;
        end $$
      `);
        await database().execute(sql`
        create trigger wait_after_insert after insert on collection_syncs
        for each statement execute function wait_after_insert()
      `);

        try {
          let starting: ReturnType<typeof start> | undefined;
          await database().transaction(async (transaction) => {
            await transaction.execute(
              sql`select pg_advisory_xact_lock(${AFTER_INSERT_LOCK_KEY})`
            );
            starting = start("alice", -10);
            await waitForBlockedQueries({ database: database(), count: 1 });
            await end(transaction, first.sync.id);
          });
          const second = await starting;

          expect(second).toMatchObject({
            started: true,
            sync: { status: "running", priority: -10 },
          });
          expect(second?.sync.id).not.toBe(first.sync.id);
        } finally {
          await database().execute(
            sql`drop function wait_after_insert() cascade`
          );
        }
      }
    );
  });

  describe("getLatestCollectionSync", () => {
    it("returns undefined for a user never seen or never synced", async () => {
      expect(
        await getLatestCollectionSync(database(), { username: "nobody" })
      ).toBeUndefined();
    });

    it("reads the whole sync but the collection it fetched", async () => {
      const { sync } = await start("alice");
      await recordFetchedCollection(database(), {
        syncId: sync.id,
        fetchedItems: [fetched(1)],
        awaitedBatchKeys: ["thing:1"],
        storedCount: 0,
      });

      const stored = await getCollectionSync(database(), { syncId: sync.id });
      const latest = await getLatestCollectionSync(database(), {
        username: "alice",
      });

      expect(stored?.fetchedItems).toEqual([fetched(1)]);
      expect({ ...latest, fetchedItems: stored?.fetchedItems }).toEqual(stored);
      expect(latest).not.toHaveProperty("fetchedItems");
    });
  });

  describe("markCollectionSyncStarted", () => {
    it("sets the start once and keeps the first time", async () => {
      const { sync } = await start("alice");

      await markCollectionSyncStarted(database(), { syncId: sync.id });
      const first = await getCollectionSync(database(), { syncId: sync.id });
      await markCollectionSyncStarted(database(), { syncId: sync.id });
      const second = await getCollectionSync(database(), { syncId: sync.id });

      expect(first?.startedAt).toBeInstanceOf(Date);
      expect(second?.startedAt).toEqual(first?.startedAt);
    });
  });

  describe("markCollectionSyncBuilding", () => {
    it("keeps the first time, and leaves a finished sync alone", async () => {
      const { sync } = await start("alice");
      const since = new Date("2026-10-18T10:00:00.000Z");

      await markCollectionSyncBuilding(database(), { syncId: sync.id, since });
      await markCollectionSyncBuilding(database(), {
        syncId: sync.id,
        since: new Date("2026-10-18T10:01:00.000Z"),
      });
      expect(
        (await getCollectionSync(database(), { syncId: sync.id }))
          ?.bggBuildingSince
      ).toEqual(since);

      const { sync: finished } = await start("bob");
      await finishCollectionSync(database(), {
        syncId: finished.id,
        outcome: { status: "succeeded" },
      });
      await markCollectionSyncBuilding(database(), {
        syncId: finished.id,
        since,
      });
      expect(
        (await getCollectionSync(database(), { syncId: finished.id }))
          ?.bggBuildingSince
      ).toBeNull();
    });
  });

  describe("setCollectionSyncPriority", () => {
    it("changes a running sync and leaves a finished one alone", async () => {
      const { sync } = await start("alice", 10);
      await setCollectionSyncPriority(database(), {
        syncId: sync.id,
        priority: -10,
      });
      expect(
        (await getCollectionSync(database(), { syncId: sync.id }))?.priority
      ).toBe(-10);

      await finishCollectionSync(database(), {
        syncId: sync.id,
        outcome: { status: "succeeded" },
      });
      await setCollectionSyncPriority(database(), {
        syncId: sync.id,
        priority: 0,
      });

      expect(
        (await getCollectionSync(database(), { syncId: sync.id }))?.priority
      ).toBe(-10);
    });
  });

  describe("recordFetchedCollection and progress", () => {
    it("stores the fetched list, counting each game once, and the batches it waits on", async () => {
      const { sync } = await start("alice");

      await recordFetchedCollection(database(), {
        syncId: sync.id,
        fetchedItems: [fetched(1), fetched(2), fetched(2)],
        awaitedBatchKeys: ["thing:2"],
        storedCount: 1,
      });

      expect(
        await getCollectionSync(database(), { syncId: sync.id })
      ).toMatchObject({
        fetchedItems: [fetched(1), fetched(2), fetched(2)],
        expectedCount: 2,
        awaitedBatchKeys: ["thing:2"],
        storedCount: 1,
      });

      await recordCollectionSyncProgress(database(), {
        syncId: sync.id,
        storedCount: 2,
      });

      expect(
        await getCollectionSync(database(), { syncId: sync.id })
      ).toMatchObject({ awaitedBatchKeys: ["thing:2"], storedCount: 2 });
    });

    it("takes one batch off the awaited list in the database, and only from a sync waiting on it", async () => {
      const { sync } = await start("alice");
      await recordFetchedCollection(database(), {
        syncId: sync.id,
        fetchedItems: [fetched(1), fetched(2)],
        awaitedBatchKeys: ["thing:1", "thing:2"],
        storedCount: 0,
      });

      expect(
        await removeAwaitedBatch(database(), {
          syncId: sync.id,
          batchKey: "thing:1",
        })
      ).toMatchObject({ awaitedBatchKeys: ["thing:2"] });
      expect(
        await removeAwaitedBatch(database(), {
          syncId: sync.id,
          batchKey: "thing:1",
        })
      ).toBeUndefined();
    });
  });

  describe("listSyncsAwaitingBatch", () => {
    it("lists the running syncs that wait on a batch, with their usernames", async () => {
      const alice = await start("Alice");
      const bob = await start("bob");
      const carol = await start("carol");
      for (const [syncId, keys] of [
        [alice.sync.id, ["thing:1,2", "thing:3"]],
        [bob.sync.id, ["thing:3"]],
        [carol.sync.id, ["thing:1,2"]],
      ] as const) {
        await recordFetchedCollection(database(), {
          syncId,
          fetchedItems: [],
          awaitedBatchKeys: [...keys],
          storedCount: 0,
        });
      }
      await finishCollectionSync(database(), {
        syncId: carol.sync.id,
        outcome: { status: "succeeded" },
      });

      const awaiting = await listSyncsAwaitingBatch(database(), {
        batchKey: "thing:1,2",
      });

      expect(awaiting.map(({ sync, username }) => [sync.id, username])).toEqual(
        [[alice.sync.id, "Alice"]]
      );
    });
  });

  describe("finishCollectionSync", () => {
    it("records a failure with its reason and stops waiting on batches", async () => {
      const { sync } = await start("alice");
      await recordFetchedCollection(database(), {
        syncId: sync.id,
        fetchedItems: [],
        awaitedBatchKeys: ["thing:1"],
        storedCount: 0,
      });

      const finished = await finishCollectionSync(database(), {
        syncId: sync.id,
        outcome: {
          status: "failed",
          reason: "bgg_unavailable",
          error: "BGG answered 500",
        },
      });

      expect(finished).toMatchObject({
        status: "failed",
        failureReason: "bgg_unavailable",
        error: "BGG answered 500",
        awaitedBatchKeys: [],
      });
      expect(finished?.finishedAt).toBeInstanceOf(Date);
    });

    it("keeps no copy of the collection in the log once a sync ends, however it ends", async () => {
      const outcomes: CollectionSyncOutcome[] = [
        { status: "succeeded" },
        { status: "failed", reason: "fetch_failed", error: "refused" },
      ];
      for (const outcome of outcomes) {
        const { sync } = await start("alice");
        await recordFetchedCollection(database(), {
          syncId: sync.id,
          fetchedItems: [fetched(1)],
          awaitedBatchKeys: [],
          storedCount: 1,
        });
        const running = await getCollectionSync(database(), {
          syncId: sync.id,
        });
        expect(running?.fetchedItems).toHaveLength(1);

        const finished = await finishCollectionSync(database(), {
          syncId: sync.id,
          outcome,
        });

        expect(finished).toMatchObject({
          status: outcome.status,
          fetchedItems: null,
          expectedCount: 1,
        });
      }
    });

    it("leaves a finished sync as it was and returns undefined", async () => {
      const { sync } = await start("alice");
      await finishCollectionSync(database(), {
        syncId: sync.id,
        outcome: { status: "succeeded" },
      });

      const again = await finishCollectionSync(database(), {
        syncId: sync.id,
        outcome: {
          status: "failed",
          reason: "fetch_failed",
          error: "late",
        },
      });

      expect(again).toBeUndefined();
      expect(
        await getCollectionSync(database(), { syncId: sync.id })
      ).toMatchObject({ status: "succeeded", error: null });
    });
  });

  describe("deleteOldCollectionSyncs", () => {
    const THIRTY_DAYS = 30 * 24 * 60 * 60;

    async function queuedDaysAgo({
      syncId,
      days,
    }: {
      syncId: string;
      days: number;
    }) {
      await database()
        .update(collectionSyncs)
        .set({ queuedAt: sql`now() - make_interval(days => ${days})` })
        .where(eq(collectionSyncs.id, syncId));
    }

    async function finished(username: string) {
      const { sync } = await start(username);
      await finishCollectionSync(database(), {
        syncId: sync.id,
        outcome: { status: "succeeded" },
      });
      return sync.id;
    }

    it("deletes finished rows queued over 30 days ago, and keeps newer ones and a running one", async () => {
      const old = await finished("old");
      const recent = await finished("recent");
      const { sync: running } = await start("running");
      await queuedDaysAgo({ syncId: old, days: 31 });
      await queuedDaysAgo({ syncId: recent, days: 29 });
      await queuedDaysAgo({ syncId: running.id, days: 31 });

      expect(
        await deleteOldCollectionSyncs(database(), {
          maxAgeSeconds: THIRTY_DAYS,
          limit: 100,
        })
      ).toBe(1);
      expect(
        await getCollectionSync(database(), { syncId: old })
      ).toBeUndefined();
      expect(
        await getCollectionSync(database(), { syncId: recent })
      ).toBeDefined();
      expect(
        await getCollectionSync(database(), { syncId: running.id })
      ).toMatchObject({ status: "running" });
    });

    it("deletes at most the limit at a time", async () => {
      for (const username of ["first", "second", "third"]) {
        await queuedDaysAgo({ syncId: await finished(username), days: 31 });
      }

      expect(
        await deleteOldCollectionSyncs(database(), {
          maxAgeSeconds: THIRTY_DAYS,
          limit: 2,
        })
      ).toBe(2);
    });
  });

  describe("listRunningCollectionSyncs", () => {
    it("lists each running sync with its username, and no finished one", async () => {
      const { sync: done } = await start("done");
      await finishCollectionSync(database(), {
        syncId: done.id,
        outcome: { status: "succeeded" },
      });
      const { sync } = await start("Alice");

      expect(await listRunningCollectionSyncs(database())).toEqual([
        { sync, username: "Alice" },
      ]);
    });
  });
});
