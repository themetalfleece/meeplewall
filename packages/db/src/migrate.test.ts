import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { closeDatabase, createDatabase } from "./database.ts";
import { migrateDatabase } from "./migrate.ts";
import { ScratchDatabase } from "./testing/test-database.ts";
import { resolveTestServerUrl, useTestDatabase } from "./testing/vitest.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("migrateDatabase", () => {
  const database = useTestDatabase(serverUrl);

  it("creates every table", async () => {
    const result = await database().$client.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' order by table_name`
    );

    expect(result.rows.map((row) => row.table_name)).toEqual([
      "bgg_game_links",
      "bgg_game_tags",
      "bgg_games",
      "bgg_tags",
      "bgg_users",
      "blocked_usernames",
      "box_estimate_runs",
      "box_size_revalidations",
      "collection_items",
      "collection_syncs",
      "image_assets",
      "ip_game_requests",
      "ip_sync_requests",
      "not_found_games",
      "not_found_usernames",
      "user_collections",
    ]);
  });

  it("installs the job queue, so a job can be added before any worker starts", async () => {
    const result = await database().$client.query<{ id: string }>(
      "select id from graphile_worker.add_job('noop', '{}'::json)"
    );

    expect(result.rows).toHaveLength(1);
  });

  it("is a no-op when every migration has already run", async () => {
    await expect(migrateDatabase(database())).resolves.toBeUndefined();
  });
});

describe.skipIf(serverUrl === undefined)(
  "migrateDatabase from two processes at once",
  () => {
    let scratch: ScratchDatabase | undefined;

    afterAll(async () => {
      await scratch?.drop();
    });

    it("applies every migration exactly once", async () => {
      if (serverUrl === undefined) {
        throw new Error(
          "The suite ran without a server; it should have been skipped"
        );
      }
      scratch = await ScratchDatabase.create({ serverUrl });
      const { connectionString } = scratch;
      const pools = [1, 2].map(() => createDatabase({ connectionString }));

      try {
        await Promise.all(pools.map((pool) => migrateDatabase(pool)));
        const applied = await pools[0]?.$client.query(
          "select hash from drizzle.__drizzle_migrations"
        );
        const files = await readdir(
          path.join(import.meta.dirname, "migrations")
        );

        expect(applied?.rowCount).toBe(
          files.filter((file) => file.endsWith(".sql")).length
        );
        const queue = await pools[0]?.$client.query(
          "select count(*)::int as total from graphile_worker.migrations"
        );
        expect(queue?.rows[0]?.total).toBeGreaterThan(0);
      } finally {
        await Promise.all(pools.map((pool) => closeDatabase(pool)));
      }
    });
  }
);

const journalSchema = z.looseObject({
  entries: z.array(z.looseObject({ tag: z.string() })),
});

/**
 * A copy of the package's migrations whose journal stops at `lastTag`, so a database can be left
 * at an earlier schema.
 */
async function copyMigrationsUpTo(lastTag: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "meeplewall-migrations-"));
  await cp(path.join(import.meta.dirname, "migrations"), folder, {
    recursive: true,
  });
  const journalPath = path.join(folder, "meta", "_journal.json");
  const journal = journalSchema.parse(
    JSON.parse(await readFile(journalPath, "utf8"))
  );
  const lastIndex = journal.entries.findIndex((entry) => entry.tag === lastTag);
  if (lastIndex === -1) {
    throw new Error(`No migration is tagged ${lastTag}`);
  }
  journal.entries = journal.entries.slice(0, lastIndex + 1);
  await writeFile(journalPath, JSON.stringify(journal));

  return folder;
}

describe.skipIf(serverUrl === undefined)(
  "migrateDatabase over a game stored with a zero side",
  () => {
    let scratch: ScratchDatabase | undefined;
    let folder: string | undefined;

    afterAll(async () => {
      await scratch?.drop();
      if (folder !== undefined) {
        await rm(folder, { recursive: true, force: true });
      }
    });

    it("clears that game's sides and keeps a measured game's", async () => {
      if (serverUrl === undefined) {
        throw new Error(
          "The suite ran without a server; it should have been skipped"
        );
      }
      scratch = await ScratchDatabase.create({ serverUrl });
      folder = await copyMigrationsUpTo("0005_sync_on_graphile_worker");
      const pool = createDatabase({
        connectionString: scratch.connectionString,
      });

      try {
        await migrate(drizzle({ client: pool.$client }), {
          migrationsFolder: folder,
        });
        await pool.$client.query(
          `insert into bgg_games (id, name, box_width_mm, box_height_mm, box_depth_mm)
           values (1, 'Flat', 290, 0, 70), (2, 'Measured', 290, 290, 70)`
        );

        await migrateDatabase(pool);

        const games = await pool.$client.query(
          `select id, box_width_mm, box_height_mm, box_depth_mm
           from bgg_games order by id`
        );
        expect(games.rows).toEqual([
          {
            id: 1,
            box_width_mm: null,
            box_height_mm: null,
            box_depth_mm: null,
          },
          { id: 2, box_width_mm: 290, box_height_mm: 290, box_depth_mm: 70 },
        ]);
      } finally {
        await closeDatabase(pool);
      }
    });
  }
);

describe.skipIf(serverUrl === undefined)(
  "migrateDatabase while another connection holds a table",
  () => {
    let scratch: ScratchDatabase | undefined;
    let folder: string | undefined;

    afterAll(async () => {
      await scratch?.drop();
      if (folder !== undefined) {
        await rm(folder, { recursive: true, force: true });
      }
    });

    it("gives up with nothing applied, and applies everything once the table is free", async () => {
      if (serverUrl === undefined) {
        throw new Error(
          "The suite ran without a server; it should have been skipped"
        );
      }
      scratch = await ScratchDatabase.create({ serverUrl });
      folder = await copyMigrationsUpTo("0005_sync_on_graphile_worker");
      const pool = createDatabase({
        connectionString: scratch.connectionString,
      });
      const countApplied = async () => {
        const applied = await pool.$client.query(
          "select hash from drizzle.__drizzle_migrations"
        );
        return applied.rowCount;
      };

      try {
        await migrate(drizzle({ client: pool.$client }), {
          migrationsFolder: folder,
        });
        const before = await countApplied();
        const holder = await pool.$client.connect();
        try {
          await holder.query("begin");
          await holder.query("lock table bgg_games in access share mode");

          await expect(
            migrateDatabase(pool, { lockTimeoutMs: 100 })
          ).rejects.toMatchObject({
            cause: { message: "canceling statement due to lock timeout" },
          });
          expect(await countApplied()).toBe(before);
          await holder.query("rollback");
        } finally {
          holder.release();
        }

        await migrateDatabase(pool);
        expect(await countApplied()).toBeGreaterThan(before ?? 0);
      } finally {
        await closeDatabase(pool);
      }
    });
  }
);
