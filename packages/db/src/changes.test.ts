import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type Change,
  type ChangeListener,
  listenForChanges,
  notifyCollectionChange,
  notifyGameChanges,
} from "./changes.ts";
import {
  finishCollectionSync,
  markCollectionSyncStarted,
  recordCollectionSyncProgress,
  startCollectionSync,
} from "./repositories/collection-syncs.ts";
import { recordUnknownUsername } from "./repositories/not-found-usernames.ts";
import { resolveTestServerUrl, useTestDatabase } from "./testing/vitest.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("announced changes", () => {
  const database = useTestDatabase(serverUrl);
  const listeners: ChangeListener[] = [];

  afterEach(async () => {
    await Promise.all(listeners.splice(0).map((listener) => listener.close()));
  });

  async function listen(onLost: (error: Error) => void = vi.fn()) {
    const heard: Change[] = [];
    const { connectionString } = database().$client.options;
    if (connectionString === undefined) {
      throw new Error("The test pool has no connection string");
    }
    listeners.push(
      await listenForChanges({
        connectionString,
        connectMilliseconds: 5_000,
        onChange: (change) => heard.push(change),
        onLost,
      })
    );

    return heard;
  }

  it("are heard once committed, a repeat in one transaction once, and never after a rollback", async () => {
    const heard = await listen();

    await database()
      .transaction(async (transaction) => {
        await notifyCollectionChange(transaction, { username: "gone" });
        throw new Error("rolled back");
      })
      .catch(() => undefined);
    await database().transaction(async (transaction) => {
      await notifyCollectionChange(transaction, { username: "Alice" });
      await notifyCollectionChange(transaction, { username: "alice" });
      await notifyGameChanges(transaction, { bggIds: [13, 822] });
      expect(heard).toEqual([]);
    });

    await expect.poll(() => heard).toHaveLength(3);
    expect(heard).toEqual([
      { kind: "collection", username: "alice" },
      { kind: "game", bggId: 13 },
      { kind: "game", bggId: 822 },
    ]);
  });

  it("follow every step of a sync, and a name BGG does not know", async () => {
    const heard = await listen();
    const { sync } = await startCollectionSync(database(), {
      username: "Alice",
      source: "api",
      priority: 0,
    });
    await markCollectionSyncStarted(database(), { syncId: sync.id });
    await recordCollectionSyncProgress(database(), {
      syncId: sync.id,
      storedCount: 1,
    });
    await finishCollectionSync(database(), {
      syncId: sync.id,
      outcome: { status: "succeeded" },
    });
    await recordUnknownUsername(database(), { username: "Alice" });

    await expect.poll(() => heard).toHaveLength(5);
    expect(new Set(heard.map((change) => JSON.stringify(change)))).toEqual(
      new Set([JSON.stringify({ kind: "collection", username: "alice" })])
    );
  });

  it("skip a message that is not a change", async () => {
    const heard = await listen();

    await database().execute(
      sql`select pg_notify('meeplewall_changes', 'not json'), pg_notify('meeplewall_changes', '{"kind":"other"}')`
    );
    await notifyGameChanges(database(), { bggIds: [13] });

    await expect.poll(() => heard).toEqual([{ kind: "game", bggId: 13 }]);
  });

  it("tell the caller once when the connection is lost", async () => {
    const onLost = vi.fn();
    await listen(onLost);

    await database().execute(sql`
      select pg_terminate_backend(pid) from pg_stat_activity
      where datname = current_database() and query = 'listen meeplewall_changes'
    `);

    await expect.poll(() => onLost.mock.calls.length).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onLost).toHaveBeenCalledTimes(1);
  });
});
