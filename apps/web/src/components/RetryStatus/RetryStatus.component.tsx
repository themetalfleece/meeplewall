"use client";

import { RETRYING_TEXT } from "./RetryStatus.constants";
import { RetryRunContext, useRetryStatus } from "./RetryStatus.hooks";
import styles from "./RetryStatus.module.css";
import type { RetryStatusProps } from "./RetryStatus.types";

/**
 * The one polite live region for an error page's retry, above every error boundary, so it keeps
 * saying "Trying again…" while the boundary swaps the error page for the segment fetched again,
 * and clears once that segment's content, or a new error, shows, a second after the press at
 * the soonest and ten at the latest.
 */
export function RetryStatus({ children }: RetryStatusProps) {
  const run = useRetryStatus();

  return (
    <RetryRunContext value={run}>
      {children}
      <p className={styles.status} role="status">
        {run.isRetrying ? RETRYING_TEXT : ""}
      </p>
    </RetryRunContext>
  );
}
