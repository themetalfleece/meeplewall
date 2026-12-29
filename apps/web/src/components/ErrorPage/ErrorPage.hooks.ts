import { type RefObject, use, useEffect, useRef } from "react";
import {
  GameOpeningContext,
  isTitleFocusDue,
} from "@/components/CollectionSplit/CollectionSplit.hooks";
import type { GameOpening } from "@/components/CollectionSplit/GameOpening";
import { PANE_ATTRIBUTE } from "@/components/GameSheet/GameSheet.constants";
import { useRetryRun } from "@/components/RetryStatus/RetryStatus.hooks";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { logError } from "@/lib/errors/logger.client";
import { readDigest } from "./ErrorPage.data";
import type { ErrorPageProps } from "./ErrorPage.types";

/**
 * The error page's behaviour: focus moves to its heading when it shows, and again for each new
 * `error`, which a retry that fails again hands over; in a collection's pane, only as a game's
 * arrival would take it (`isTitleFocusDue`), a failed retry counting as an opening from the pane,
 * and without scrolling; each error is logged once, with its digest and `segment`; and
 * `handleRetry` starts `retry` through the run `RetryStatus` holds above the boundary, which
 * `isPending` tracks until the retried content or a new error shows, ignoring a press while one
 * is still running. In a collection's pane a retry moves focus, without scrolling, to the
 * layout's `main`, which the boundary's re-render keeps; on a page, whose `main` the error page
 * is, focus stays on Try again and moves once, to the new page's `main`, when the error page
 * goes.
 */
export function useErrorPage({
  error,
  retry,
  frame,
  segment,
}: {
  error: unknown;
  retry: () => void;
  frame: ErrorPageProps["frame"];
  segment: string;
}): {
  headingRef: RefObject<HTMLHeadingElement | null>;
  isPending: boolean;
  handleRetry: () => void;
} {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const opening = use(GameOpeningContext);
  // The error the page first showed: any other is a retry that failed again.
  const firstErrorRef = useRef<{ error: unknown } | null>(null);
  // The error logged last, so Strict Mode's second run of the effect does not log it again.
  const loggedRef = useRef<{ error: unknown } | null>(null);
  const retryRun = useRetryRun();
  // Whether this error page started the retry running, so its unmount hands focus on.
  const isRetryingRef = useRef(false);

  // Each new error moves focus back to the heading.
  useEffect(() => {
    const heading = headingRef.current;
    if (heading === null) {
      return;
    }
    if (frame === "page") {
      heading.focus();
      return;
    }
    if (firstErrorRef.current === null) {
      firstErrorRef.current = { error };
    }
    const pane = heading.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`);
    if (
      pane === null ||
      isPaneFocusDue({
        pane,
        opening,
        isRetryFailure: firstErrorRef.current.error !== error,
      })
    ) {
      heading.focus({ preventScroll: true });
    }
  }, [error, frame, opening]);

  // A new error, on this page or on the one a failed retry brought in, ends the retry.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new error ends the retry.
  useEffect(() => {
    isRetryingRef.current = false;
    retryRun.settle();
  }, [error]);

  // The boundary swapping this page for the segment fetched again drops focus to the page, so it
  // moves to the `main` the swap brought in, and the retry waits for that `main`'s content.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the unmount reads the run.
  useEffect(
    () => () => {
      if (!isRetryingRef.current) {
        return;
      }
      const focused = document.activeElement;
      if (focused === null || focused === document.body) {
        focusMainContent();
      }
      retryRun.leave();
    },
    []
  );

  useEffect(() => {
    if (loggedRef.current !== null && loggedRef.current.error === error) {
      return;
    }
    loggedRef.current = { error };
    logError({
      message: "Page failed to render",
      error,
      fields: { segment, digest: readDigest(error) },
    });
  }, [error, segment]);

  function handleRetry() {
    if (retryRun.isRetrying) {
      return;
    }
    isRetryingRef.current = true;
    retryRun.start(retry);
    // The page's own `main` goes with the error page, so focus waits on Try again for the new one.
    if (frame === "pane") {
      focusMainContent();
    }
  }

  return { headingRef, isPending: retryRun.isRetrying, handleRetry };
}

/** Focuses the page's `main` without scrolling, if the page has one. */
function focusMainContent(): void {
  document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
}

/**
 * Whether the pane's heading takes focus, by the rule a game's arrival follows: after `opening`
 * for the first error, and as an opening from the pane for a retry that failed again.
 */
function isPaneFocusDue({
  pane,
  opening,
  isRetryFailure,
}: {
  pane: HTMLElement;
  opening: GameOpening;
  isRetryFailure: boolean;
}): boolean {
  const focused = document.activeElement;
  if (isRetryFailure) {
    return isTitleFocusDue({ focused, pane, source: "pane", openedFrom: null });
  }

  return isTitleFocusDue({
    focused,
    pane,
    source: opening.source,
    openedFrom: opening.focused,
  });
}
