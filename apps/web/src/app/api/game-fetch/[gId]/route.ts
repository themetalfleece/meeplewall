import {
  type GameFetchRequest,
  requestGameFetch,
} from "@meeplewall/collection-sync/request-game";
import { logInfo } from "@/lib/errors/logger";
import {
  type GameRouteProps,
  parseGameId,
  routes,
} from "@/lib/navigation/route-params";
import { jsonError, NO_STORE_HEADERS } from "@/lib/server/responses";
import { readGameFetch } from "@/lib/sync/game-fetch";
import type {
  GameFetchRefusal,
  GameFetchStatusBody,
} from "@/lib/sync/game-fetch-status";
import {
  readOrBusy,
  refusalResponse,
  startForVisitor,
} from "@/lib/sync/visitor-start";

/**
 * The answer to a fetch request, built from what the request itself read in its transaction, so
 * the status and the body always agree and nothing is read after it. A refusal is `{ refusal }`;
 * any other answer carries the fetch's state in the status `GET`'s shape.
 */
function respond({
  bggId,
  fetchRequest,
}: {
  bggId: number;
  fetchRequest: GameFetchRequest;
}): Response {
  if (fetchRequest.kind === "busy") {
    logInfo({
      message: "Game fetch refused by a cap",
      fields: { bggId, cap: fetchRequest.cap },
    });
    return refusalResponse<GameFetchRefusal>({
      refusal: "busy",
      status: 503,
      retryAfterSeconds: fetchRequest.retryAfterSeconds,
    });
  }
  if (fetchRequest.kind === "unavailable") {
    return refusalResponse<GameFetchRefusal>({
      refusal: "unavailable",
      status: 503,
      retryAfterSeconds: fetchRequest.retryAfterSeconds,
    });
  }
  if (fetchRequest.kind === "started") {
    logInfo({ message: "Game fetch started", fields: { bggId } });
    return statusResponse({ body: { state: "queued" }, status: 202 });
  }
  if (fetchRequest.kind === "queued") {
    return statusResponse({ body: { state: "queued" }, status: 200 });
  }
  if (fetchRequest.kind === "stored") {
    return statusResponse({
      body: {
        state: "stored",
        path: routes.game({ bggId, name: fetchRequest.name }),
      },
      status: 200,
    });
  }
  if (fetchRequest.kind === "not_found") {
    return statusResponse({
      body: { state: "not_found", kind: fetchRequest.mark },
      status: 404,
    });
  }

  const unknownKind: never = fetchRequest;
  throw new Error(`Unknown game fetch request ${JSON.stringify(unknownKind)}`);
}

function statusResponse({
  body,
  status,
}: {
  body: GameFetchStatusBody;
  status: number;
}): Response {
  return Response.json(body, { status, headers: NO_STORE_HEADERS });
}

/**
 * One read of where a game's fetch stands, for the waiting page that polls while it runs: `{ state }`,
 * read straight from the database and never cached, a stored game winning over any mark and
 * carrying its canonical `path`. A read that runs out of the database's time answers 503 `busy`
 * with `Retry-After`, which the page polls past.
 */
export async function GET(
  _request: Request,
  { params }: GameRouteProps
): Promise<Response> {
  const bggId = parseGameId((await params).gId);
  if (bggId === null) {
    return jsonError({ message: "Invalid game id", status: 400 });
  }

  return readOrBusy({
    read: async () => {
      const body = await readGameFetch({ bggId });
      return statusResponse({ body, status: 200 });
    },
    timedOut: "Reading a game fetch's status ran out of time",
    fields: { bggId },
  });
}

/**
 * Starts the fetch a waiting page asks for, for a game not stored here. Takes `{ token }`, a
 * Turnstile token for the `game` action, checked before anything is queued. Answers 202 started,
 * 200 for a fetch already queued or a game already stored, 404 for an id BGG has no board game
 * under, each with the fetch's state; 503 `busy` (a cap, or the database's time) and 503
 * `unavailable` (BGG could not give the game within the hour), both with `Retry-After`; 403
 * `verify_failed`, 503 `verify_unavailable`; or 400 for a malformed id.
 */
export async function POST(
  request: Request,
  { params }: GameRouteProps
): Promise<Response> {
  const bggId = parseGameId((await params).gId);
  if (bggId === null) {
    return jsonError({ message: "Invalid game id", status: 400 });
  }

  return startForVisitor({
    request,
    action: "game",
    log: {
      failed: "Requesting a game fetch failed",
      timedOut: "Requesting a game fetch ran out of time",
      fields: { bggId },
    },
    start: async ({ database, requester }) => {
      const fetchRequest = await requestGameFetch(database, {
        bggId,
        requester,
      });
      return respond({ bggId, fetchRequest });
    },
  });
}
