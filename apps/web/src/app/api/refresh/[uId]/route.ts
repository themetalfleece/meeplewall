import {
  parseUsername,
  type UserRouteContext,
} from "@/lib/navigation/route-params";
import { jsonError } from "@/lib/server/responses";
import { startSyncForVisitor } from "@/lib/sync/sync-start";

/**
 * Queues a manual refresh of a user's collection, at most one a minute per user. Takes
 * `{ token }`, a Turnstile token for the `refresh` action. Answers 202 with the queued sync, 200
 * when one was already running, 429 with `Retry-After`, 503 `busy` with `Retry-After` when a cap
 * refuses a never-synced name, 403 `verify_failed`, 503 `verify_unavailable`, or 404 with nothing
 * queued for a username BGG did not know within the hour or one removed on request.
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
    action: "refresh",
    source: "user",
    onlyWhenStale: false,
  });
}
