import { sql } from "drizzle-orm";
import pg from "pg";
import { z } from "zod";
import type { DatabaseExecutor } from "./database.ts";
import { bggUsers } from "./schema/bgg-users.ts";

/**
 * The Postgres channel the workers announce changes on. A message only says what to read again,
 * never what it became, so a lost one costs a delay and nothing else.
 */
const CHANGES_CHANNEL = "meeplewall_changes";

const changeSchema = z.discriminatedUnion("kind", [
  /** A sync of this user's collection moved on, or the name was found unknown. Lower-cased. */
  z.object({ kind: z.literal("collection"), username: z.string() }),
  /** A game's fetch or its cover moved on. */
  z.object({ kind: z.literal("game"), bggId: z.number().int() }),
]);

/** Something a waiting page may want to read again. */
export type Change = z.infer<typeof changeSchema>;

/**
 * Announces that something about the collection of `username` changed. On a transaction Postgres
 * sends it at commit, once however often it was announced, and never after a rollback.
 */
export async function notifyCollectionChange(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<void> {
  await database.execute(
    sql`select pg_notify(${CHANGES_CHANNEL}, json_build_object('kind', 'collection', 'username', ${username.toLowerCase()}::text)::text)`
  );
}

/** `notifyCollectionChange` for the user stored under `userId`; announces nothing for no user. */
export async function notifyUserCollectionChange(
  database: DatabaseExecutor,
  { userId }: { userId: string }
): Promise<void> {
  await database.execute(sql`
    select pg_notify(${CHANGES_CHANNEL}, json_build_object('kind', 'collection', 'username', lower(${bggUsers.bggUsername}))::text)
    from ${bggUsers} where ${bggUsers.id} = ${userId}
  `);
}

/** Announces that the fetch or the cover of each game in `bggIds` changed. */
export async function notifyGameChanges(
  database: DatabaseExecutor,
  { bggIds }: { bggIds: number[] }
): Promise<void> {
  if (bggIds.length === 0) {
    return;
  }
  const ids = sql.join(
    bggIds.map((bggId) => sql`${bggId}::int`),
    sql`, `
  );
  await database.execute(sql`
    select pg_notify(${CHANGES_CHANNEL}, json_build_object('kind', 'game', 'bggId', changed.id)::text)
    from unnest(array[${ids}]) as changed (id)
  `);
}

/** A connection that hears every announced change until closed. */
export interface ChangeListener {
  close(): Promise<void>;
}

/**
 * Listens for announced changes on a connection of its own, resolving once it hears them. A
 * message that is not a change is ignored. `onLost` runs once if the connection fails or closes
 * by itself: nothing more is heard then, and the caller opens another.
 */
export async function listenForChanges({
  connectionString,
  connectMilliseconds,
  onChange,
  onLost,
}: {
  connectionString: string;
  connectMilliseconds: number;
  onChange: (change: Change) => void;
  onLost: (error: Error) => void;
}): Promise<ChangeListener> {
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: connectMilliseconds,
    keepAlive: true,
  });
  const state = { isListening: false, isOver: false };

  function lose(error: Error) {
    if (state.isOver) {
      return;
    }
    state.isOver = true;
    if (state.isListening) {
      onLost(error);
    }
    client.end().catch(() => undefined);
  }

  client.on("error", lose);
  client.on("end", () =>
    lose(new Error("The change listener's connection closed"))
  );
  client.on("notification", ({ payload }) => {
    const change = parseChange(payload);
    if (change !== undefined) {
      onChange(change);
    }
  });
  try {
    await client.connect();
    await client.query(`listen ${CHANGES_CHANNEL}`);
  } catch (error) {
    state.isOver = true;
    client.end().catch(() => undefined);
    throw error;
  }
  state.isListening = true;

  return {
    close: async () => {
      state.isOver = true;
      await client.end();
    },
  };
}

function parseChange(payload: string | undefined): Change | undefined {
  if (payload === undefined) {
    return undefined;
  }
  try {
    const body: unknown = JSON.parse(payload);
    return changeSchema.safeParse(body).data;
  } catch {
    return undefined;
  }
}
