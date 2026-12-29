import { GAME_MARK_MAX_AGE_SECONDS } from "@meeplewall/collection-sync/freshness";
import { isDatabaseTimeout } from "@meeplewall/db/database";
import {
  type CollectionGamePlace,
  readCollectionGamePlace,
} from "@meeplewall/db/repositories/collections";
import {
  type GameNameOrMark,
  getGameNameOrMark,
} from "@meeplewall/db/repositories/not-found-games";
import { logError } from "@/lib/errors/logger";
import {
  gameSegment,
  parseGameId,
  parseUsername,
  routes,
} from "@/lib/navigation/route-params";
import { getDatabase } from "@/lib/server/services";

/**
 * The game a path names: none (another route), a malformed id, or a well-formed one, with the
 * collection it is viewed in. `collection` is null on the game's own page, and its `username` is
 * null for a collection segment that is no username.
 */
export type GamePath =
  | { kind: "no_game" }
  | { kind: "malformed" }
  | {
      kind: "game";
      bggId: number;
      collection: { username: string | null } | null;
    };

/**
 * One read of a game: its stored name, a fresh mark, no game stored, or a failed read, with
 * whether it failed by running out one of the database's bounds.
 */
type GameNameRead = GameNameOrMark | { state: "failed"; isTimeout: boolean };

/**
 * What `proxy` learns about a well-formed game id: the game's own page to send it to, from a
 * collection that cannot show it; a game that answers 404, BGG having said it has no board game
 * with that id; a stored game with its name; no game stored, which the page waits for; or a read
 * that failed, with whether the game's own read did by running out one of the database's bounds.
 */
export type GamePathCheck =
  | { kind: "uncollected"; pathname: string }
  | { kind: "not_found" }
  | { kind: "stored"; name: string }
  | { kind: "missing" }
  | { kind: "failed"; isTimeout: boolean };

const GAME_PATH = /^(?:\/u\/([^/]+))?\/g\/([^/]+)$/;

/**
 * Reads the game a `/g/[gId]` or `/u/[uId]/g/[gId]` path names, without touching the database,
 * so a malformed id costs no query.
 */
export function parseGamePath(pathname: string): GamePath {
  const match = GAME_PATH.exec(pathname);
  const segment = match?.[2];
  if (segment === undefined) {
    return { kind: "no_game" };
  }
  const bggId = parseGameId(segment);
  if (bggId === null) {
    return { kind: "malformed" };
  }
  const userSegment = match?.[1];
  if (userSegment === undefined) {
    return { kind: "game", bggId, collection: null };
  }

  return {
    kind: "game",
    bggId,
    collection: { username: parseUsername(userSegment) },
  };
}

/**
 * Decides where a well-formed game id goes. On the game's own page a stored game is named, an id
 * BGG has no board game under answers 404, and any other id is `missing`, which the page waits
 * for, an id BGG could not give within the hour included. Within a collection, the collection
 * and the game are read together: a collection that cannot show the game sends it to the game's
 * own page (no stored user, or a collection stored to the end that lacks it, for any game; a
 * collection not stored to the end, for a game not stored here), under its current slug when the
 * game is stored, so a stale one costs no second redirect, and by its bare id otherwise, the
 * game's own page adding the slug on the next hop. A failed read is logged and answered as
 * `failed`, never as a missing game, so a database fault cannot turn a real game into a 404 or a
 * wait.
 */
export async function checkGamePath({
  bggId,
  collection,
}: {
  bggId: number;
  collection: { username: string | null } | null;
}): Promise<GamePathCheck> {
  if (collection === null) {
    return ownPageCheck(await readGameNameOrMark(bggId));
  }
  const { username } = collection;
  if (username === null) {
    return collectionCheck({
      name: await readGameNameOrMark(bggId),
      place: "unread",
      bggId,
    });
  }

  const [place, name] = await Promise.all([
    readPlace({ username, bggId }),
    readGameNameOrMark(bggId),
  ]);

  return collectionCheck({ name, place, bggId });
}

function ownPageCheck(name: GameNameRead): GamePathCheck {
  if (name.state === "stored") {
    return { kind: "stored", name: name.name };
  }
  if (name.state === "failed") {
    return { kind: "failed", isTimeout: name.isTimeout };
  }
  if (name.state === "marked" && name.kind !== "unavailable") {
    return { kind: "not_found" };
  }

  return { kind: "missing" };
}

/**
 * Within a collection, whose `place` is `unread` when its segment is no username: such a
 * collection is never read, and a game not stored here answers 404 within it, since the page has
 * no collection to show it beside.
 */
function collectionCheck({
  name,
  place,
  bggId,
}: {
  name: GameNameRead;
  place: CollectionGamePlace | "unread" | "failed";
  bggId: number;
}): GamePathCheck {
  if (place === "failed") {
    return { kind: "failed", isTimeout: false };
  }
  if (place === "no_user" || place === "lacks_game") {
    return { kind: "uncollected", pathname: ownPagePath({ bggId, name }) };
  }
  if (name.state === "stored") {
    return { kind: "stored", name: name.name };
  }
  if (name.state === "failed") {
    return { kind: "failed", isTimeout: name.isTimeout };
  }
  if (place === "unread") {
    return { kind: "not_found" };
  }

  return { kind: "uncollected", pathname: ownPagePath({ bggId, name }) };
}

function ownPagePath({
  bggId,
  name,
}: {
  bggId: number;
  name: GameNameRead;
}): string {
  if (name.state === "stored") {
    return routes.game({ bggId, name: name.name });
  }

  return `/g/${bggId}`;
}

/**
 * The canonical form of a `/g/[gId]` or `/u/[uId]/g/[gId]` path for the stored game `name`, or
 * null when it already is canonical, or the path names no game or an invalid id.
 */
export function canonicalGamePath({
  pathname,
  name,
}: {
  pathname: string;
  name: string;
}): string | null {
  const segmentStart = pathname.lastIndexOf("/") + 1;
  if (!pathname.slice(0, segmentStart).endsWith("/g/")) {
    return null;
  }

  const segment = pathname.slice(segmentStart);
  const bggId = parseGameId(segment);
  if (bggId === null) {
    return null;
  }

  const canonical = gameSegment({ bggId, name });

  return canonical === segment
    ? null
    : `${pathname.slice(0, segmentStart)}${canonical}`;
}

/** The stored name or fresh mark of game `bggId`, telling both apart from a failed read. */
async function readGameNameOrMark(bggId: number): Promise<GameNameRead> {
  try {
    return await getGameNameOrMark(getDatabase(), {
      bggId,
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
    });
  } catch (error) {
    logError({
      message: "Reading a game name for a redirect failed",
      error,
      fields: { bggId },
    });

    return { state: "failed", isTimeout: isDatabaseTimeout(error) };
  }
}

async function readPlace({
  username,
  bggId,
}: {
  username: string;
  bggId: number;
}): Promise<CollectionGamePlace | "failed"> {
  try {
    return await readCollectionGamePlace(getDatabase(), {
      username,
      bggGameId: bggId,
    });
  } catch (error) {
    logError({
      message: "Checking a collection for a game failed",
      error,
      fields: { username, bggId },
    });

    return "failed";
  }
}
