import { asc, eq } from "drizzle-orm";
import type { DatabaseExecutor } from "../database.ts";
import { boxEstimateRuns } from "../schema/box-estimate-runs.ts";
import { boxSizeRevalidations } from "../schema/box-size-revalidations.ts";

/** Whether a recompute of the box size estimates wrote every size under this version of the table. */
export async function hasBoxEstimateRun(
  database: DatabaseExecutor,
  { version }: { version: number }
): Promise<boolean> {
  const [run] = await database
    .select({ version: boxEstimateRuns.version })
    .from(boxEstimateRuns)
    .where(eq(boxEstimateRuns.version, version));

  return run !== undefined;
}

/** Records that a recompute wrote every size under this version of the table. Safe to repeat. */
export async function recordBoxEstimateRun(
  database: DatabaseExecutor,
  { version }: { version: number }
): Promise<void> {
  await database
    .insert(boxEstimateRuns)
    .values({ version })
    .onConflictDoNothing();
}

/** Marks games whose recomputed size still needs their pages re-rendered. Safe to repeat. */
export async function addBoxSizeRevalidations(
  database: DatabaseExecutor,
  { bggGameIds }: { bggGameIds: number[] }
): Promise<void> {
  if (bggGameIds.length === 0) {
    return;
  }
  await database
    .insert(boxSizeRevalidations)
    .values(bggGameIds.map((bggGameId) => ({ bggGameId })))
    .onConflictDoNothing();
}

/** The first `limit` games whose recomputed size still needs their pages re-rendered, in id order. */
export async function listBoxSizeRevalidations(
  database: DatabaseExecutor,
  { limit }: { limit: number }
): Promise<number[]> {
  const rows = await database
    .select({ bggGameId: boxSizeRevalidations.bggGameId })
    .from(boxSizeRevalidations)
    .orderBy(asc(boxSizeRevalidations.bggGameId))
    .limit(limit);

  return rows.map((row) => row.bggGameId);
}

/** Whether any game's recomputed size still needs its pages re-rendered. */
export async function hasBoxSizeRevalidations(
  database: DatabaseExecutor
): Promise<boolean> {
  const [row] = await database
    .select({ bggGameId: boxSizeRevalidations.bggGameId })
    .from(boxSizeRevalidations)
    .limit(1);

  return row !== undefined;
}

/** Clears a game whose pages were re-rendered. */
export async function removeBoxSizeRevalidation(
  database: DatabaseExecutor,
  { bggGameId }: { bggGameId: number }
): Promise<void> {
  await database
    .delete(boxSizeRevalidations)
    .where(eq(boxSizeRevalidations.bggGameId, bggGameId));
}
