import type { UserRouteContext } from "@/lib/navigation/route-params";
import { redirectToCollection } from "@/lib/server/collection-redirect";

/** BGG's collection path, which leads to the shelf. */
export async function GET(
  _request: Request,
  context: UserRouteContext
): Promise<Response> {
  return redirectToCollection(context);
}
