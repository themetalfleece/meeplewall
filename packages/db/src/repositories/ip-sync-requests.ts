import { and, count, eq, gt, lte, ne, sql } from "drizzle-orm";
import type { DatabaseExecutor } from "../database.ts";
import { ipSyncRequests } from "../schema/ip-sync-requests.ts";

function since(seconds: number) {
  return sql`now() - make_interval(secs => ${seconds})`;
}

/**
 * Records that the IP behind `ipHash` queued a sync of the never-synced `username`. Asking again
 * for the same name renews the row rather than adding one, so a name counts once.
 */
export async function recordIpSyncRequest(
  database: DatabaseExecutor,
  { ipHash, username }: { ipHash: string; username: string }
): Promise<void> {
  await database
    .insert(ipSyncRequests)
    .values({ ipHash, username: username.toLowerCase() })
    .onConflictDoUpdate({
      target: [ipSyncRequests.ipHash, ipSyncRequests.username],
      set: { requestedAt: sql`now()` },
    });
}

/** What the IP behind one hash queued within a window. */
export interface IpSyncRequestSummary {
  /** Distinct usernames. */
  count: number;
  /**
   * Whole seconds until the oldest of them leaves the window, at least 1, on the database clock
   * that wrote them; null when there are none.
   */
  secondsUntilOldestLeaves: number | null;
}

/**
 * How many distinct usernames the IP behind `ipHash` queued within the last `windowSeconds`, and
 * how long until the oldest leaves the window, leaving out `excludingUsername` (ignoring case), so
 * asking again for a name already counted never counts it twice. Both are counted on the
 * database's clock, so an app server whose clock drifts cannot shorten or stretch the wait.
 */
export async function summarizeIpSyncRequests(
  database: DatabaseExecutor,
  {
    ipHash,
    windowSeconds,
    excludingUsername,
  }: { ipHash: string; windowSeconds: number; excludingUsername: string }
): Promise<IpSyncRequestSummary> {
  const [row] = await database
    .select({
      total: count(),
      // A case, since greatest() would turn the null of no rows into 1.
      secondsUntilOldestLeaves: sql<number | null>`case
        when min(${ipSyncRequests.requestedAt}) is null then null
        else greatest(1, ceil(extract(epoch from (min(${ipSyncRequests.requestedAt}) + make_interval(secs => ${windowSeconds}) - now()))))::int
      end`,
    })
    .from(ipSyncRequests)
    .where(
      and(
        eq(ipSyncRequests.ipHash, ipHash),
        ne(ipSyncRequests.username, excludingUsername.toLowerCase()),
        gt(ipSyncRequests.requestedAt, since(windowSeconds))
      )
    );
  if (row === undefined) {
    return { count: 0, secondsUntilOldestLeaves: null };
  }

  return {
    count: row.total,
    secondsUntilOldestLeaves: row.secondsUntilOldestLeaves,
  };
}

/** Deletes every row older than `maxAgeSeconds`. Returns how many went. */
export async function deleteExpiredIpSyncRequests(
  database: DatabaseExecutor,
  { maxAgeSeconds }: { maxAgeSeconds: number }
): Promise<number> {
  const deleted = await database
    .delete(ipSyncRequests)
    .where(lte(ipSyncRequests.requestedAt, since(maxAgeSeconds)))
    .returning({ ipHash: ipSyncRequests.ipHash });

  return deleted.length;
}
