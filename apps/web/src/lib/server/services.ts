import {
  createDatabase,
  type Database,
  type DatabaseBounds,
} from "@meeplewall/db/database";
import { databaseUrl } from "@/lib/config/env";
import { logError } from "@/lib/errors/logger";

interface Services {
  database?: Database;
}

declare global {
  // Kept on globalThis so a dev hot reload reuses the pool instead of opening another.
  var meeplewallServices: Services | undefined;
}

function services(): Services {
  globalThis.meeplewallServices ??= {};

  return globalThis.meeplewallServices;
}

/**
 * Every page and route read waits seconds at most, so a slow or hung database reaches the error
 * page or the proxy's 503 instead of holding the request. The server stops a slow statement's
 * work first; the client's longer wait ends only a server that stopped answering. Getting a
 * connection, queued behind a full pool or logging in, gets 10 seconds, so the worst case is 10
 * seconds then 3.5 for each query: a transaction whose query or `commit` timed out does not wait
 * again for its rollback (`createDatabase`). A collection game request holds up to 3 connections
 * at once in the proxy (the collection's place, the game and the spelling), of pg's default 10,
 * so a hung database fills the pool at about 3 such requests, and the rest wait the connect bound
 * before their 503.
 */
export const WEB_DATABASE_BOUNDS: DatabaseBounds = {
  connectMilliseconds: 10_000,
  queryMilliseconds: 3_500,
  statementMilliseconds: 3_000,
};

function createPool(): Database {
  const database = createDatabase({
    connectionString: databaseUrl(),
    bounds: WEB_DATABASE_BOUNDS,
  });
  database.$client.on("error", (error) => {
    logError({ message: "Idle Postgres connection failed", error });
  });

  return database;
}

/** The process-wide Postgres pool, opened on first use. */
export function getDatabase(): Database {
  const holder = services();
  holder.database ??= createPool();

  return holder.database;
}
