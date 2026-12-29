"use client";

import { useId } from "react";
import { Button } from "@meeplewall/ui/molecules/Button";
import { RETRYING_TEXT } from "@/components/RetryStatus/RetryStatus.constants";
import { ErrorFrame } from "./ErrorFrame.component";
import { useErrorPage } from "./ErrorPage.hooks";
import styles from "./ErrorPage.module.css";
import type { ErrorPageProps } from "./ErrorPage.types";

/**
 * What a boundary shows for a segment that failed to render: what happened, "Try again", which
 * fetches the segment again and shows so while it does (`RetryStatus`, above the boundary, says
 * it), and the way on. It carries its own
 * `noindex`, since a boundary exports no metadata.
 */
export function ErrorPage({
  error,
  retry,
  frame,
  segment,
  title,
  text,
  link,
}: ErrorPageProps) {
  const titleId = useId();
  const { headingRef, isPending, handleRetry } = useErrorPage({
    error,
    retry,
    frame,
    segment,
  });

  return (
    <ErrorFrame frame={frame} titleId={titleId}>
      <meta name="robots" content="noindex" />
      <h1
        ref={headingRef}
        id={titleId}
        className={styles.title}
        tabIndex={-1}
        // `PANE_TITLE_ATTRIBUTE`, which a collection's pane brings into view as it opens.
        data-pane-title={frame === "pane" ? "" : undefined}
      >
        {title}
      </h1>
      {text !== undefined && <p className={styles.text}>{text}</p>}
      <div className={styles.actions}>
        <Button
          onClick={handleRetry}
          aria-disabled={isPending ? "true" : undefined}
        >
          Try again
        </Button>
        {link}
      </div>
      {/* Not a live region: the error page goes while the retry runs, so `RetryStatus` says it. */}
      <p className={styles.status}>{isPending ? RETRYING_TEXT : ""}</p>
    </ErrorFrame>
  );
}
