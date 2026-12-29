import { type ExtractTablesWithRelations, sql } from "drizzle-orm";
import {
  drizzle,
  type NodePgQueryResultHKT,
  NodePgSession,
} from "drizzle-orm/node-postgres";
import { type PgDatabase, PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { z } from "zod";
import * as bggGameLinks from "./schema/bgg-game-links.ts";
import * as bggGames from "./schema/bgg-games.ts";
import * as bggTags from "./schema/bgg-tags.ts";
import * as bggUsers from "./schema/bgg-users.ts";
import * as blockedUsernames from "./schema/blocked-usernames.ts";
import * as boxEstimateRuns from "./schema/box-estimate-runs.ts";
import * as boxSizeRevalidations from "./schema/box-size-revalidations.ts";
import * as collectionItems from "./schema/collection-items.ts";
import * as collectionSyncs from "./schema/collection-syncs.ts";
import * as enums from "./schema/enums.ts";
import * as imageAssets from "./schema/image-assets.ts";
import * as ipGameRequests from "./schema/ip-game-requests.ts";
import * as ipSyncRequests from "./schema/ip-sync-requests.ts";
import * as notFoundGames from "./schema/not-found-games.ts";
import * as notFoundUsernames from "./schema/not-found-usernames.ts";
import * as userCollections from "./schema/user-collections.ts";

// Every table and enum, one module per table, as the one object Drizzle's query builder reads.
const schema = {
  ...bggGameLinks,
  ...bggGames,
  ...bggTags,
  ...bggUsers,
  ...blockedUsernames,
  ...boxEstimateRuns,
  ...boxSizeRevalidations,
  ...collectionItems,
  ...collectionSyncs,
  ...enums,
  ...imageAssets,
  ...ipGameRequests,
  ...ipSyncRequests,
  ...notFoundGames,
  ...notFoundUsernames,
  ...userCollections,
};

/** Time limits for a pool whose queries sit on a request path, in milliseconds. */
export interface DatabaseBounds {
  /** The wait for a connection: a free one from the pool, or a new one's login. */
  connectMilliseconds: number;
  /** The client's wait for a query's answer, which also covers a server that stopped answering. */
  queryMilliseconds: number;
  /** Postgres `statement_timeout` on each connection, so the server stops the statement too. */
  statementMilliseconds: number;
}

/**
 * Opens a long-lived connection pool. Call once per process and share the result. With no
 * `bounds`, a connection and a query wait as long as they take.
 *
 * A transaction runs on a client it checks out itself and hands back in every case, destroying it
 * after any failure: Drizzle's own pool transaction sends `begin` before its `try`, so a `begin`
 * that fails or times out would keep its client checked out for good, and a client whose query
 * timed out may still be busy on the server. When the work fails, or the client gives up on any of
 * the transaction's statements (`commit` included), the client is destroyed before Drizzle's
 * `rollback`, so Postgres rolls back as the connection closes, the `rollback` fails at once instead
 * of waiting a second bound behind a statement still running, and the first failure is the one
 * thrown. A statement the server cancelled leaves its connection answering, so that one is not
 * destroyed early: a savepoint can still roll back.
 *
 * The pool emits `error` when an idle connection drops. Attach a listener on
 * `database.$client` to log it, otherwise Node treats it as an uncaught error.
 */
export function createDatabase({
  connectionString,
  bounds,
}: {
  connectionString: string;
  bounds?: DatabaseBounds | undefined;
}) {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: bounds?.connectMilliseconds,
    query_timeout: bounds?.queryMilliseconds,
    statement_timeout: bounds?.statementMilliseconds,
  });

  const database = drizzle({ client: pool, schema });
  // Drizzle walks the whole schema to build this, so every transaction shares the one built here.
  const tables = database._.schema;
  const relationalSchema =
    tables === undefined
      ? undefined
      : {
          fullSchema: database._.fullSchema,
          schema: tables,
          tableNamesMap: database._.tableNamesMap,
        };
  // Matches the options given to `drizzle()` above: a casing, logger or cache added there must be
  // given here and to each transaction's session too, or transactions silently go without it.
  const dialect = new PgDialect();
  database.transaction = async (work, config) => {
    const client = await pool.connect();
    let isReleased = false;
    // Hands the client back once; with a failure, the pool destroys it.
    function release(failure: Error | undefined) {
      if (isReleased) {
        return;
      }
      isReleased = true;
      client.release(failure);
    }
    // Objects, as callbacks set them where the type checker cannot follow.
    const workOutcome: { hasFailed: boolean; error: unknown } = {
      hasFailed: false,
      error: undefined,
    };
    const timeout: { error: Error | null } = { error: null };
    // The client as Drizzle sees it: a statement the client gives up on destroys it at once.
    const watched = new Proxy(client, {
      get(target, property) {
        if (property !== "query") {
          return Reflect.get(target, property);
        }
        return (...args: unknown[]) => {
          const pending: unknown = Reflect.apply(target.query, target, args);
          if (!(pending instanceof Promise)) {
            return pending;
          }
          return pending.catch((error: unknown) => {
            if (isClientQueryTimeout(error) && timeout.error === null) {
              timeout.error = toError(error);
              release(timeout.error);
            }
            throw error;
          });
        };
      },
    });
    try {
      const session = new NodePgSession<
        typeof schema,
        ExtractTablesWithRelations<typeof schema>
      >(watched, dialect, relationalSchema);
      return await session.transaction(async (transaction) => {
        try {
          return await work(transaction);
        } catch (error) {
          workOutcome.hasFailed = true;
          workOutcome.error = error;
          release(toError(error));
          throw error;
        }
      }, config);
    } catch (error) {
      release(toError(error));
      const thrown = workOutcome.hasFailed ? workOutcome.error : error;
      // Drizzle's own error for the statement that timed out, or the timeout itself when what
      // reached here is a `rollback`'s failure on the destroyed client.
      if (
        timeout.error !== null &&
        !wraps({ error: thrown, cause: timeout.error })
      ) {
        throw timeout.error;
      }
      throw thrown;
    } finally {
      release(undefined);
    }
  };

  return database;
}

