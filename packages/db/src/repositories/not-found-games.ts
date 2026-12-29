import { eq, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { DatabaseExecutor } from "../database.ts";
import { bggGames } from "../schema/bgg-games.ts";
import { type NotFoundGameKind, notFoundGameKind } from "../schema/enums.ts";
import { notFoundGames } from "../schema/not-found-games.ts";

/** How long each kind of mark lasts, in seconds. */
export type GameMarkLifetimes = Record<NotFoundGameKind, number>;

/** One id to mark, and why. */
export interface GameMarkInput {
  bggId: number;
  kind: NotFoundGameKind;
}

/**
 * The first key of the two-key transaction advisory lock a game's id takes while a mark for it or
 * the game itself is written, so a mark never lands beside a game stored at the same moment.
 * Two-key locks never collide with the one-key locks (`SYNC_REQUEST_LOCK_KEY` and the like).
 */
const GAME_MARK_LOCK_SPACE = 1_096_041_317;

/**
 * Takes the transaction advisory lock of one game's id, held until the transaction ends.
 * `upsertGame` and `recordGameMarks` both take it, so of a mark and a game written at once for
 * the same id, one waits for the other: a mark written first is deleted by the game's upsert, and
 * a mark written second sees the game and is skipped.
 */
export async function lockGameMark(
  transaction: DatabaseExecutor,
  { bggId }: { bggId: number }
): Promise<void> {
  await transaction.execute(
    sql`select pg_advisory_xact_lock(${GAME_MARK_LOCK_SPACE}::int, ${bggId}::int)`
  );
}

const markedIdsSchema = z.array(z.object({ bgg_id: z.number().int() }));

/**
 * Marks each of `marks` as an id BGG could not give, or renews its mark with the new kind when it
 * is already there, skipping every id whose game is stored, in one transaction. An `unavailable`
 * mark, an hour long, never replaces a fresh `unknown` or `not_board_game` one, which BGG's own
 * answer set for longer, by `lifetimes`; it replaces an expired one, and either longer kind
 * replaces it. Returns the ids marked or renewed, in ascending order. An id listed twice keeps its
 * last kind.
 */
export async function recordGameMarks(
  database: DatabaseExecutor,
  { marks, lifetimes }: { marks: GameMarkInput[]; lifetimes: GameMarkLifetimes }
): Promise<number[]> {
  const kindById = new Map(marks.map((mark) => [mark.bggId, mark.kind]));
  if (kindById.size === 0) {
    return [];
  }
  // In ascending order, so two transactions taking several of these locks never wait on each
  // other in a cycle.
  const ids = [...kindById.keys()].sort((first, second) => first - second);

  return database.transaction(async (transaction) => {
    for (const bggId of ids) {
      await lockGameMark(transaction, { bggId });
    }
    const rows = sql.join(
      ids.map(
        (bggId) =>
          sql`(${bggId}::int, ${kindById.get(bggId)}::${sql.identifier(notFoundGameKind.enumName)})`
      ),
      sql`, `
    );
    const result = await transaction.execute(sql`
      insert into ${notFoundGames} (bgg_id, kind)
      select marked.bgg_id, marked.kind
      from (values ${rows}) as marked (bgg_id, kind)
      where not exists (select 1 from ${bggGames} where ${bggGames.id} = marked.bgg_id)
      on conflict (bgg_id) do update set kind = excluded.kind, recorded_at = now()
      where not (
        excluded.kind = 'unavailable'
        and ${notFoundGames.kind} <> 'unavailable'
        and ${expiryOf(lifetimes)} > now()
      )
      returning bgg_id
    `);

    return markedIdsSchema
      .parse(result.rows)
      .map((row) => row.bgg_id)
      .sort((first, second) => first - second);
  });
}

/** The lifetime of the row's mark in seconds, by its kind. */
function lifetimeOf(lifetimes: GameMarkLifetimes): SQL {
  const branches = notFoundGameKind.enumValues.map(
    (kind) => sql`when ${kind} then ${lifetimes[kind]}::int`
  );

  return sql`case ${notFoundGames.kind} ${sql.join(branches, sql` `)} end`;
}

/** When the row's mark expires, on the database clock that wrote it. */
function expiryOf(lifetimes: GameMarkLifetimes): SQL {
  return sql`(${notFoundGames.recordedAt} + make_interval(secs => ${lifetimeOf(lifetimes)}))`;
}

/** A mark still within its lifetime. */
export interface FreshGameMark {
  kind: NotFoundGameKind;
  /** Whole seconds until it expires, at least 1, on the database clock that wrote it. */
  secondsLeft: number;
}

const freshMarkSchema = z.object({
  kind: z.enum(notFoundGameKind.enumValues),
  seconds_left: z.number().int(),
});

/**
 * The fresh mark of `bggId`, by the lifetime of its kind, or undefined when there is none or the
 * game is stored: a stored game always wins over a mark.
 */
export async function getFreshGameMark(
  database: DatabaseExecutor,
  { bggId, lifetimes }: { bggId: number; lifetimes: GameMarkLifetimes }
): Promise<FreshGameMark | undefined> {
  const result = await database.execute(sql`
    select ${notFoundGames.kind} as kind,
      greatest(1, ceil(extract(epoch from ${expiryOf(lifetimes)} - now())))::int as seconds_left
    from ${notFoundGames}
    where ${notFoundGames.bggId} = ${bggId}
      and ${expiryOf(lifetimes)} > now()
      and not exists (select 1 from ${bggGames} where ${bggGames.id} = ${notFoundGames.bggId})
  `);
  const [row] = z.array(freshMarkSchema).parse(result.rows);
  if (row === undefined) {
    return undefined;
  }

  return { kind: row.kind, secondsLeft: row.seconds_left };
}

/** What one read of a game id finds: its stored name, a fresh mark, or neither. */
export type GameNameOrMark =
  | { state: "stored"; name: string }
  | { state: "marked"; kind: NotFoundGameKind }
  | { state: "not_stored" };

const nameOrMarkSchema = z.object({
  name: z.string().nullable(),
  kind: z.enum(notFoundGameKind.enumValues).nullable(),
});

/**
 * Reads a game's stored name and its fresh mark in one query, for callers that decide a game
 * page's answer on every request. A stored game wins over any mark.
 */
export async function getGameNameOrMark(
  database: DatabaseExecutor,
  { bggId, lifetimes }: { bggId: number; lifetimes: GameMarkLifetimes }
): Promise<GameNameOrMark> {
  const result = await database.execute(sql`
    select
      (select ${bggGames.name} from ${bggGames} where ${bggGames.id} = ${bggId}) as name,
      (select ${notFoundGames.kind} from ${notFoundGames}
        where ${notFoundGames.bggId} = ${bggId} and ${expiryOf(lifetimes)} > now()) as kind
  `);
  const [row] = z.array(nameOrMarkSchema).parse(result.rows);
  if (row !== undefined && row.name !== null) {
    return { state: "stored", name: row.name };
  }
  if (row !== undefined && row.kind !== null) {
    return { state: "marked", kind: row.kind };
  }

  return { state: "not_stored" };
}

/** Deletes every mark of `bggId`, for a game being stored. */
export async function deleteGameMark(
  database: DatabaseExecutor,
  { bggId }: { bggId: number }
): Promise<void> {
  await database.delete(notFoundGames).where(eq(notFoundGames.bggId, bggId));
}

/**
 * Deletes every mark past its kind's lifetime. Returns how many went. The rows are locked in id
 * order and a row a mark writer holds is skipped, so the cleanup never waits on `recordGameMarks`
 * or `upsertGame`, and never deadlocks with either; a skipped row is either renewed or deleted by
 * the next run.
 */
export async function deleteExpiredGameMarks(
  database: DatabaseExecutor,
  { lifetimes }: { lifetimes: GameMarkLifetimes }
): Promise<number> {
  const result = await database.execute(sql`
    with expired as (
      select ${notFoundGames.bggId} from ${notFoundGames}
      where ${expiryOf(lifetimes)} <= now()
      order by ${notFoundGames.bggId}
      for update skip locked
    )
    delete from ${notFoundGames}
    using expired
    where ${notFoundGames.bggId} = expired.bgg_id
    returning ${notFoundGames.bggId}
  `);

  return result.rows.length;
}
