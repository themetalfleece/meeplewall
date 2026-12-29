import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { RETRYING_MAX_MS, RETRYING_MIN_MS } from "./RetryStatus.constants";
import type { RetryRun } from "./RetryStatus.types";

/** The retry an error page starts, held above the boundary, so it outlives the error page. */
export const RetryRunContext = createContext<RetryRun | null>(null);

/**
 * The retry run `RetryStatus` holds. It runs from the press until the retried content shows, or
 * a new error does, and for `RETRYING_MIN_MS` at least. The content shows once the error page
 * that started the retry has gone and the page's `main` holds no skeleton still marked
 * `aria-busy`. With neither, it ends `RETRYING_MAX_MS` after the press.
 */
export function useRetryStatus(): RetryRun {
  const [isRetrying, setIsRetrying] = useState(false);
  const [, startTransition] = useTransition();
  // When the running retry started, or null with none running.
  const startedAtRef = useRef<number | null>(null);
  // Whether the error page that started the running retry has gone.
  const hasLeftRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);
  const capTimerRef = useRef<number | null>(null);

  function settle() {
    const startedAt = startedAtRef.current;
    if (startedAt === null) {
      return;
    }
    startedAtRef.current = null;
    clearTimer(capTimerRef);
    const wait = startedAt + RETRYING_MIN_MS - performance.now();
    if (wait <= 0) {
      setIsRetrying(false);
      return;
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setIsRetrying(false);
    }, wait);
  }

  function settleIfShown() {
    if (hasLeftRef.current && isRetriedContentShown()) {
      settle();
    }
  }

  function start(retry: () => void) {
    clearTimer(settleTimerRef);
    clearTimer(capTimerRef);
    startedAtRef.current = performance.now();
    capTimerRef.current = window.setTimeout(settle, RETRYING_MAX_MS);
    hasLeftRef.current = false;
    setIsRetrying(true);
    startTransition(() => {
      retry();
    });
  }

  function leave() {
    hasLeftRef.current = true;
    settleIfShown();
  }

  // The retried content streams in after the error page goes, so each change to the page is a
  // chance it has shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs it reads hold the running retry.
  useEffect(() => {
    if (!isRetrying) {
      return;
    }
    const observer = new MutationObserver(settleIfShown);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-busy"],
    });

    return () => {
      observer.disconnect();
    };
  }, [isRetrying]);

  useEffect(
    () => () => {
      clearTimer(settleTimerRef);
      clearTimer(capTimerRef);
    },
    []
  );

  return { isRetrying, start, leave, settle };
}

/** The retry run of the nearest `RetryStatus`, which an error page must sit under. */
export function useRetryRun(): RetryRun {
  const run = use(RetryRunContext);
  if (run === null) {
    throw new Error("An error page must sit under RetryStatus");
  }

  return run;
}

/** Whether the page's `main` is shown with nothing in it still marked busy. */
function isRetriedContentShown(): boolean {
  const main = document.getElementById(MAIN_CONTENT_ID);

  return main !== null && main.querySelector('[aria-busy="true"]') === null;
}

function clearTimer(timerRef: { current: number | null }): void {
  if (timerRef.current !== null) {
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}
