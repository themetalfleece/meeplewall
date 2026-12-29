import { readCollectionStatus } from "@/lib/live/collection-status";
import {
  parseUsername,
  type UserRouteContext,
} from "@/lib/navigation/route-params";
import { jsonError, NO_STORE_HEADERS } from "@/lib/server/responses";
import { startSyncForVisitor } from "@/lib/sync/sync-start";
import { readOrBusy } from "@/lib/sync/visitor-start";

/**
 * One read of what a user's collection waits on, its latest sync and its covers, for a page that polls
 * because no stream reaches it. A username BGG did not
 * know within the hour, or one removed on request, answers `not_found`, which ends the polling. A
 * read that runs out of the database's time answers 503 `busy` with `Retry-After`.
 */
export async function GET(
  _request: Request,
  { params }: UserRouteContext
): Promise<Response> {
  const username = parseUsername((await params).uId);
  if (username === null) {
    return jsonError({ message: "Invalid username", status: 400 });
  }

  return readOrBusy({
    read: async () => {
      const { status } = await readCollectionStatus({ username });
      return Response.json(status, { headers: NO_STORE_HEADERS });
    },
    timedOut: "Reading a sync's status ran out of time",
    fields: { username },
  });
}

/**
 * Starts the sync a collection page asks for when its copy is missing or over a day old, and the
 * "try again" after a failed first sync. Takes `{ token }`, a Turnstile token for the `sync`
 * action. Re-checks the copy's age, so a fresh one answers 200 and queues nothing. Answers 202
 * started, 200 joined, 429 throttled or 503 `busy` (both with `Retry-After`), 403
 * `verify_failed`, 503 `verify_unavailable`, or 404 for a blocked or unknown name.
 */
export async function POST(
  request: Request,
  { params }: UserRouteContext
): Promise<Response> {
  const username = parseUsername((await params).uId);
  if (username === null) {
    return jsonError({ message: "Invalid username", status: 400 });
  }

  return startSyncForVisitor({
    request,
    username,
    action: "sync",
    source: "api",
    onlyWhenStale: true,
  });
}
