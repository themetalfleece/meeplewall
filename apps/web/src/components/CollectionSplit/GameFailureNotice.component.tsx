"use client";

import { useId } from "react";
import { Button } from "@meeplewall/ui/molecules/Button";
import { PANE_ERROR_TITLE } from "@/components/ErrorPage/ErrorPage.constants";
import styles from "@/components/ErrorPage/ErrorPage.module.css";
import { RETRYING_TEXT } from "@/components/RetryStatus/RetryStatus.constants";
import { FAILURE_TEXTS } from "./CollectionSplit.data";
import { useGameFailureNotice } from "./CollectionSplit.hooks";
import type { GameFailureNoticeProps } from "./CollectionSplit.types";

/**
 * What the pane shows for a game whose request failed, looking as the pane's error page does:
 * why, "Try again", which sends the held request again, and "Close", which gives the game up as
 * Escape does. The split's status line says the same, so nothing here is a live region.
 */
export function GameFailureNotice({
  failure,
  isAlone,
}: GameFailureNoticeProps) {
  const titleId = useId();
  const { headingRef, handleRetry, handleClose } = useGameFailureNotice();

  return (
    <section
      className={styles.region}
      aria-labelledby={titleId}
      // `FAILURE_ATTRIBUTE`, which says focus goes with the notice.
      data-game-failure=""
    >
      <h2
        ref={headingRef}
        id={titleId}
        className={styles.title}
        tabIndex={-1}
        // `PANE_TITLE_ATTRIBUTE`, which a collection's pane brings into view as it opens.
        data-pane-title={isAlone ? "" : undefined}
      >
        {PANE_ERROR_TITLE}
      </h2>
      <p className={styles.text}>{FAILURE_TEXTS[failure.reason]}</p>
      <div className={styles.actions}>
        <Button
          onClick={handleRetry}
          aria-disabled={failure.isRetrying ? "true" : undefined}
        >
          Try again
        </Button>
        <Button appearance="secondary" onClick={handleClose}>
          Close
        </Button>
      </div>
      <p className={styles.status}>{failure.isRetrying ? RETRYING_TEXT : ""}</p>
    </section>
  );
}
