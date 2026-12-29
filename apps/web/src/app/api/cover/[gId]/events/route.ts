import { isCoverPending } from "@meeplewall/db/repositories/image-assets";
import type { CoverStatus } from "@/lib/live/cover-status";
import { liveResponse } from "@/lib/live/live-updates";
import {
  type GameRouteProps,
  parseGameId,
} from "@/lib/navigation/route-params";
import { jsonError } from "@/lib/server/responses";
import { getDatabase } from "@/lib/server/services";

/**
 * Streams whether a stored game still waits for its cover, and ends once it is stored or given up
 * on. A request past the limits answers 503.
 */
export async function GET(
  request: Request,
  { params }: GameRouteProps
): Promise<Response> {
  const bggId = parseGameId((await params).gId);
  if (bggId === null) {
    return jsonError({ message: "Invalid game id", status: 400 });
  }

  return liveResponse<CoverStatus>({
    request,
    read: async () => ({
      pending: await isCoverPending(getDatabase(), { bggGameId: bggId }),
    }),
    isFinal: ({ pending }) => !pending,
    isAffected: (change) => change.kind === "game" && change.bggId === bggId,
  });
}
