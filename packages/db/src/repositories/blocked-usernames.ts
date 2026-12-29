import { eq } from "drizzle-orm";
import type { DatabaseExecutor } from "../database.ts";
import { blockedUsernames } from "../schema/blocked-usernames.ts";

/**
 * Blocks `username` for good, ignoring case. Removal is done by hand in SQL (`docs/ops/removal.md`);
 * this is the same write, for tests and scripts.
 */
export async function blockUsername(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<void> {
  await database
    .insert(blockedUsernames)
    .values({ username: username.toLowerCase() })
    .onConflictDoNothing();
}

/** True when `username` was removed on request, ignoring case. */
export async function isUsernameBlocked(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<boolean> {
  const [blocked] = await database
    .select({ username: blockedUsernames.username })
    .from(blockedUsernames)
    .where(eq(blockedUsernames.username, username.toLowerCase()));

  return blocked !== undefined;
}
