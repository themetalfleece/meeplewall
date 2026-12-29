import type { ReactNode } from "react";

export interface RetryStatusProps {
  children: ReactNode;
}

/** The retry that the live region above every error boundary speaks for. */
export interface RetryRun {
  /**
   * Whether a retry is running: from the press until what it fetched, or a new error, shows, for
   * `RETRYING_MAX_MS` at most.
   */
  isRetrying: boolean;
  /** Runs `retry` in a transition and starts the line. */
  start: (retry: () => void) => void;
  /** Says the error page that started the retry has gone, so the retried content may show. */
  leave: () => void;
  /** Ends the retry: a new error shows. The line holds until `RETRYING_MIN_MS` have passed. */
  settle: () => void;
}
