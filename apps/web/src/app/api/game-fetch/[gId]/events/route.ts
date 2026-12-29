import { liveResponse } from "@/lib/live/live-updates";
import {
  type GameRouteProps,
  parseGameId,
} from "@/lib/navigation/route-params";
import { jsonError } from "@/lib/server/responses";
import { readGameFetch } from "@/lib/sync/game-fetch";

/** The worker announces a game from inside its job, which the queue ends a moment later. */
const JOB_END_MILLISECONDS = 2_000;

/**
 * Streams where a game's fetch stands, in the shape `GET /api/game-fetch/[gId]` answers once, and
 * ends once the fetch no longer waits or runs. A request past the limits answers 503.
 */
export async function GET(
  request: Request,
  { params }: GameRouteProps
): Promise<Response> {
  const bggId = parseGameId((await params).gId);
  if (bggId === null) {
    return jsonError({ message: "Invalid game id", status: 400 });
  }

  return liveResponse({
    request,
    read: () => readGameFetch({ bggId }),
    isFinal: ({ state }) => state !== "queued" && state !== "running",
    isAffected: (change) => change.kind === "game" && change.bggId === bggId,
    rereadAfterMs: JOB_END_MILLISECONDS,
  });
}
