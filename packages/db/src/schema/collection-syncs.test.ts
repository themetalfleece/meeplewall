import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { DatabaseExecutor } from "../database.ts";
import { getLatestCollectionSync } from "../repositories/collection-syncs.ts";
import { deleteUnviewedUsers } from "../repositories/users.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";

const serverUrl = await resolveTestServerUrl();

const DAY_SECONDS = 24 * 60 * 60;
const USERS = 1_000;
const SYNCS_PER_USER = 6;

const scansSchema = z.array(z.object({ scans: z.number().int() })).length(1);

async function countLogScans(transaction: DatabaseExecutor): Promise<number> {
  const result = await transaction.execute(sql`
    select seq_scan::int as scans
    from pg_stat_xact_user_tables where relname = 'collection_syncs'
  `);
  const [row] = scansSchema.parse(result.rows);

  return row?.scans ?? 0;
}

/**
 * How many times `work` read the whole sync log. Counted before and after, since the connection
 * may still hold counts of an earlier transaction.
 */
async function logScansOf({
  transaction,
  work,
}: {
  transaction: DatabaseExecutor;
  work: () => Promise<void>;
}): Promise<number> {
  const before = await countLogScans(transaction);
  await work();

  return (await countLogScans(transaction)) - before;
}

/** Fills a sync log large enough that Postgres prefers an index over reading all of it. */
async function fillSyncLog(database: DatabaseExecutor): Promise<void> {
  await database.execute(sql`
    insert into bgg_users (bgg_username, first_seen_at)
    select 'user' || number, now() - interval '200 days'
    from generate_series(1, ${USERS}::int) as number
  `);
  await database.execute(sql`
    insert into collection_syncs (user_id, status, queued_at)
    select id, 'succeeded', now() - day * interval '1 day'
    from bgg_users, generate_series(1, ${SYNCS_PER_USER}::int) as day
  `);
  await database.execute(sql`analyze bgg_users, collection_syncs`);
}

describe.skipIf(serverUrl === undefined)("the sync log's user index", () => {
  const database = useTestDatabase(serverUrl);

  it("finds a user's latest sync without reading the whole log", async () => {
    await fillSyncLog(database());

    const scans = await database().transaction((transaction) =>
      logScansOf({
        transaction,
        work: async () => {
          const latest = await getLatestCollectionSync(transaction, {
            username: "user500",
          });
          expect(latest?.status).toBe("succeeded");
        },
      })
    );

    expect(scans).toBe(0);
  });

  it("deletes users with their log without reading the whole log for each", async () => {
    await fillSyncLog(database());

    const scans = await database().transaction((transaction) =>
      logScansOf({
        transaction,
        work: async () => {
          const deleted = await deleteUnviewedUsers(transaction, {
            unviewedForSeconds: 180 * DAY_SECONDS,
            limit: 20,
          });
          expect(deleted).toBe(20);
        },
      })
    );

    // The check for a running sync may read the log once for each of its two uses in the statement.
    expect(scans).toBeLessThanOrEqual(2);
  });
});
