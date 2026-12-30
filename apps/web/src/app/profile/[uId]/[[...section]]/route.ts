import type { UserRouteContext } from "@/lib/navigation/route-params";
import { redirectToCollection } from "@/lib/server/collection-redirect";

/** BGG's profile path and every page under it, such as `/profile/<name>/games`, which lead to the shelf. */
export async function GET(
  _request: Request,
  context: UserRouteContext
): Promise<Response> {
  return redirectToCollection(context);
}
