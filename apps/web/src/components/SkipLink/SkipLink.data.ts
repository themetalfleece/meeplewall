import { SPLIT_IDS } from "@/components/CollectionSplit/CollectionSplit.constants";
import { gameTitleId } from "@/components/CollectionSplit/CollectionSplit.data";
import { parseGameId } from "@/lib/navigation/route-params";
import { MAIN_CONTENT_ID } from "./SkipLink.constants";
import type { RouteParams, SkipTarget } from "./SkipLink.types";

/**
 * Where the skip link leads on the route `params` name: the games on a collection, the game's
 * title with a game open in one, and the page's main content anywhere else. Read from the route's
 * params, not the address: a not-found page the proxy rewrites a collection's address to has no
 * collection params on the server or in the browser, while the browser's address still names the
 * collection, so a label from the address would differ between the two and fail to hydrate.
 */
export function skipTargetOf(params: RouteParams): SkipTarget {
  const { uId, gId } = params;
  if (typeof uId !== "string") {
    return { id: MAIN_CONTENT_ID, label: "Skip to the content" };
  }
  if (gId === undefined) {
    return { id: SPLIT_IDS.view, label: "Skip to the games" };
  }
  const bggId = typeof gId === "string" ? parseGameId(gId) : null;
  if (bggId === null) {
    return { id: MAIN_CONTENT_ID, label: "Skip to the content" };
  }

  return { id: gameTitleId(bggId), label: "Skip to the game" };
}
