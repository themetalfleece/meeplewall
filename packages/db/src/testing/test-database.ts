import { randomUUID } from "node:crypto";
import pg from "pg";
import { closeDatabase, createDatabase, type Database } from "../database.ts";
import { migrateDatabase } from "../migrate.ts";

/**
 * The compose Postgres from `docker-compose.yml`. The database suites run against it locally and
 * in CI alike; its credentials are the local stack's, not a secret.
 */
export const COMPOSE_DATABASE_URL =
  "postgres://meeplewall:meeplewall@localhost:5433/meeplewall";

/** True when a Postgres server answers at `connectionString` within 3 seconds. */
export async function canReachPostgres(
  connectionString: string
): Promise<boolean> {
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 3_000,
  });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

async function runServerStatement({
  serverUrl,
  statement,
}: {
  serverUrl: string;
  statement: string;
}): Promise<void> {
  const client = new pg.Client({ connectionString: serverUrl });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** An empty database of its own on the server at `serverUrl`, for one suite to migrate and drop. */
export class ScratchDatabase {
  /** Connects to the scratch database rather than the server's default one. */
  readonly connectionString: string;
  readonly #serverUrl: string;
  readonly #name: string;

  private constructor({
    serverUrl,
    name,
  }: { serverUrl: string; name: string }) {
    const databaseUrl = new URL(serverUrl);
    databaseUrl.pathname = `/${name}`;

    this.connectionString = databaseUrl.toString();
    this.#serverUrl = serverUrl;
    this.#name = name;
  }

  static async create({
    serverUrl,
  }: {
    serverUrl: string;
  }): Promise<ScratchDatabase> {
    const name = `meeplewall_test_${randomUUID().replaceAll("-", "")}`;
    await runServerStatement({
      serverUrl,
      statement: `create database "${name}"`,
    });

    return new ScratchDatabase({ serverUrl, name });
  }

  /** Drops the database, closing any connection still open to it. */
  async drop(): Promise<void> {
    await runServerStatement({
      serverUrl: this.#serverUrl,
      statement: `drop database if exists "${this.#name}" with (force)`,
    });
  }
}

/** A freshly migrated scratch database, job queue included, with an open pool, for one test file. */
export class TestDatabase {
  readonly database: Database;
  readonly #scratch: ScratchDatabase;

  private constructor({
    database,
    scratch,
  }: { database: Database; scratch: ScratchDatabase }) {
    this.database = database;
    this.#scratch = scratch;
  }

  static async create({
    serverUrl,
  }: {
    serverUrl: string;
  }): Promise<TestDatabase> {
    const scratch = await ScratchDatabase.create({ serverUrl });
    const database = createDatabase({
      connectionString: scratch.connectionString,
    });
    // As each worker's `logIdleConnectionErrors` does. graphile-worker warns through `console`
    // when the pool it is handed has no listener, and a dropped idle connection would otherwise
    // crash the test run.
    database.$client.on("error", (error) => {
      process.emitWarning(error);
    });
    await migrateDatabase(database);

    return new TestDatabase({ database, scratch });
  }

  /**
   * Empties every table and the job queue. Every other table of ours cascades from the first two;
   * the queue is emptied through graphile-worker's own functions: every lock a test staged is
   * released, then `complete_jobs` deletes every job.
   */
  async reset(): Promise<void> {
    await this.database.$client.query(
      "truncate bgg_games, bgg_users, not_found_usernames, not_found_games, blocked_usernames, ip_sync_requests, ip_game_requests, box_estimate_runs cascade"
    );
    await this.database.$client.query(
      "select graphile_worker.force_unlock_workers(array(select distinct locked_by from graphile_worker.jobs where locked_by is not null))"
    );
    await this.database.$client.query(
      "select graphile_worker.complete_jobs(array(select id from graphile_worker.jobs))"
    );
  }

  /** Closes the pool and drops the database. */
  async destroy(): Promise<void> {
    await closeDatabase(this.database);
    await this.#scratch.drop();
  }
}
