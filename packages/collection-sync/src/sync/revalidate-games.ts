import { describeJobError } from "@meeplewall/jobs/runner";

type LogFields = Record<string, string | number | boolean | null>;

/**
 * Tells apps/web to re-render the pages that show a game. Rejects when the web refuses or fails;
 * when it gives no answer in time, the rejection's `reason` is `"timeout"`.
 */
export type RevalidateGame = (options: { bggGameId: number }) => Promise<void>;

/**
 * How long a process skips revalidation after the web failed a batch, by timing out any request
 * or failing every one of a group of more than one, so a sync with the web down or slow does not
 * wait out a timeout for each batch it stores.
 */
export const REVALIDATION_PAUSE_MILLISECONDS = 60_000;

/**
 * How long one job spends on re-renders before it leaves the rest. A web that answers each request
 * just inside its timeout never looks down, and would otherwise hold the sync worker's only job
 * slot for a timeout per group. Checked before each group, so a job can run one timeout past it.
 */
export const REVALIDATION_BUDGET_MILLISECONDS = 5_000;

/** How many revalidations run at once. */
const REVALIDATE_CONCURRENCY = 8;

export interface RevalidationResult {
  revalidated: number;
  /** Every request that failed, the timed out ones included. */
  failed: number;
  /** Of the failed, those the web gave no answer to in time. */
  timedOut: number;
  /**
   * Left out after a group had a timeout or, holding more than one request, failed whole, since
   * the web is then slow or down, after the time budget ran out, or after `abortSignal` aborted.
   */
  skipped: number;
  /**
   * Whether a group had a timeout or, holding more than one request, failed whole, so the web is
   * taken to be slow or down. True even when that group was the last and nothing was left to skip.
   */
  stopped: boolean;
}

/** How one revalidate request ended. */
type RevalidateOutcome =
  | { kind: "revalidated" }
  | { kind: "failed"; error: unknown }
  | { kind: "timed_out"; error: unknown };

/** True for a rejection whose `reason` is `"timeout"`, as `RevalidateGame` reports one. */
function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error && "reason" in error && error.reason === "timeout"
  );
}

function toOutcome(settled: PromiseSettledResult<void>): RevalidateOutcome {
  if (settled.status === "fulfilled") {
    return { kind: "revalidated" };
  }
  if (isTimeout(settled.reason)) {
    return { kind: "timed_out", error: settled.reason };
  }

  return { kind: "failed", error: settled.reason };
}

/**
 * True when the web is taken to be slow or down: a request timed out, or a group of more than one
 * had none succeed. A single failed request is no sign of that, since one transient error would
 * otherwise pause revalidation for every batch of one game.
 */
function stopsTheRest(outcomes: RevalidateOutcome[]): boolean {
  if (outcomes.some((outcome) => outcome.kind === "timed_out")) {
    return true;
  }

  return (
    outcomes.length > 1 &&
    outcomes.every((outcome) => outcome.kind !== "revalidated")
  );
}

/**
 * Asks apps/web to re-render each game's pages, a few at a time. The games are already stored, so
 * a failure only delays the re-render until the page's cache expires: it is logged once, as a
 * warning, and never thrown. When a request of a group times out, or every request of a group of
 * more than one fails, the web is taken to be slow or down and the rest are skipped, so a recompute of thousands of
 * games does not wait out thousands of timeouts. The groups not yet sent are skipped too once
 * `REVALIDATION_BUDGET_MILLISECONDS` have passed on `now`, so a slow web bounds the job, and once
 * `abortSignal` aborts, so a stopping worker does not wait for them. The first group is always sent
 * unless the signal has aborted, so a caller that asks again for the rest gets through them. A skip
 * with no failure is logged as a warning of its own.
 */
export async function revalidateGames({
  bggIds,
  revalidate,
  logger,
  abortSignal,
  now = () => new Date(),
}: {
  bggIds: number[];
  revalidate: RevalidateGame;
  logger: { warn(message: string, fields: LogFields): void };
  abortSignal?: AbortSignal | undefined;
  /** The current time. Tests pass a fixed clock. */
  now?: (() => Date) | undefined;
}): Promise<RevalidationResult> {
  const result: RevalidationResult = {
    revalidated: 0,
    failed: 0,
    timedOut: 0,
    skipped: 0,
    stopped: false,
  };
  let firstError: string | null = null;
  const startedAt = now().getTime();

  for (let start = 0; start < bggIds.length; start += REVALIDATE_CONCURRENCY) {
    const isOutOfTime =
      start > 0 &&
      now().getTime() - startedAt >= REVALIDATION_BUDGET_MILLISECONDS;
    if (abortSignal?.aborted === true || isOutOfTime) {
      result.skipped = bggIds.length - start;
      break;
    }
    const group = bggIds.slice(start, start + REVALIDATE_CONCURRENCY);
    const settled = await Promise.allSettled(
      group.map((bggGameId) => revalidate({ bggGameId }))
    );
    const outcomes = settled.map(toOutcome);
    for (const outcome of outcomes) {
      if (outcome.kind === "revalidated") {
        result.revalidated += 1;
        continue;
      }
      result.failed += 1;
      if (outcome.kind === "timed_out") {
        result.timedOut += 1;
      }
      firstError ??= describeJobError(outcome.error);
    }
    if (stopsTheRest(outcomes)) {
      result.skipped = bggIds.length - start - group.length;
      result.stopped = true;
      break;
    }
  }

  if (result.failed > 0) {
    logger.warn("Revalidating the game pages failed", {
      failed: result.failed,
      timedOut: result.timedOut,
      skipped: result.skipped,
      error: firstError,
    });
  } else if (result.skipped > 0) {
    logger.warn("Revalidating the game pages stopped before the last", {
      revalidated: result.revalidated,
      skipped: result.skipped,
    });
  }

  return result;
}
