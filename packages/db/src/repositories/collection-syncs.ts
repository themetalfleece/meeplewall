import {
  and,
  arrayContains,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lt,
  ne,
  sql,
} from "drizzle-orm";
import { notifyUserCollectionChange } from "../changes.ts";
import type { DatabaseExecutor } from "../database.ts";
import { bggUsers } from "../schema/bgg-users.ts";
import {
  type CollectionSync,
  collectionSyncs,
  type FetchedItem,
} from "../schema/collection-syncs.ts";
import type { CollectionSyncFailure, RefreshSource } from "../schema/enums.ts";
import { ensureUser, findUser } from "./users.ts";

// Repeats the partial unique index's predicate, so ON CONFLICT can infer that index.
const RUNNING = sql`${collectionSyncs.status} = 'running'`;

export type CollectionSyncOutcome =
  | { status: "succeeded" }
  | { status: "failed"; reason: CollectionSyncFailure; error: string };

/** A running sync with the BGG username it fetches. */
export interface RunningCollectionSync {
  sync: CollectionSync;
  username: string;
}

/** The sync a request gets: a new one, or the one already running. */
interface StartedCollectionSync {
  sync: CollectionSync;
  started: boolean;
}

/**
 * Inserts a running sync, creating the user on first sight, or reads the one already running.
 * Returns undefined when that one finished, or was deleted with its user, between the insert and
 * the read.
 */
async function insertOrReadRunningSync(
  database: DatabaseExecutor,
  {
    username,
    source,
    priority,
  }: { username: string; source: RefreshSource; priority: number }
): Promise<StartedCollectionSync | undefined> {
  const user = await ensureUser(database, { username });

  const [created] = await database
    .insert(collectionSyncs)
    .values({ userId: user.id, source, priority })
    .onConflictDoNothing({ target: collectionSyncs.userId, where: RUNNING })
    .returning();
  if (created !== undefined) {
    await notifyUserCollectionChange(database, { userId: user.id });
    return { sync: created, started: true };
  }

  const [running] = await database
    .select()
    .from(collectionSyncs)
    .where(and(eq(collectionSyncs.userId, user.id), RUNNING));
  if (running === undefined) {
    return undefined;
  }

  return { sync: running, started: false };
}

/**
 * Starts a sync of a user's collection at `priority`, creating the user on first sight, or returns
 * the one already running, so concurrent requests share one sync. `started` says which. When the
 * running one ends before it can be read, the whole attempt is made once more.
 */
export async function startCollectionSync(
  database: DatabaseExecutor,
  {
    username,
    source,
    priority,
  }: { username: string; source: RefreshSource; priority: number }
): Promise<StartedCollectionSync> {
  return database.transaction(async (transaction) => {
    const request = { username, source, priority };

    const first = await insertOrReadRunningSync(transaction, request);
    if (first !== undefined) {
      return first;
    }
    const second = await insertOrReadRunningSync(transaction, request);
    if (second === undefined) {
      // Without the username: the error may be reported, and a report names no user.
      throw new Error(
        "No running sync for the user after two conflicting inserts"
      );
    }

    return second;
  });
}

export async function getCollectionSync(
  database: DatabaseExecutor,
  { syncId }: { syncId: string }
): Promise<CollectionSync | undefined> {
  const [sync] = await database
    .select()
    .from(collectionSyncs)
    .where(eq(collectionSyncs.id, syncId));

  return sync;
}

/**
 * One sync by id, locked `for update` until the transaction ends, so a priority change waits for
 * the caller. Call it inside a transaction.
 */
export async function lockCollectionSync(
  database: DatabaseExecutor,
  { syncId }: { syncId: string }
): Promise<CollectionSync | undefined> {
  const [sync] = await database
    .select()
    .from(collectionSyncs)
    .where(eq(collectionSyncs.id, syncId))
    .for("update");

  return sync;
}

/** A sync without the collection it fetched, about 1 MB of JSON for 5,000 games. */
export type CollectionSyncState = Omit<CollectionSync, "fetchedItems">;

