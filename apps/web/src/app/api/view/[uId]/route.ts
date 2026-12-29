import { recordCollectionView } from "@meeplewall/db/repositories/users";
import {
  parseUsername,
  type UserRouteContext,
} from "@/lib/navigation/route-params";
import { isCrawler } from "@/lib/seo/crawlers";
import { jsonError, NO_STORE_HEADERS } from "@/lib/server/responses";
import { getDatabase } from "@/lib/server/services";

/** A collection's last view is written at most this often, which is all retention needs. */
const VIEW_RECORD_INTERVAL_SECONDS = 24 * 60 * 60;

/**
 * The view beacon: the collection page sends it once per view, so retention can tell a collection
 * people still open from one only crawlers see. Writes `last_viewed_at` of an existing user at
 * most once a day, never creates one, needs no token, and ignores a crawler (`isCrawler`). Always
 * answers 204 for a valid name, so it tells the caller nothing about the user or its decision.
 */
export async function POST(
  request: Request,
  { params }: UserRouteContext
): Promise<Response> {
  const username = parseUsername((await params).uId);
  if (username === null) {
    return jsonError({ message: "Invalid username", status: 400 });
  }

  if (!isCrawler(request.headers.get("user-agent"))) {
    await recordCollectionView(getDatabase(), {
      username,
      minIntervalSeconds: VIEW_RECORD_INTERVAL_SECONDS,
    });
  }

  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}
