"use client";

import { RefreshCwIcon } from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { BotCheck } from "@/components/Turnstile/Turnstile.component";
import { useIsHydrated } from "@/lib/display/hydration";
import { BOT_CHECK_ACTIONS } from "./SyncWatcher.constants";
import {
  describeProgress,
  describeStartResult,
  describeSync,
  hasSyncStopped,
  isRetryLabel,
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
 * announce. One line at rest, a phone's button showing its icon alone unless it offers a retry; the
 * icon turns from the press until the sync ends. A bot check that needs an answer shows right under
 * the line. Sends the view beacon.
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
  const label = syncButtonLabel({ status, result: startRequest.data, isBusy });
  const isStopped = hasSyncStopped({
    status,
    fetchedAt,
    isBusy,
    isAskDue: needsSync && startRequest.isIdle,
    hasStartedNothing: startRequest.isError || hint !== null,
  });

  return (
    <>
      <div className={styles.bar}>
        <div
          className={styles.status}
          role="status"
          aria-live={isHydrated ? "polite" : "off"}
          // On which the view's and the rail's stylesheets take their placeholders away.
          data-sync-stopped={isStopped ? "" : undefined}
        >
          <p className={styles.message}>
            {describeSync({ status, fetchedAt, isReaderClock: isHydrated })}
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
            <RefreshCwIcon
              className={styles.buttonIcon}
              size={16}
              aria-hidden="true"
            />
            <span
              className={styles.buttonLabel}
              data-retry={isRetryLabel(label) ? "" : undefined}
            >
              {label}
            </span>
          </Button>
        )}
      </div>
      <BotCheck actions={BOT_CHECK_ACTIONS} />
    </>
  );
}
