import { isUsernameUnavailable } from "@meeplewall/collection-sync/request-sync";
import { getLatestCollectionSync } from "@meeplewall/db/repositories/collection-syncs";
import { listPendingCoverIds } from "@meeplewall/db/repositories/collections";
import { getDatabase } from "@/lib/server/services";
import { toSyncStatus } from "@/lib/sync/sync";
import {
  type CollectionStatus,
  NOT_FOUND_SYNC_STATUS,
} from "@/lib/sync/sync-status";

/** A collection's status, and the games whose covers it still counts as pending. */
export interface CollectionStatusRead {
  status: CollectionStatus;
  pendingCoverIds: number[];
}

/**
 * Reads what a user's collection still waits on. A username BGG did not know within the hour, or
 * one removed on request, is `not_found` and waits on nothing.
 */
export async function readCollectionStatus({
  username,
}: {
  username: string;
}): Promise<CollectionStatusRead> {
  const database = getDatabase();
  if (await isUsernameUnavailable(database, { username })) {
    return {
      status: { ...NOT_FOUND_SYNC_STATUS, coversPending: 0 },
      pendingCoverIds: [],
    };
  }
  const [sync, pendingCoverIds] = await Promise.all([
    getLatestCollectionSync(database, { username }),
    listPendingCoverIds(database, { username }),
  ]);

  return {
    status: {
      ...toSyncStatus({ sync }),
      coversPending: pendingCoverIds.length,
    },
    pendingCoverIds,
  };
}
