import type { UserRouteContext } from "@/lib/navigation/route-params";
import { redirectToCollection } from "@/lib/server/collection-redirect";

/** BGG's older profile path and every page under it, `/user/<name>`, which lead to the shelf. */
export async function GET(
  _request: Request,
  context: UserRouteContext
): Promise<Response> {
  return redirectToCollection(context);
}
