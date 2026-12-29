import { findUser } from "@meeplewall/db/repositories/users";
import { logError } from "@/lib/errors/logger";
import { parseUsername, routes } from "@/lib/navigation/route-params";
import { getDatabase } from "@/lib/server/services";

const USER_PATH = /^\/u\/([^/]+)(\/g\/[^/]+)?$/;

/** The path with the stored spelling, the path kept as it is, or a read that failed and was logged. */
export type SpellingCheck =
  | { kind: "respelled"; pathname: string }
  | { kind: "kept" }
  | { kind: "failed" };

/**
 * `/u/<name>` or `/u/<name>/g/<id>` with the username as it is stored, for a path that spells it
 * in another case. BGG usernames are case-insensitive, so `/u/alice` and `/u/Alice` are one
 * collection, and one spelling keeps the collection's layout mounted across its links. A user
 * not stored yet keeps the path, so the page decides.
 */
export async function storedSpellingPath(
  pathname: string
): Promise<SpellingCheck> {
  const match = USER_PATH.exec(pathname);
  const username = match?.[1] === undefined ? null : parseUsername(match[1]);
  if (match === null || username === null) {
    return { kind: "kept" };
  }

  const stored = await readStoredUsername(username);
  if (stored.kind === "failed") {
    return { kind: "failed" };
  }
  const spelling = stored.kind === "stored" ? stored.username : null;
  if (
    spelling === null ||
    spelling === username ||
    spelling.toLowerCase() !== username.toLowerCase()
  ) {
    return { kind: "kept" };
  }

  return {
    kind: "respelled",
    pathname: `${routes.collection(spelling)}${match[2] ?? ""}`,
  };
}

async function readStoredUsername(
  username: string
): Promise<
  | { kind: "stored"; username: string }
  | { kind: "not_stored" }
  | { kind: "failed" }
> {
  try {
    const user = await findUser(getDatabase(), { username });

    return user === undefined
      ? { kind: "not_stored" }
      : { kind: "stored", username: user.bggUsername };
  } catch (error) {
    logError({
      message: "Reading a username's stored spelling failed",
      error,
      fields: { username },
    });

    return { kind: "failed" };
  }
}
