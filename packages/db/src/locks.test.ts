import { describe, expect, it } from "vitest";
import { closeDatabase, createDatabase } from "./database.ts";
import { acquireSessionLock, lockForTransaction } from "./locks.ts";
import {
  resolveTestServerUrl,
  useTestDatabase,
  waitForBlockedQueries,
} from "./testing/vitest.ts";

const serverUrl = await resolveTestServerUrl();

// Any key no other suite takes.
const KEY = 77_001;

describe.skipIf(serverUrl === undefined)("acquireSessionLock", () => {
  it("lets one holder in at a time, and the next in once it releases, stamped when it got the lock", async () => {
    if (serverUrl === undefined) {
      throw new Error("The suite ran without a server");
    }
    const first = createDatabase({ connectionString: serverUrl });
    const second = createDatabase({ connectionString: serverUrl });
    try {
      const held = await acquireSessionLock(first, { key: KEY });
      let secondHolds = false;
      const waiting = acquireSessionLock(second, { key: KEY }).then((lock) => {
        secondHolds = true;
        return lock;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(secondHolds).toBe(false);

      const releasedAt = Date.now();
      await held.release();
      const next = await waiting;

      expect(secondHolds).toBe(true);
      // Taken by the database's clock once the first holder let go, not when the wait began.
      expect(next.acquiredAt.getTime()).toBeGreaterThan(
        held.acquiredAt.getTime() + 250
      );
      expect(Math.abs(next.acquiredAt.getTime() - releasedAt)).toBeLessThan(
        5_000
      );
      await next.release();
    } finally {
      await closeDatabase(first);
      await closeDatabase(second);
    }
  });

  it("reports the lock lost when its connection is cut", async () => {
    if (serverUrl === undefined) {
      throw new Error("The suite ran without a server");
    }
    const holder = createDatabase({ connectionString: serverUrl });
    const admin = createDatabase({ connectionString: serverUrl });
    holder.$client.on("error", () => undefined);
    try {
      const held = await acquireSessionLock(holder, { key: KEY });
      await admin.$client.query(
        "select pg_terminate_backend(pid) from pg_locks where locktype = 'advisory' and objid = $1",
        [KEY]
      );

      await expect(held.lost).rejects.toThrow(`Lost the advisory lock ${KEY}`);
      // Hands the dead connection back, so the pool can close.
      await expect(held.release()).rejects.toThrow();
    } finally {
      await closeDatabase(holder);
      await closeDatabase(admin);
    }
  });
});

describe.skipIf(serverUrl === undefined)("lockForTransaction", () => {
  // Its own, so nothing else that waits on a lock is counted.
  const getDatabase = useTestDatabase(serverUrl);

  it("makes a second transaction wait until the first one ends", async () => {
    const database = getDatabase();
    const order: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const firstMayEnd = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const first = database.transaction(async (transaction) => {
      await lockForTransaction(transaction, { key: KEY + 1 });
      order.push("first locked");
      await firstMayEnd;
      order.push("first ending");
    });
    await expect.poll(() => order).toEqual(["first locked"]);
    const second = database.transaction(async (transaction) => {
      await lockForTransaction(transaction, { key: KEY + 1 });
      order.push("second locked");
    });
    await waitForBlockedQueries({ database, count: 1 });
    releaseFirst();
    await Promise.all([first, second]);

    expect(order).toEqual(["first locked", "first ending", "second locked"]);
  });
});
