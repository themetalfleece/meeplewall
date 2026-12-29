import { isUsernameUnavailable } from "@meeplewall/collection-sync/request-sync";
import { logError } from "@/lib/errors/logger";
import { parseUsername } from "@/lib/navigation/route-params";
import { getDatabase } from "@/lib/server/services";

/**
 * Whether a path's username is malformed or unavailable, or the read that would tell failed and
 * was logged.
 */
export type UserPathCheck =
  | { kind: "malformed" }
  | { kind: "unavailable" }
  | { kind: "available" }
  | { kind: "failed" };

const USER_PATH = /^\/u\/([^/]+)(?:\/|$)/;

/**
 * `unavailable` when `pathname` is a collection, or a game in one, of a username BGG did not know
 * within the hour, or one removed on request; `malformed` for a username no BGG account could
 * have, read no further; `available` for any other path.
 */
export async function checkUserPath(pathname: string): Promise<UserPathCheck> {
  const segment = USER_PATH.exec(pathname)?.[1];
  if (segment === undefined) {
    return { kind: "available" };
  }
  const username = parseUsername(segment);
  if (username === null) {
    return { kind: "malformed" };
  }

  try {
    const isUnavailable = await isUsernameUnavailable(getDatabase(), {
      username,
    });

    return isUnavailable ? { kind: "unavailable" } : { kind: "available" };
  } catch (error) {
    logError({
      message: "Checking for an unknown username failed",
      error,
      fields: { username },
    });

    return { kind: "failed" };
  }
}