/** Whether `cause` is `error` or an error it wraps. */
function wraps({ error, cause }: { error: unknown; cause: Error }): boolean {
  const seen = new Set<unknown>();
  let current = error;
  while (current instanceof Error && !seen.has(current)) {
    if (current === cause) {
      return true;
    }
    seen.add(current);
    current = current.cause;
  }

  return false;
}

function toError(thrown: unknown): Error {
  if (thrown instanceof Error) {
    return thrown;
  }

  return new Error(String(thrown));
}

export type Database = ReturnType<typeof createDatabase>;

// Postgres's `query_canceled`, which `statement_timeout` raises, and node-postgres's own
// messages for a `query_timeout` and a `connectionTimeoutMillis` that ran out: waiting in the
// pool's queue, and a new connection's login.
const QUERY_CANCELED_CODE = "57014";
const CLIENT_QUERY_TIMEOUT_MESSAGE = "Query read timeout";
const TIMEOUT_MESSAGES = new Set([
  CLIENT_QUERY_TIMEOUT_MESSAGE,
  "timeout exceeded when trying to connect",
  "Connection terminated due to connection timeout",
]);

/**
 * Whether `error`, or an error it wraps as its `cause` (Drizzle wraps each failed query), is a
 * bound of `DatabaseBounds` running out: getting a connection, the server cancelling the
 * statement, or the client giving up on its answer.
 */
export function isDatabaseTimeout(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current = error;
  while (current instanceof Error && !seen.has(current)) {
    if (
      TIMEOUT_MESSAGES.has(current.message) ||
      Reflect.get(current, "code") === QUERY_CANCELED_CODE
    ) {
      return true;
    }
    seen.add(current);
    current = current.cause;
  }

  return false;
}

/** A database or an open transaction. Every repository helper accepts either. */
export type DatabaseExecutor = PgDatabase<
  NodePgQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

/** Closes every connection in the pool. */
export async function closeDatabase(database: Database): Promise<void> {
  await database.$client.end();
}

// Epoch milliseconds, since Drizzle's driver may hand a timestamp back as text.
const clockSchema = z.array(z.object({ milliseconds: z.number() })).length(1);

/**
 * The database's clock at the moment of the call (`clock_timestamp()`, not the transaction's start,
 * so a caller that waited on a lock reads the time after the wait). Compare it, never the app's
 * clock, with a timestamp the database stamped, so an app server whose clock drifts reads ages
 * right.
 */
export async function readDatabaseClock(
  database: DatabaseExecutor
): Promise<Date> {
  const result = await database.execute(
    sql`select (extract(epoch from clock_timestamp()) * 1000)::float8 as milliseconds`
  );
  const [row] = clockSchema.parse(result.rows);
  if (row === undefined) {
    throw new Error("clock_timestamp() returned no row");
  }

  return new Date(row.milliseconds);
}

/** Whether `error` is node-postgres giving up on a query's answer, which may still be running. */
function isClientQueryTimeout(error: unknown): boolean {
  return (
    error instanceof Error && error.message === CLIENT_QUERY_TIMEOUT_MESSAGE
  );
}