const { fetchedItems, ...SYNC_STATE_COLUMNS } =
  getTableColumns(collectionSyncs);

/**
 * The most recently queued sync of a user's collection, or undefined when none ever ran. Every
 * collection page and status check reads it, so it leaves the fetched collection out.
 */
export async function getLatestCollectionSync(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<CollectionSyncState | undefined> {
  const user = await findUser(database, { username });
  if (user === undefined) {
    return undefined;
  }

  const [sync] = await database
    .select(SYNC_STATE_COLUMNS)
    .from(collectionSyncs)
    .where(eq(collectionSyncs.userId, user.id))
    .orderBy(desc(collectionSyncs.queuedAt), desc(collectionSyncs.id))
    .limit(1);

  return sync;
}

/** Matches a sync only while it runs, so a finished one is never changed again. */
function runningSync(syncId: string) {
  return and(eq(collectionSyncs.id, syncId), RUNNING);
}

/** Tells the pages waiting on the synced collection of each updated row to read it again. */
async function announce(
  database: DatabaseExecutor,
  updated: { userId: string }[]
): Promise<void> {
  for (const { userId } of updated) {
    await notifyUserCollectionChange(database, { userId });
  }
}

/** Records that a running sync's collection job has started, the first time only. */
export async function markCollectionSyncStarted(
  database: DatabaseExecutor,
  { syncId }: { syncId: string }
): Promise<void> {
  const updated = await database
    .update(collectionSyncs)
    .set({
      startedAt: sql`coalesce(${collectionSyncs.startedAt}, now())`,
    })
    .where(runningSync(syncId))
    .returning({ userId: collectionSyncs.userId });
  await announce(database, updated);
}

/**
 * Records that BGG is still building a running sync's collection, as of the first request `since`,
 * the first time only, so its page is told once and not at each ask.
 */
export async function markCollectionSyncBuilding(
  database: DatabaseExecutor,
  { syncId, since }: { syncId: string; since: Date }
): Promise<void> {
  const updated = await database
    .update(collectionSyncs)
    .set({ bggBuildingSince: since })
    .where(and(runningSync(syncId), isNull(collectionSyncs.bggBuildingSince)))
    .returning({ userId: collectionSyncs.userId });
  await announce(database, updated);
}

/**
 * Sets a running sync's priority, which its later jobs are queued at, and returns the row as
 * updated, or undefined when it is no longer running. The update waits for any transaction holding
 * the row, so the row returned carries what that transaction committed, such as its batches.
 */
export async function setCollectionSyncPriority(
  database: DatabaseExecutor,
  { syncId, priority }: { syncId: string; priority: number }
): Promise<CollectionSync | undefined> {
  const [sync] = await database
    .update(collectionSyncs)
    .set({ priority })
    .where(runningSync(syncId))
    .returning();

  return sync;
}

/**
 * Stores the collection BGG listed on a running sync, with the batches it waits on and how many of
 * its games are stored so far.
 */
export async function recordFetchedCollection(
  database: DatabaseExecutor,
  {
    syncId,
    fetchedItems,
    awaitedBatchKeys,
    storedCount,
  }: {
    syncId: string;
    fetchedItems: FetchedItem[];
    awaitedBatchKeys: string[];
    storedCount: number;
  }
): Promise<void> {
  const updated = await database
    .update(collectionSyncs)
    .set({
      fetchedItems,
      expectedCount: new Set(fetchedItems.map((item) => item.bggGameId)).size,
      awaitedBatchKeys,
      storedCount,
    })
    .where(runningSync(syncId))
    .returning({ userId: collectionSyncs.userId });
  await announce(database, updated);
}

/** Records how many of a running sync's fetched games are stored so far. */
export async function recordCollectionSyncProgress(
  database: DatabaseExecutor,
  { syncId, storedCount }: { syncId: string; storedCount: number }
): Promise<void> {
  const updated = await database
    .update(collectionSyncs)
    .set({ storedCount })
    .where(runningSync(syncId))
    .returning({ userId: collectionSyncs.userId });
  await announce(database, updated);
}

/**
 * Takes `batchKey` off a running sync's awaited batches in one statement, and returns the sync as
 * it now stands, or undefined when it is no longer running or did not wait on that batch.
 */
export async function removeAwaitedBatch(
  database: DatabaseExecutor,
  { syncId, batchKey }: { syncId: string; batchKey: string }
): Promise<CollectionSync | undefined> {
  const [sync] = await database
    .update(collectionSyncs)
    .set({
      awaitedBatchKeys: sql`array_remove(${collectionSyncs.awaitedBatchKeys}, ${batchKey})`,
    })
    .where(
      and(
        runningSync(syncId),
        arrayContains(collectionSyncs.awaitedBatchKeys, [batchKey])
      )
    )
    .returning();

  return sync;
}

/** Every running sync, with its username. */
export async function listRunningCollectionSyncs(
  database: DatabaseExecutor
): Promise<RunningCollectionSync[]> {
  return database
    .select({ sync: collectionSyncs, username: bggUsers.bggUsername })
    .from(collectionSyncs)
    .innerJoin(bggUsers, eq(bggUsers.id, collectionSyncs.userId))
    .where(RUNNING);
}

/** Every running sync that waits on the `thing` batch `batchKey`, with its username. */
export async function listSyncsAwaitingBatch(
  database: DatabaseExecutor,
  { batchKey }: { batchKey: string }
): Promise<RunningCollectionSync[]> {
  const rows = await database
    .select({ sync: collectionSyncs, username: bggUsers.bggUsername })
    .from(collectionSyncs)
    .innerJoin(bggUsers, eq(bggUsers.id, collectionSyncs.userId))
    .where(
      and(RUNNING, arrayContains(collectionSyncs.awaitedBatchKeys, [batchKey]))
    );

  return rows;
}

function failureOf(outcome: CollectionSyncOutcome): {
  failureReason: CollectionSyncFailure | null;
  error: string | null;
} {
  if (outcome.status === "succeeded") {
    return { failureReason: null, error: null };
  }
  if (outcome.status === "failed") {
    return { failureReason: outcome.reason, error: outcome.error };
  }
  const unhandled: never = outcome;
  throw new Error(`Unhandled sync outcome ${JSON.stringify(unhandled)}`);
}

/**
 * Records how a running sync ended. Returns undefined when it was no longer running, for example
 * because another job already finished it.
 */
export async function finishCollectionSync(
  database: DatabaseExecutor,
  { syncId, outcome }: { syncId: string; outcome: CollectionSyncOutcome }
): Promise<CollectionSync | undefined> {
  const [sync] = await database
    .update(collectionSyncs)
    .set({
      status: outcome.status,
      ...failureOf(outcome),
      awaitedBatchKeys: [],
      // The log row outlives the sync by 30 days, and the collection is not part of it.
      fetchedItems: null,
      finishedAt: sql`now()`,
    })
    .where(runningSync(syncId))
    .returning();
  if (sync !== undefined) {
    await announce(database, [sync]);
  }

  return sync;
}

/**
 * Deletes up to `limit` sync log rows queued over `maxAgeSeconds` ago, on the database's clock. A
 * running sync is kept whatever its age, since its jobs still write to it.
 *
 * @returns How many rows went; fewer than `limit` means none is left.
 */
export async function deleteOldCollectionSyncs(
  database: DatabaseExecutor,
  { maxAgeSeconds, limit }: { maxAgeSeconds: number; limit: number }
): Promise<number> {
  const old = database
    .select({ id: collectionSyncs.id })
    .from(collectionSyncs)
    .where(
      and(
        ne(collectionSyncs.status, "running"),
        lt(
          collectionSyncs.queuedAt,
          sql`now() - make_interval(secs => ${maxAgeSeconds})`
        )
      )
    )
    .limit(limit);
  const deleted = await database
    .delete(collectionSyncs)
    .where(inArray(collectionSyncs.id, old))
    .returning({ id: collectionSyncs.id });

  return deleted.length;
}
