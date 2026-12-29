import type { DatabaseExecutor } from "@meeplewall/db/database";
import {
  addBoxSizeRevalidations,
  hasBoxEstimateRun,
  hasBoxSizeRevalidations,
  listBoxSizeRevalidations,
  recordBoxEstimateRun,
  removeBoxSizeRevalidation,
} from "@meeplewall/db/repositories/box-estimate-runs";
import {
  applyRecomputedSizes,
  type GameSizeBasis,
  listGamesForSizeRecompute,
  type RecomputedSize,
} from "@meeplewall/db/repositories/games";
import {
  defineJob,
  enqueueJob,
  JOB_PRIORITY,
  type JobKeyMode,
} from "@meeplewall/jobs/queue";
import { z } from "zod";
import {
  type RevalidateGame,
  type RevalidationResult,
  revalidateGames,
} from "../sync/revalidate-games.ts";
import { BOX_ESTIMATE_VERSION, estimateBoxSize } from "./box-estimate.ts";

type LogFields = Record<string, string | number | boolean | null>;

/**
 * Recomputes the stored box sizes the estimate table decides, from stored data only: it makes no
 * BGG request. Queued by the sync worker on start whenever the table's version has not run yet or
 * a game it changed still waits for its pages to be re-rendered. An attempt that could not
 * re-render every such page throws, so it is retried with graphile-worker's backoff, and the
 * retry re-renders only those: 8 attempts span about 29 minutes, enough for the web to come back
 * after a deploy that restarted both. Once they are spent the games still wait, so the next start
 * queues the recompute again.
 */
export const RECOMPUTE_BOX_SIZES_JOB = defineJob({
  name: "recompute-box-sizes",
  payload: z.object({}),
  maxAttempts: 8,
});

/** How many games one read and one update of the recompute cover. */
export const RECOMPUTE_BATCH_SIZE = 500;

/**
 * How many marked games one attempt re-renders. The sync worker runs one job at a time, so a web
 * that answers in time would otherwise hold every user's sync until thousands of re-renders were
 * done; past this many the attempt queues a new job for the rest, and the syncs
 * waiting ahead of it run first.
 */
export const RECOMPUTE_REVALIDATIONS_PER_ATTEMPT = 200;

/**
 * Whether the recompute has work left: the current estimate table's sizes are not all written,
 * or a game whose size it changed still waits for its pages to be re-rendered.
 */
async function isBoxSizeRecomputeDue(
  database: DatabaseExecutor
): Promise<boolean> {
  if (!(await hasBoxEstimateRun(database, { version: BOX_ESTIMATE_VERSION }))) {
    return true;
  }

  return hasBoxSizeRevalidations(database);
}

/**
 * Queues the recompute, due at `runAt`, while it has work left (`isBoxSizeRecomputeDue`). Its fixed
 * key merges a second enqueue, from a restart before it ran, into the waiting job, which takes the
 * later `runAt`. The sync worker passes a time past the grace a worker that lost the lock has to
 * finish its job: a size or a mark that worker still writes is then read, not missed.
 *
 * @returns Whether it was queued.
 */
export async function enqueueBoxSizeRecomputeIfDue(
  database: DatabaseExecutor,
  { runAt }: { runAt: Date }
): Promise<boolean> {
  if (!(await isBoxSizeRecomputeDue(database))) {
    return false;
  }
  await enqueueBoxSizeRecompute(database, {
    runAt,
    jobKeyMode: "replace",
  });

  return true;
}

/**
 * Queues the recompute under its fixed key, due now unless `runAt` says later. Queued from inside a running recompute, it adds a new
 * job behind the jobs already waiting, since the running one's key is cleared.
 */
async function enqueueBoxSizeRecompute(
  database: DatabaseExecutor,
  { runAt, jobKeyMode }: { runAt?: Date; jobKeyMode: JobKeyMode }
): Promise<void> {
  await enqueueJob(database, {
    job: RECOMPUTE_BOX_SIZES_JOB,
    payload: {},
    jobKey: RECOMPUTE_BOX_SIZES_JOB.name,
    priority: JOB_PRIORITY.staleRefetch,
    runAt,
    jobKeyMode,
  });
}

