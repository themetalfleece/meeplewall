import { COLLECTION_DATA_VERSION } from "@meeplewall/collection-sync/data-version";
import {
  COLLECTION_MAX_AGE_SECONDS,
  isOlderThan,
} from "@meeplewall/collection-sync/freshness";
import type { CollectionSyncState } from "@meeplewall/db/repositories/collection-syncs";
import type { CollectionCopy } from "@meeplewall/db/repositories/collections";
import { IDLE_SYNC_STATUS, type SyncStatus } from "./sync-status";

/**
 * The public view of a user's latest sync. The error text stays server-side. A sync whose job has
 * not started is `checking`, and reports the time it was queued as its start; a started one is
 * `running`, with its progress.
 */
export function toSyncStatus({
  sync,
}: {
  sync: CollectionSyncState | undefined;
}): SyncStatus {
  if (sync === undefined) {
    return IDLE_SYNC_STATUS;
  }
  const finishedAt =
    sync.finishedAt === null ? null : sync.finishedAt.toISOString();

  if (sync.status === "running") {
    if (sync.startedAt === null) {
      return {
        ...IDLE_SYNC_STATUS,
        state: "checking",
        startedAt: sync.queuedAt.toISOString(),
      };
    }
    return {
      ...IDLE_SYNC_STATUS,
      state: "running",
      startedAt: sync.startedAt.toISOString(),
      stored: sync.storedCount,
      expected: sync.expectedCount,
      isBggBuilding:
        sync.bggBuildingSince !== null && sync.expectedCount === null,
    };
  }

  const startedAt = (sync.startedAt ?? sync.queuedAt).toISOString();
  if (sync.status === "failed") {
    return {
      ...IDLE_SYNC_STATUS,
      state: "failed",
      startedAt,
      finishedAt,
      reason: sync.failureReason ?? "fetch_failed",
    };
  }
  if (sync.status === "succeeded") {
    return { ...IDLE_SYNC_STATUS, state: "succeeded", startedAt, finishedAt };
  }

  const unknownStatus: never = sync.status;
  throw new Error(`Unknown sync status ${String(unknownStatus)}`);
}

/**
 * True when a user has no stored collection, or the stored one is past its daily refresh or was
 * written by an earlier version of the data.
 */
export function needsSync({
  copy,
  now,
}: {
  copy: CollectionCopy | undefined;
  now: Date;
}): boolean {
  if (copy === undefined || copy.dataVersion < COLLECTION_DATA_VERSION) {
    return true;
  }

  return isOlderThan({
    timestamp: copy.fetchedAt,
    now,
    maxAgeSeconds: COLLECTION_MAX_AGE_SECONDS,
  });
}
