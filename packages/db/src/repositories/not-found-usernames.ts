import { and, eq, gt, lte, sql } from "drizzle-orm";
import { notifyCollectionChange } from "../changes.ts";
import type { DatabaseExecutor } from "../database.ts";
import { bggUsers } from "../schema/bgg-users.ts";
import { notFoundUsernames } from "../schema/not-found-usernames.ts";

/** `recorded_at` or the like within `seconds` of the database clock's now. */
function since(seconds: number) {
  return sql`now() - make_interval(secs => ${seconds})`;
}

/**
 * Records that BGG does not know `username`: deletes the user with its stored collection and sync
 * log, and keeps the lower-cased name alone, or renews the mark when it is already there.
 */
export async function recordUnknownUsername(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<void> {
  const lowerCased = username.toLowerCase();
  await database.transaction(async (transaction) => {
    await transaction
      .delete(bggUsers)
      .where(eq(sql`lower(${bggUsers.bggUsername})`, lowerCased));
    await transaction
      .insert(notFoundUsernames)
      .values({ username: lowerCased })
      .onConflictDoUpdate({
        target: notFoundUsernames.username,
        set: { recordedAt: sql`now()` },
      });
    await notifyCollectionChange(transaction, { username });
  });
}

/** True when BGG said it does not know `username` within the last `maxAgeSeconds`. */
export async function isUsernameUnknown(
  database: DatabaseExecutor,
  { username, maxAgeSeconds }: { username: string; maxAgeSeconds: number }
): Promise<boolean> {
  const [marker] = await database
    .select({ username: notFoundUsernames.username })
    .from(notFoundUsernames)
    .where(
      and(
        eq(notFoundUsernames.username, username.toLowerCase()),
        gt(notFoundUsernames.recordedAt, since(maxAgeSeconds))
      )
    );

  return marker !== undefined;
}

/** Deletes every mark older than `maxAgeSeconds`. Returns how many went. */
export async function deleteExpiredUnknownUsernames(
  database: DatabaseExecutor,
  { maxAgeSeconds }: { maxAgeSeconds: number }
): Promise<number> {
  const deleted = await database
    .delete(notFoundUsernames)
    .where(lte(notFoundUsernames.recordedAt, since(maxAgeSeconds)))
    .returning({ username: notFoundUsernames.username });

  return deleted.length;
}