/**
 * The size a game should hold. A game whose source was never set and that holds a size was
 * measured from BGG's editions before sources were stored, so it keeps its size and is marked
 * measured. Every other game gets the current estimate.
 */
function recomputedSizeOf(game: GameSizeBasis): RecomputedSize {
  const basis = {
    id: game.id,
    categories: game.categories,
    weight: game.weight,
    readSource: game.boxSizeSource,
  };
  if (
    game.boxSizeSource === null &&
    game.boxWidthMm !== null &&
    game.boxHeightMm !== null &&
    game.boxDepthMm !== null
  ) {
    return {
      ...basis,
      widthMm: game.boxWidthMm,
      heightMm: game.boxHeightMm,
      depthMm: game.boxDepthMm,
      source: "measured",
    };
  }
  const estimate = estimateBoxSize({
    categories: game.categories,
    weight: game.weight,
  });

  return { ...basis, ...estimate, source: "estimated" };
}

/**
 * Whether the page shows the game differently after the recompute: another size, or the estimated
 * note appearing or going. A size stored before sources that is only marked measured is not.
 */
function changesView({
  game,
  size,
}: {
  game: GameSizeBasis;
  size: RecomputedSize;
}): boolean {
  if (
    game.boxWidthMm !== size.widthMm ||
    game.boxHeightMm !== size.heightMm ||
    game.boxDepthMm !== size.depthMm
  ) {
    return true;
  }

  return (game.boxSizeSource === "estimated") !== (size.source === "estimated");
}

export interface BoxSizeRecomputeResult extends RevalidationResult {
  /** Games whose size or size source changed. */
  changed: number;
}

/**
 * Whether the worker is stopping. A function, so TypeScript does not carry a narrowing of
 * `aborted` from one check to the next, as it would for the property, which changes meanwhile.
 */
function isAborted(abortSignal: AbortSignal | undefined): boolean {
  return abortSignal?.aborted === true;
}

/** The result of an attempt that re-rendered nothing. */
function withoutRevalidation(changed: number): BoxSizeRecomputeResult {
  return {
    changed,
    revalidated: 0,
    failed: 0,
    timedOut: 0,
    skipped: 0,
    stopped: false,
  };
}

/**
 * Fills the size source of every game that has none, and rewrites every estimated size with the
 * current table, a batch at a time, each in one conditional update that leaves a hand-set or
 * measured size alone (`applyRecomputedSizes`). Once the table's version is recorded it reads
 * only the games with no size source, such as one handed back to BGG, since every estimated size
 * was already written under that table. Each batch marks the games whose page it changed
 * in `box_size_revalidations` in the same transaction, so a crash after the write still leaves
 * them marked. Once every batch is written it records the table's version, then re-renders the
 * first `revalidationsPerAttempt` marked games and clears each one the web re-rendered. Safe to
 * repeat: a second run changes nothing and re-renders only what is still marked.
 *
 * When more games are marked than one attempt re-renders, or a slow web used up the re-renders'
 * time budget (`REVALIDATION_BUDGET_MILLISECONDS`), it queues the recompute again and returns, so
 * the syncs queued meanwhile run before the rest. When any re-render failed, it logs a warning and
 * throws, so the job's retry re-renders the games still marked once the web answers. A re-render that times out skips the rest (`revalidateGames`), so a slow web
 * bounds the job instead of holding the worker's only job slot for a timeout per group. A size
 * only marked measured is never re-rendered, since the page shows it the same.
 *
 * Once `abortSignal` aborts, it queues the recompute again and returns before the next batch or
 * the next group of re-renders, leaving the version unrecorded or the rest marked, so a stopping
 * worker is not held and the next start picks the work up.
 * `now`, `batchSize` and `revalidationsPerAttempt` are for tests.
 */
