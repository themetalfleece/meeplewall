"use client";

import { Surface } from "@meeplewall/ui/atoms/Surface";
import { Button } from "@meeplewall/ui/molecules/Button";
import { useIsHydrated } from "@/lib/display/hydration";
import { isSyncActive } from "@/lib/sync/sync-status";
import {
  describeProgress,
  describeStartResult,
  describeSync,
  hasSyncStopped,
  syncButtonLabel,
} from "./SyncWatcher.data";
import {
  useCollectionStatus,
  useSyncButton,
  useViewBeacon,
} from "./SyncWatcher.hooks";
import styles from "./SyncWatcher.module.css";
import type { SyncWatcherProps } from "./SyncWatcher.types";

/**
 * The collection's freshness line: asks for the sync a missing or day-old copy needs, shows its
 * progress, and offers a refresh, or a retry when a request started nothing. A start, an end, a
 * failure and a refusal are announced through one live region; the batch count sits outside it.
 * Its times turn to the reader's own clock once the page has hydrated, before the region starts to
 * announce. Sends the view beacon.
 */
export function SyncWatcher({
  username,
  initialStatus,
  fetchedAt,
  needsSync,
  gameCount,
}: SyncWatcherProps) {
  const status = useCollectionStatus({
    username,
    initialStatus,
    gameCount,
  });
  const { startRequest, isBusy, handleSyncClick } = useSyncButton({
    username,
    status,
    fetchedAt,
    needsSync,
  });
  useViewBeacon(username);
  const isHydrated = useIsHydrated();
  const hint = describeStartResult({
    result: startRequest.data,
    startKind: startRequest.variables,
  });
  const progress = describeProgress({ status, fetchedAt });
  const isStopped = hasSyncStopped({
    status,
    fetchedAt,
    isBusy,
    isAskDue: needsSync && startRequest.isIdle,
    hasStartedNothing: startRequest.isError || hint !== null,
  });

  return (
    <Surface className={styles.bar}>
      <div
        className={styles.status}
        role="status"
        aria-live={isHydrated ? "polite" : "off"}
        // On which the view's and the rail's stylesheets take their placeholders away.
        data-sync-stopped={isStopped ? "" : undefined}
      >
        <p className={styles.message}>
          {describeSync({ status, fetchedAt, isReaderClock: isHydrated })}
          {isSyncActive(status) && (
            <span className={styles.spinner} aria-hidden="true" />
          )}
        </p>
        {hint !== null && <p className={styles.hint}>{hint}</p>}
        {startRequest.isError && (
          <p className={styles.hint}>The sync request failed.</p>
        )}
      </div>
      {progress !== null && <p className={styles.progress}>{progress}</p>}
      {status.state !== "not_found" && (
        <Button
          className={styles.button}
          appearance="secondary"
          size="sm"
          onClick={handleSyncClick}
          aria-disabled={isBusy ? "true" : undefined}
        >
          <span className={styles.buttonLabel}>
            {syncButtonLabel({ status, result: startRequest.data, isBusy })}
          </span>
        </Button>
      )}
    </Surface>
  );
}
