import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { DatabaseExecutor } from "../database.ts";
import { type BggUser, bggUsers } from "../schema/bgg-users.ts";
import { collectionSyncs } from "../schema/collection-syncs.ts";

function usernameMatches(username: string) {
  return eq(sql`lower(${bggUsers.bggUsername})`, username.toLowerCase());
}

/** Finds a user by BGG username, ignoring case. */
export async function findUser(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<BggUser | undefined> {
  const [user] = await database
    .select()
    .from(bggUsers)
    .where(usernameMatches(username));

  return user;
}

/**
 * Returns the user with this BGG username, creating it on first sight under the spelling given,
 * which `confirmUsername` replaces with BGG's.
 */
export async function ensureUser(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<BggUser> {
  await database
    .insert(bggUsers)
    .values({ bggUsername: username })
    .onConflictDoNothing();

  const user = await findUser(database, { username });
  if (user === undefined) {
    // The username stays out: an error message reaches logs and error reports as it is.
    throw new Error(
      "A BGG user was neither inserted nor found by the same username"
    );
  }

  return user;
}

/**
 * Stores BGG's own spelling of a user's name, and that it is BGG's. Changes nothing for a user
 * who is gone, or whose stored name differs from `username` in more than case, so a user never
 * turns into another one.
 */
export async function confirmUsername(
  database: DatabaseExecutor,
  { userId, username }: { userId: string; username: string }
): Promise<void> {
  await database
    .update(bggUsers)
    .set({ bggUsername: username, usernameConfirmed: true })
    .where(and(eq(bggUsers.id, userId), usernameMatches(username)));
}

/**
 * Records that a browser showed the user's collection, unless that was already recorded within
 * the last `minIntervalSeconds`. Never creates a user. Returns whether it wrote.
 */
export async function recordCollectionView(
  database: DatabaseExecutor,
  {
    username,
    minIntervalSeconds,
  }: { username: string; minIntervalSeconds: number }
): Promise<boolean> {
  const updated = await database
    .update(bggUsers)
    .set({ lastViewedAt: sql`now()` })
    .where(
      and(
        usernameMatches(username),
        or(
          isNull(bggUsers.lastViewedAt),
          lt(
            bggUsers.lastViewedAt,
            sql`now() - make_interval(secs => ${minIntervalSeconds})`
          )
        )
      )
    )
    .returning({ id: bggUsers.id });

  return updated.length > 0;
}

/** A user last viewed over `unviewedForSeconds` ago, on the database's clock, with no sync running. */
function isUnviewed(unviewedForSeconds: number) {
  return and(
    lt(
      sql`coalesce(${bggUsers.lastViewedAt}, ${bggUsers.lastSyncedAt}, ${bggUsers.firstSeenAt})`,
      sql`now() - make_interval(secs => ${unviewedForSeconds})`
    ),
    sql`not exists (
      select 1 from ${collectionSyncs}
      where ${collectionSyncs.userId} = ${bggUsers.id}
        and ${collectionSyncs.status} = 'running'
    )`
  );
}

/**
 * Deletes up to `limit` users nobody has viewed for `unviewedForSeconds`, with their stored
 * collection and sync log (by cascade); the games stay, as other collections share them. A user is
 * last viewed at `last_viewed_at`, or, never viewed, at its last successful sync (there is no
 * first-sync column), or, never synced, when it was first seen. A user with a sync running is
 * kept. Every age is read on the database's clock.
 *
 * @returns How many users went; fewer than `limit` means none is left.
 */
export async function deleteUnviewedUsers(
  database: DatabaseExecutor,
  { unviewedForSeconds, limit }: { unviewedForSeconds: number; limit: number }
): Promise<number> {
  const unviewed = database
    .select({ id: bggUsers.id })
    .from(bggUsers)
    .where(isUnviewed(unviewedForSeconds))
    .limit(limit);
  // The condition is repeated on the delete, so a row a view updated while the delete waited on
  // its lock is checked again and kept.
  const deleted = await database
    .delete(bggUsers)
    .where(and(inArray(bggUsers.id, unviewed), isUnviewed(unviewedForSeconds)))
    .returning({ id: bggUsers.id });

  return deleted.length;
}
