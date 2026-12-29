import { integer, pgTable } from "drizzle-orm/pg-core";
import { timestampDefaultNow } from "./timestamps.ts";

/**
 * Each version of the box size estimate table whose recompute wrote every size, so the sync
 * worker queues the recompute again for its sizes only when the table changes. The pages it still
 * has to re-render wait in `box_size_revalidations`.
 */
export const boxEstimateRuns = pgTable("box_estimate_runs", {
  version: integer("version").primaryKey(),
  finishedAt: timestampDefaultNow("finished_at"),
});