export async function runBoxSizeRecompute(
  database: DatabaseExecutor,
  {
    revalidate,
    logger,
    abortSignal,
    now,
    batchSize = RECOMPUTE_BATCH_SIZE,
    revalidationsPerAttempt = RECOMPUTE_REVALIDATIONS_PER_ATTEMPT,
  }: {
    revalidate: RevalidateGame;
    logger: {
      info(message: string, fields: LogFields): void;
      warn(message: string, fields: LogFields): void;
    };
    abortSignal?: AbortSignal | undefined;
    now?: (() => Date) | undefined;
    batchSize?: number | undefined;
    revalidationsPerAttempt?: number | undefined;
  }
): Promise<BoxSizeRecomputeResult> {
  // A stopped or capped attempt queues a new job for the rest and succeeds, spending no attempt.
  async function queueAgain({
    reason,
    result,
  }: {
    reason: string;
    result: BoxSizeRecomputeResult;
  }): Promise<BoxSizeRecomputeResult> {
    await enqueueBoxSizeRecompute(database, {
      jobKeyMode: "preserve_run_at",
    });
    logger.info(reason, { version: BOX_ESTIMATE_VERSION, ...result });

    return result;
  }

  // Once the table's version is recorded every estimated size is current, so only an unsourced
  // game, as a hand-back leaves one, needs a size; a retry then goes straight to the re-renders.
  const unsourcedOnly = await hasBoxEstimateRun(database, {
    version: BOX_ESTIMATE_VERSION,
  });
  let changed = 0;
  let afterId = 0;
  for (;;) {
    if (isAborted(abortSignal)) {
      return queueAgain({
        reason: "Box size recompute stopped with the worker",
        result: withoutRevalidation(changed),
      });
    }
    const games = await listGamesForSizeRecompute(database, {
      afterId,
      limit: batchSize,
      unsourcedOnly,
    });
    const last = games.at(-1);
    if (last === undefined) {
      break;
    }
    const sizes = games.map((game) => ({ game, size: recomputedSizeOf(game) }));
    changed += await database.transaction(async (transaction) => {
      const writtenIds = new Set(
        await applyRecomputedSizes(transaction, {
          sizes: sizes.map(({ size }) => size),
          version: BOX_ESTIMATE_VERSION,
        })
      );
      await addBoxSizeRevalidations(transaction, {
        bggGameIds: sizes
          .filter(
            ({ game, size }) =>
              writtenIds.has(game.id) && changesView({ game, size })
          )
          .map(({ game }) => game.id),
      });

      return writtenIds.size;
    });
    afterId = last.id;
  }
  await recordBoxEstimateRun(database, { version: BOX_ESTIMATE_VERSION });

  // One more than the attempt re-renders, which tells whether any is left after it.
  const marked = await listBoxSizeRevalidations(database, {
    limit: revalidationsPerAttempt + 1,
  });
  const revalidation = await revalidateGames({
    bggIds: marked.slice(0, revalidationsPerAttempt),
    // Each game is cleared as soon as its page is re-rendered, so a crash midway keeps the rest.
    revalidate: async ({ bggGameId }) => {
      await revalidate({ bggGameId });
      await removeBoxSizeRevalidation(database, { bggGameId });
    },
    logger,
    abortSignal,
    now,
  });
  const result = { changed, ...revalidation };
  if (isAborted(abortSignal)) {
    return queueAgain({
      reason: "Box size recompute stopped with the worker",
      result,
    });
  }
  if (revalidation.failed > 0) {
    logger.warn("Box size recompute left game pages stale", {
      version: BOX_ESTIMATE_VERSION,
      ...result,
    });
    throw new Error(
      `The box size recompute could not re-render ${revalidation.failed + revalidation.skipped} game pages`
    );
  }
  if (revalidation.skipped > 0 || marked.length > revalidationsPerAttempt) {
    return queueAgain({
      reason: "Box size recompute queued again for the rest",
      result,
    });
  }
  logger.info("Box sizes recomputed", {
    version: BOX_ESTIMATE_VERSION,
    ...result,
  });

  return result;
}
