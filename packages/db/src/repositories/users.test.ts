import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  SEED_COLLECTION,
  SEED_GAMES,
  SEED_USERNAME,
} from "../dev/seed-data.ts";
import { bggGames } from "../schema/bgg-games.ts";
import { bggUsers } from "../schema/bgg-users.ts";
import { collectionSyncs } from "../schema/collection-syncs.ts";
import { userCollections } from "../schema/user-collections.ts";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "../testing/vitest.ts";
import {
  finishCollectionSync,
  startCollectionSync,
} from "./collection-syncs.ts";
import { upsertCollection } from "./collections.ts";
import { upsertGame } from "./games.ts";
import {
  confirmUsername,
  deleteUnviewedUsers,
  ensureUser,
  findUser,
  recordCollectionView,
} from "./users.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("users", () => {
  const database = useTestDatabase(serverUrl);

  describe("findUser", () => {
    it("returns undefined for an unknown username", async () => {
      expect(
        await findUser(database(), { username: "nobody" })
      ).toBeUndefined();
    });

    it("matches regardless of case", async () => {
      const created = await ensureUser(database(), { username: "Alice" });

      expect(await findUser(database(), { username: "aLiCe" })).toEqual(
        created
      );
    });
  });

  describe("recordCollectionView", () => {
    const DAY = 24 * 60 * 60;

    it("stamps a user's first view, matching any case", async () => {
      await ensureUser(database(), { username: "Alice" });

      expect(
        await recordCollectionView(database(), {
          username: "alice",
          minIntervalSeconds: DAY,
        })
      ).toBe(true);
      expect(
        (await findUser(database(), { username: "Alice" }))?.lastViewedAt
      ).toBeInstanceOf(Date);
    });

    it("writes at most once within the interval, then again after it", async () => {
      await ensureUser(database(), { username: "Alice" });
      await recordCollectionView(database(), {
        username: "Alice",
        minIntervalSeconds: DAY,
      });

      expect(
        await recordCollectionView(database(), {
          username: "Alice",
          minIntervalSeconds: DAY,
        })
      ).toBe(false);

      await database()
        .update(bggUsers)
        .set({ lastViewedAt: sql`now() - interval '25 hours'` });
      expect(
        await recordCollectionView(database(), {
          username: "Alice",
          minIntervalSeconds: DAY,
        })
      ).toBe(true);
    });

    it("never creates a user", async () => {
      expect(
        await recordCollectionView(database(), {
          username: "nobody",
          minIntervalSeconds: DAY,
        })
      ).toBe(false);
      expect(
        await findUser(database(), { username: "nobody" })
      ).toBeUndefined();
    });
  });

  describe("confirmUsername", () => {
    it("stores BGG's spelling once confirmed, and later sync requests keep it", async () => {
      const user = await ensureUser(database(), { username: "ALICE" });
      expect(user.usernameConfirmed).toBe(false);

      await confirmUsername(database(), { userId: user.id, username: "Alice" });

      expect(await ensureUser(database(), { username: "alice" })).toMatchObject(
        {
          id: user.id,
          bggUsername: "Alice",
          usernameConfirmed: true,
        }
      );
    });

    it("never renames a user to another name", async () => {
      const user = await ensureUser(database(), { username: "alice" });

      await confirmUsername(database(), { userId: user.id, username: "Bob" });

      expect(await findUser(database(), { username: "alice" })).toEqual(user);
      expect(await findUser(database(), { username: "bob" })).toBeUndefined();
    });
  });

  describe("ensureUser", () => {
    it("creates the user on first sight, keeping the given spelling", async () => {
      const user = await ensureUser(database(), { username: "Alice" });

      expect(user.bggUsername).toBe("Alice");
      expect(user.lastSyncedAt).toBeNull();
    });

    it("returns the existing user for any casing instead of a duplicate", async () => {
      const first = await ensureUser(database(), { username: "Alice" });

      const second = await ensureUser(database(), { username: "ALICE" });

      expect(second.id).toBe(first.id);
    });

    it("creates one user when called concurrently", async () => {
      const users = await Promise.all(
        Array.from({ length: 5 }, () =>
          ensureUser(database(), { username: "racer" })
        )
      );

      expect(new Set(users.map((user) => user.id)).size).toBe(1);
    });

    it("throws without naming the username when the row is neither inserted nor found", async () => {
      // A trigger that skips every insert leaves the insert and the read both empty.
      await database().execute(sql`
        create function skip_bgg_user_insert() returns trigger
          language plpgsql as $$ begin return null; end $$
      `);
      await database().execute(sql`
        create trigger skip_bgg_user_insert before insert on bgg_users
          for each row execute function skip_bgg_user_insert()
      `);
      try {
        const ensuring = ensureUser(database(), { username: "vanished" });

        await expect(ensuring).rejects.toThrow(
          "A BGG user was neither inserted nor found by the same username"
        );
        await expect(ensuring).rejects.not.toThrow("vanished");
      } finally {
        await database().execute(
          sql`drop trigger skip_bgg_user_insert on bgg_users`
        );
        await database().execute(sql`drop function skip_bgg_user_insert()`);
      }
    });
  });

  describe("deleteUnviewedUsers", () => {
    const DAY = 24 * 60 * 60;
    const RETENTION = 180 * DAY;

    function daysAgo(days: number | null) {
      if (days === null) {
        return sql`null`;
      }
      return sql`now() - make_interval(days => ${days})`;
    }

    /** Sets a user's clocks, in days before now; null clears the column. */
    async function age({
      username,
      lastViewed,
      lastSynced,
      firstSeen,
    }: {
      username: string;
      lastViewed: number | null;
      lastSynced: number | null;
      firstSeen: number;
    }) {
      await database()
        .update(bggUsers)
        .set({
          lastViewedAt: daysAgo(lastViewed),
          lastSyncedAt: daysAgo(lastSynced),
          firstSeenAt: daysAgo(firstSeen),
        })
        .where(eq(bggUsers.bggUsername, username));
    }

    async function usernames(): Promise<string[]> {
      const rows = await database()
        .select({ username: bggUsers.bggUsername })
        .from(bggUsers)
        .orderBy(bggUsers.bggUsername);
      return rows.map((row) => row.username);
    }

    it("deletes a user unviewed for the period with its collection and sync log, and keeps the games", async () => {
      for (const game of SEED_GAMES) {
        await upsertGame(database(), { game });
      }
      await upsertCollection(database(), {
        username: SEED_USERNAME,
        source: "xmlapi2",
        fetchedAt: new Date(),
        items: SEED_COLLECTION,
      });
      const { sync } = await startCollectionSync(database(), {
        username: SEED_USERNAME,
        source: "api",
        priority: 0,
      });
      await finishCollectionSync(database(), {
        syncId: sync.id,
        outcome: { status: "succeeded" },
      });
      await age({
        username: SEED_USERNAME,
        lastViewed: 181,
        lastSynced: 181,
        firstSeen: 400,
      });

      expect(
        await deleteUnviewedUsers(database(), {
          unviewedForSeconds: RETENTION,
          limit: 100,
        })
      ).toBe(1);
      expect(await usernames()).toEqual([]);
      expect(await database().select().from(userCollections)).toEqual([]);
      expect(await database().select().from(collectionSyncs)).toEqual([]);
      expect(await database().select().from(bggGames)).toHaveLength(
        SEED_GAMES.length
      );
    });

    it("keeps a user viewed within the period, however old its sync", async () => {
      await ensureUser(database(), { username: "viewed" });
      await age({
        username: "viewed",
        lastViewed: 179,
        lastSynced: 400,
        firstSeen: 400,
      });

      expect(
        await deleteUnviewedUsers(database(), {
          unviewedForSeconds: RETENTION,
          limit: 100,
        })
      ).toBe(0);
      expect(await usernames()).toEqual(["viewed"]);
    });

    it("counts a never-viewed user from its last successful sync, and a never-synced one from when it was first seen", async () => {
      for (const username of [
        "synced-lately",
        "synced-long-ago",
        "never-synced",
      ]) {
        await ensureUser(database(), { username });
      }
      await age({
        username: "synced-lately",
        lastViewed: null,
        lastSynced: 10,
        firstSeen: 400,
      });
      await age({
        username: "synced-long-ago",
        lastViewed: null,
        lastSynced: 181,
        firstSeen: 400,
      });
      await age({
        username: "never-synced",
        lastViewed: null,
        lastSynced: null,
        firstSeen: 181,
      });

      expect(
        await deleteUnviewedUsers(database(), {
          unviewedForSeconds: RETENTION,
          limit: 100,
        })
      ).toBe(2);
      expect(await usernames()).toEqual(["synced-lately"]);
    });

    it("keeps a user a view records while the delete waits on its row", async () => {
      await ensureUser(database(), { username: "viewed" });
      await age({
        username: "viewed",
        lastViewed: 200,
        lastSynced: null,
        firstSeen: 400,
      });

      let commitView: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        commitView = resolve;
      });
      let viewStarted: () => void = () => undefined;
      const started = new Promise<void>((resolve) => {
        viewStarted = resolve;
      });
      const view = database().transaction(async (transaction) => {
        await transaction
          .update(bggUsers)
          .set({ lastViewedAt: sql`now()` })
          .where(eq(bggUsers.bggUsername, "viewed"));
        viewStarted();
        await held;
      });
      await started;

      const deleting = deleteUnviewedUsers(database(), {
        unviewedForSeconds: RETENTION,
        limit: 100,
      });
      await waitForBlockedQueries({ database: database(), count: 1 });
      commitView();
      await view;

      expect(await deleting).toBe(0);
      expect(await usernames()).toEqual(["viewed"]);
    });

    it("deletes at most the limit at a time", async () => {
      for (const username of ["first", "second", "third"]) {
        await ensureUser(database(), { username });
        await age({
          username,
          lastViewed: 200,
          lastSynced: null,
          firstSeen: 400,
        });
      }

      expect(
        await deleteUnviewedUsers(database(), {
          unviewedForSeconds: RETENTION,
          limit: 2,
        })
      ).toBe(2);
      expect(await usernames()).toHaveLength(1);
    });

    it("keeps a user whose sync row is running, whatever its age, for retention to fail first if it is stuck", async () => {
      await startCollectionSync(database(), {
        username: "syncing",
        source: "api",
        priority: 0,
      });
      await age({
        username: "syncing",
        lastViewed: 400,
        lastSynced: 400,
        firstSeen: 400,
      });

      expect(
        await deleteUnviewedUsers(database(), {
          unviewedForSeconds: RETENTION,
          limit: 100,
        })
      ).toBe(0);
      expect(await usernames()).toEqual(["syncing"]);
    });
  });
});
