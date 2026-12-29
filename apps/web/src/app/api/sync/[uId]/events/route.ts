import { readCollectionStatus } from "@/lib/live/collection-status";
import { liveResponse } from "@/lib/live/live-updates";
import {
  parseUsername,
  type UserRouteContext,
} from "@/lib/navigation/route-params";
import { jsonError } from "@/lib/server/responses";
import { isSyncActive } from "@/lib/sync/sync-status";

/**
 * Streams what a user's collection waits on, in the shape `GET /api/sync/[uId]` answers once:
 * every step of its sync, then its covers as they are stored. It ends once nothing is left to wait
 * for. A request past the limits answers 503.
 */
export async function GET(
  request: Request,
  { params }: UserRouteContext
): Promise<Response> {
  const username = parseUsername((await params).uId);
  if (username === null) {
    return jsonError({ message: "Invalid username", status: 400 });
  }
  const announcedName = username.toLowerCase();
  // Null while a read is out, when any game announced may be one it found still waiting.
  let pendingCoverIds: ReadonlySet<number> | null = null;

  return liveResponse({
    request,
    read: async () => {
      pendingCoverIds = null;
      const read = await readCollectionStatus({ username });
      pendingCoverIds = new Set(read.pendingCoverIds);
      return read.status;
    },
    isFinal: (status) => !isSyncActive(status) && status.coversPending === 0,
    isAffected: (change) => {
      if (change.kind === "collection") {
        return change.username === announcedName;
      }
      return pendingCoverIds === null || pendingCoverIds.has(change.bggId);
    },
  });
}
