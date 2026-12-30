import {
  decodeSegment,
  routes,
  type UserRouteContext,
} from "@/lib/navigation/route-params";

/**
 * Answers one of BGG's own addresses that names a user with a permanent redirect to that user's
 * shelf, without BGG's query, so swapping `boardgamegeek` for `meeplewall` in a link lands there.
 * The name is not validated here: an invalid one gets the shelf's own not-found page.
 * A trailing slash adds a hop, since Next's own 308 strips it before this runs, and a name spelt
 * in another case than the stored one adds the proxy's temporary hop to the stored spelling.
 */
export async function redirectToCollection({
  params,
}: UserRouteContext): Promise<Response> {
  const segment = (await params).uId;
  const location = routes.collection(decodeSegment(segment) ?? segment);

  return new Response(null, { status: 308, headers: { Location: location } });
}
