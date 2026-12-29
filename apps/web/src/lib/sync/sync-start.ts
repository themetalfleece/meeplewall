import {
  isUsernameUnavailable,
  requestCollectionSync,
  type SyncRequest,
} from "@meeplewall/collection-sync/request-sync";
import { getLatestCollectionSync } from "@meeplewall/db/repositories/collection-syncs";
import { getCollectionCopy } from "@meeplewall/db/repositories/collections";
import type { RefreshSource } from "@meeplewall/db/schema/enums";
import type { TurnstileAction } from "@/lib/security/turnstile";
import { NO_STORE_HEADERS } from "@/lib/server/responses";
import { needsSync, toSyncStatus } from "./sync";
import { NOT_FOUND_SYNC_STATUS, type SyncRefusal } from "./sync-status";
import { refusalResponse, startForVisitor } from "./visitor-start";

/** A visitor's request to start a sync, as a start route hands it on. */
interface SyncStartRequest {
  request: Request;
  username: string;
  action: TurnstileAction;
  source: RefreshSource;
  onlyWhenStale: boolean;
}

function notFound(): Response {
  return Response.json(NOT_FOUND_SYNC_STATUS, {
    status: 404,
    headers: NO_STORE_HEADERS,
  });
}

/** The answer to a sync request: 202 started, 200 joined, 429 throttled, 503 busy, 404 unknown. */
function respond(syncRequest: SyncRequest): Response {
  if (syncRequest.kind === "unknown") {
    return notFound();
  }
  if (syncRequest.kind === "busy") {
    return refusalResponse<SyncRefusal>({
      refusal: "busy",
      status: 503,
      retryAfterSeconds: syncRequest.retryAfterSeconds,
    });
  }
  const status = toSyncStatus({ sync: syncRequest.sync });
  if (syncRequest.kind === "throttled") {
    return Response.json(status, {
      status: 429,
      headers: {
        ...NO_STORE_HEADERS,
        "Retry-After": String(syncRequest.retryAfterSeconds),
      },
    });
  }
  if (syncRequest.kind === "started") {
    return Response.json(status, { status: 202, headers: NO_STORE_HEADERS });
  }
  if (syncRequest.kind === "joined") {
    return Response.json(status, { status: 200, headers: NO_STORE_HEADERS });
  }

  const unknownKind: never = syncRequest;
  throw new Error(`Unknown sync request ${JSON.stringify(unknownKind)}`);
}

/**
 * Handles a visitor's request to start a sync of `username`, for both start routes, through
 * `startForVisitor`. A blocked name, or one BGG did not know within the hour, answers 404 before
 * the bot check; then the bot check's refusals, as `startForVisitor` gives them. With
 * `onlyWhenStale`, a copy stored within the day answers 200 with the latest sync and queues
 * nothing. Otherwise the request goes to `requestCollectionSync` with the visitor's IP hash,
 * under its caps. A database timeout answers 503 `busy`; any other failure is logged and thrown
 * again as an error that names no bound value.
 */
export function startSyncForVisitor({
  request,
  username,
  action,
  source,
  onlyWhenStale,
}: SyncStartRequest): Promise<Response> {
  return startForVisitor({
    request,
    action,
    log: {
      failed: "Requesting a sync failed",
      timedOut: "Requesting a sync ran out of time",
      fields: { username },
    },
    answerBeforeCheck: async (database) => {
      if (await isUsernameUnavailable(database, { username })) {
        return notFound();
      }
      return null;
    },
    start: async ({ database, requester }) => {
      if (onlyWhenStale) {
        const copy = await getCollectionCopy(database, { username });
        if (!needsSync({ copy, now: new Date() })) {
          const latest = await getLatestCollectionSync(database, { username });
          return Response.json(toSyncStatus({ sync: latest }), {
            headers: NO_STORE_HEADERS,
          });
        }
      }

      const syncRequest = await requestCollectionSync(database, {
        username,
        source,
        requester,
      });
      return respond(syncRequest);
    },
  });
}
