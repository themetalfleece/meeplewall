import { readFile } from "node:fs/promises";
import path from "node:path";
import { upsertCollection } from "@meeplewall/db/repositories/collections";
import { recordIpSyncRequest } from "@meeplewall/db/repositories/ip-sync-requests";
import { findUser } from "@meeplewall/db/repositories/users";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { listQueuedJobs } from "@meeplewall/jobs/queue";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { SYNC_REQUEST_LOCK_KEY } from "../requests/caps.ts";
import { requestCollectionSync } from "../requests/request-sync.ts";
import { COLLECTION_JOB } from "../sync/jobs.ts";

// Runs the SQL block of docs/ops/removal.md as an operator would, so the runbook cannot drift from
// the schema.

const serverUrl = await resolveTestServerUrl();

const RUNBOOK = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "..",
  "docs",
  "ops",
  "removal.md"
);

/** The runbook's SQL block, with psql's `:'username'` filled in as a quoted literal, as psql does. */
async function removalSql(username: string): Promise<string> {
  const runbook = await readFile(RUNBOOK, "utf8");
  const block = /```sql\n([\s\S]*?)```/.exec(runbook)?.[1];
  if (block === undefined) {
    throw new Error("docs/ops/removal.md has no sql block");
  }
  const literal = `'${username.replaceAll("'", "''")}'`;

  return block
    .split("\n")
    .filter((line) => !line.startsWith("\\"))
    .join("\n")
    .replaceAll(":'username'", literal);
}

describe.skipIf(serverUrl === undefined)("the removal runbook", () => {
  const database = useTestDatabase(serverUrl);

  it("takes the sync request lock", async () => {
    expect(await removalSql("alice")).toContain(
      `pg_advisory_xact_lock(${SYNC_REQUEST_LOCK_KEY})`
    );
  });

  it("deletes the stored copy, the name's IP rows and its waiting job at once, and the name is never synced again", async () => {
    await upsertCollection(database(), {
      username: "Alice",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [],
    });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "alice" });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "bob" });
    await database().execute(
      sql`update user_collections set fetched_at = now() - interval '2 days'`
    );
    expect(
      (
        await requestCollectionSync(database(), {
          username: "alice",
          source: "api",
          requester: { verified: true, ipHash: "b" },
        })
      ).kind
    ).toBe("started");

    await database().$client.query(await removalSql("ALICE"));

    expect(await findUser(database(), { username: "alice" })).toBeUndefined();
    const ipRows = await database().execute(
      sql`select username from ip_sync_requests`
    );
    expect(ipRows.rows).toEqual([{ username: "bob" }]);
    expect(
      await listQueuedJobs(database(), { task: COLLECTION_JOB.name })
    ).toEqual([]);
    expect(
      await requestCollectionSync(database(), {
        username: "Alice",
        source: "user",
        requester: { verified: true, ipHash: "b" },
      })
    ).toEqual({ kind: "unknown" });
  });

  it("deletes a spent collection job that still names the user, even one a later sync left without its key", async () => {
    await database().execute(sql`
      select graphile_worker.add_job(
        'collection',
        json_build_object('username', 'Alice', 'syncId', gen_random_uuid()),
        max_attempts => 1
      )
    `);
    await database().execute(sql`
      update graphile_worker._private_jobs set attempts = max_attempts, key = null
    `);
    await database().execute(sql`
      select graphile_worker.add_job(
        'collection',
        json_build_object('username', 'bob', 'syncId', gen_random_uuid()),
        job_key => 'collection:bob'
      )
    `);

    await database().$client.query(await removalSql("alice"));

    const left = await database().execute(
      sql`select payload->>'username' as username from graphile_worker._private_jobs`
    );
    expect(left.rows).toEqual([{ username: "bob" }]);
  });
});
