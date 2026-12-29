import {
  and,
  asc,
  type Column,
  count,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { DatabaseExecutor } from "../database.ts";
import {
  type BggGameLink,
  bggGameLinks,
  type NewBggGameLink,
} from "../schema/bgg-game-links.ts";
import {
  type BggGame,
  bggGames,
  type NewBggGame,
} from "../schema/bgg-games.ts";
import type { BggTag } from "../schema/bgg-tags.ts";
import { boxEstimateRuns } from "../schema/box-estimate-runs.ts";
import type { BggGameLinkKind } from "../schema/enums.ts";
import type { BoxSizeSource } from "../schema/package-shape.ts";
import { deleteGameMark, lockGameMark } from "./not-found-games.ts";
import { replaceGameTags } from "./tags.ts";

/** A game to store. The image processor alone records a cover it gave up on. */
export type GameInput = Omit<
  NewBggGame,
  "createdAt" | "updatedAt" | "coverGaveUpAt"
>;

/** One relation of a game being stored, to a game that may not be stored itself. */
export type GameLinkInput = Omit<NewBggGameLink, "gameId">;

export async function getGame(
  database: DatabaseExecutor,
  { bggId }: { bggId: number }
): Promise<BggGame | undefined> {
  const [game] = await database
    .select()
    .from(bggGames)
    .where(eq(bggGames.id, bggId));

  return game;
}

/** Reads only a stored game's name, for callers that only need to know it is stored or its URL. */
export async function getGameName(
  database: DatabaseExecutor,
  { bggId }: { bggId: number }
): Promise<string | undefined> {
  const [game] = await database
    .select({ name: bggGames.name })
    .from(bggGames)
    .where(eq(bggGames.id, bggId));

  return game?.name;
}

/** Reads every stored game among `bggIds`, in no particular order. Unknown ids are skipped. */
export async function listGames(
  database: DatabaseExecutor,
  { bggIds }: { bggIds: number[] }
): Promise<BggGame[]> {
  if (bggIds.length === 0) {
    return [];
  }

  return database.select().from(bggGames).where(inArray(bggGames.id, bggIds));
}

/**
 * The ids of up to `limit` stored games after `afterId` whose data was written by a version before
 * `version`, in id order, so a caller pages through them.
 */
export async function listOutdatedGameIds(
  database: DatabaseExecutor,
  {
    version,
    afterId,
    limit,
  }: { version: number; afterId: number; limit: number }
): Promise<number[]> {
  const rows = await database
    .select({ id: bggGames.id })
    .from(bggGames)
    .where(and(lt(bggGames.dataVersion, version), gt(bggGames.id, afterId)))
    .orderBy(asc(bggGames.id))
    .limit(limit);

  return rows.map((row) => row.id);
}

/** How many games are stored, base games and expansions alike. */
export async function countGames(database: DatabaseExecutor): Promise<number> {
  const [row] = await database.select({ total: count() }).from(bggGames);

  return row?.total ?? 0;
}

/** What a stored game's canonical address is built from. */
export type GameAddress = Pick<BggGame, "id" | "name">;

/**
 * One page of the stored games, `pageSize` of them in id order: page 0 holds the first
 * `pageSize` ids, page 1 the next, and a page past the last is empty. The page's first id is
 * found on the primary key alone, and its rows are read from that id on, so only the page's own
 * rows are read in full however far into the table it lies.
 */
export async function listGameAddressPage(
  database: DatabaseExecutor,
  { pageIndex, pageSize }: { pageIndex: number; pageSize: number }
): Promise<GameAddress[]> {
  const firstId = database
    .select({ id: bggGames.id })
    .from(bggGames)
    .orderBy(asc(bggGames.id))
    .offset(pageIndex * pageSize)
    .limit(1);

  return database
    .select({ id: bggGames.id, name: bggGames.name })
    .from(bggGames)
    .where(sql`${bggGames.id} >= (${firstId})`)
    .orderBy(asc(bggGames.id))
    .limit(pageSize);
}

/** Keeps the first link for each linked game and kind, the table's primary key. */
function uniqueLinks(links: GameLinkInput[]): GameLinkInput[] {
  const seen = new Set<string>();

  return links.filter((link) => {
    const key = `${link.linkedId}:${link.kind}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/**
 * The update of one column of a hand-correctable group: the incoming value, unless the group's
 * stored source is `manual`, when the stored value stays. Undefined for a field the caller left
 * undefined, so it keeps its stored value as every other field does. The check reads the row as
 * stored before this update, under the lock the upsert holds, so it sees a hand edit committed
 * a moment before.
 */
function unlessManual({
  value,
  column,
  source,
}: {
  value: unknown;
  column: Column;
  source: Column;
}): SQL | undefined {
  if (value === undefined) {
    return undefined;
  }

  return sql`case when ${source} = 'manual' then ${column} else excluded.${sql.identifier(column.name)} end`;
}

/**
 * Inserts a game, or updates it when the BGG id already exists. Fields left
 * undefined keep their stored value on update. The shape (its kind, params
 * and source) keeps its stored value when its stored source is `manual`, and
 * so does the size (the three sides and the source): a hand correction
 * survives every sync. A changed image URL clears the record that the image
 * processor gave up on the earlier cover. When `links` is given, the game's stored links are
 * replaced with it in the same transaction; left undefined, they are kept. So are its
 * `tags`.
 * Any mark for the game's id goes in the same transaction, under the id's mark
 * lock, so no mark is kept for a stored game.
 */
export async function upsertGame(
  database: DatabaseExecutor,
  {
    game,
    links,
    tags,
  }: {
    game: GameInput;
    links?: GameLinkInput[] | undefined;
    tags?: BggTag[] | undefined;
  }
): Promise<BggGame> {
  return database.transaction(async (transaction) => {
    await lockGameMark(transaction, { bggId: game.id });
    // The upsert locks the game's row until commit, so a second sync storing the same game
    // waits here, and its link replacement starts from this one's rows.
    const [saved] = await transaction
      .insert(bggGames)
      .values(game)
      .onConflictDoUpdate({
        target: bggGames.id,
        set: {
          ...game,
          packageShape: unlessManual({
            value: game.packageShape,
            column: bggGames.packageShape,
            source: bggGames.packageShapeSource,
          }),
          packageShapeParams: unlessManual({
            value: game.packageShapeParams,
            column: bggGames.packageShapeParams,
            source: bggGames.packageShapeSource,
          }),
          packageShapeSource: unlessManual({
            value: game.packageShapeSource,
            column: bggGames.packageShapeSource,
            source: bggGames.packageShapeSource,
          }),
          boxWidthMm: unlessManual({
            value: game.boxWidthMm,
            column: bggGames.boxWidthMm,
            source: bggGames.boxSizeSource,
          }),
          boxHeightMm: unlessManual({
            value: game.boxHeightMm,
            column: bggGames.boxHeightMm,
            source: bggGames.boxSizeSource,
          }),
          boxDepthMm: unlessManual({
            value: game.boxDepthMm,
            column: bggGames.boxDepthMm,
            source: bggGames.boxSizeSource,
          }),
          boxSizeSource: unlessManual({
            value: game.boxSizeSource,
            column: bggGames.boxSizeSource,
            source: bggGames.boxSizeSource,
          }),
          coverGaveUpAt:
            game.imageUrlRaw === undefined
              ? undefined
              : sql`case when ${bggGames.imageUrlRaw} is distinct from excluded.image_url_raw then null else ${bggGames.coverGaveUpAt} end`,
          updatedAt: sql`now()`,
        },
      })
      .returning();
    if (saved === undefined) {
      throw new Error(`Upserting BGG game ${game.id} returned no row`);
    }
    await deleteGameMark(transaction, { bggId: saved.id });
    if (tags !== undefined) {
      await replaceGameTags(transaction, { gameId: saved.id, tags });
    }
    if (links === undefined) {
      return saved;
    }

    await transaction
      .delete(bggGameLinks)
      .where(eq(bggGameLinks.gameId, saved.id));
    const rows = uniqueLinks(links).map((link) => ({
      ...link,
      gameId: saved.id,
    }));
    if (rows.length > 0) {
      await transaction.insert(bggGameLinks).values(rows);
    }

    return saved;
  });
}

/**
 * Reads the stored links of every game among `gameIds`, only those of `kind`, in no particular
 * order.
 */
export async function listGameLinks(
  database: DatabaseExecutor,
  { gameIds, kind }: { gameIds: number[]; kind: BggGameLinkKind }
): Promise<BggGameLink[]> {
  if (gameIds.length === 0) {
    return [];
  }

  return database
    .select()
    .from(bggGameLinks)
    .where(
      and(inArray(bggGameLinks.gameId, gameIds), eq(bggGameLinks.kind, kind))
    );
}

/** A stored game's link to another game, with that game's own row when it is stored too. */
export interface GameRelation {
  link: BggGameLink;
  /** The linked game as stored here, or null when it was never fetched. */
  linkedGame: Pick<BggGame, "id" | "name" | "year" | "type"> | null;
}

/**
 * Reads every stored link of one game, of every kind, each with the linked game's stored name,
 * year and type when that game is stored as well. In no particular order.
 */
export async function listGameRelations(
  database: DatabaseExecutor,
  { gameId }: { gameId: number }
): Promise<GameRelation[]> {
  const rows = await database
    .select({
      link: getTableColumns(bggGameLinks),
      linkedId: bggGames.id,
      linkedName: bggGames.name,
      linkedYear: bggGames.year,
      linkedType: bggGames.type,
    })
    .from(bggGameLinks)
    .leftJoin(bggGames, eq(bggGames.id, bggGameLinks.linkedId))
    .where(eq(bggGameLinks.gameId, gameId));

  return rows.map(({ link, linkedId, linkedName, linkedYear, linkedType }) => ({
    link,
    linkedGame:
      linkedId === null || linkedName === null || linkedType === null
        ? null
        : {
            id: linkedId,
            name: linkedName,
            year: linkedYear,
            type: linkedType,
          },
  }));
}

/** What the box size estimate reads of a stored game, with the size it holds now. */
export type GameSizeBasis = Pick<
  BggGame,
  | "id"
  | "categories"
  | "weight"
  | "boxWidthMm"
  | "boxHeightMm"
  | "boxDepthMm"
  | "boxSizeSource"
>;

/**
 * Which games the recompute reads: those whose size source is `estimated` or unset, or with
 * `unsourcedOnly` only the unset ones.
 */
function sizeRecomputeSourceFilter({
  unsourcedOnly,
}: {
  unsourcedOnly: boolean;
}): SQL | undefined {
  if (unsourcedOnly) {
    return isNull(bggGames.boxSizeSource);
  }

  return or(
    isNull(bggGames.boxSizeSource),
    eq(bggGames.boxSizeSource, "estimated")
  );
}

/**
 * Reads the stored games whose size the estimate recompute may rewrite: those whose size source
 * is `estimated`, or null because nothing has set it yet. With `unsourcedOnly`, only the null
 * ones, for a recompute whose estimate table has already been written. At most `limit`, in id
 * order, after `afterId`, so a caller pages through the table.
 */
export async function listGamesForSizeRecompute(
  database: DatabaseExecutor,
  {
    afterId,
    limit,
    unsourcedOnly = false,
  }: { afterId: number; limit: number; unsourcedOnly?: boolean | undefined }
): Promise<GameSizeBasis[]> {
  return database
    .select({
      id: bggGames.id,
      categories: bggGames.categories,
      weight: bggGames.weight,
      boxWidthMm: bggGames.boxWidthMm,
      boxHeightMm: bggGames.boxHeightMm,
      boxDepthMm: bggGames.boxDepthMm,
      boxSizeSource: bggGames.boxSizeSource,
    })
    .from(bggGames)
    .where(
      and(
        sizeRecomputeSourceFilter({ unsourcedOnly }),
        gt(bggGames.id, afterId)
      )
    )
    .orderBy(asc(bggGames.id))
    .limit(limit);
}

/** A size the recompute worked out for one game, with the data it worked it out from. */
export interface RecomputedSize {
  id: number;
  /** The categories, weight and size source read when the size was worked out. */
  categories: string[];
  weight: number | null;
  readSource: BoxSizeSource | null;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  source: Exclude<BoxSizeSource, "manual">;
}

const changedIdsSchema = z.array(z.object({ id: z.number().int() }));

/**
 * Writes recomputed sizes in one statement, and returns the ids of the games whose size or size
 * source changed. A game is skipped when, since it was read, its size source changed (a hand edit,
 * a sync that measured it, or another writer that estimated it), or its categories or weight
 * changed (a sync stored newer data, and its own size stands). An estimated size is skipped too
 * when a newer table than `version` has been recorded, so a worker still running the older table
 * never writes its estimate over the newer one. Each row is checked again under
 * its lock, so a write committed a moment before is never overwritten. The update time stays,
 * since it says when BGG's data was last fetched.
 */
export async function applyRecomputedSizes(
  database: DatabaseExecutor,
  { sizes, version }: { sizes: RecomputedSize[]; version: number }
): Promise<number[]> {
  if (sizes.length === 0) {
    return [];
  }
  const rows = sql.join(
    sizes.map(
      (size) =>
        sql`(${size.id}::int, ${JSON.stringify(size.categories)}::jsonb, ${size.weight}::double precision, ${size.readSource}::text, ${size.widthMm}::double precision, ${size.heightMm}::double precision, ${size.depthMm}::double precision, ${size.source}::text)`
    ),
    sql`, `
  );
  const result = await database.execute(sql`
    update ${bggGames} as game
    set box_width_mm = recomputed.width_mm,
        box_height_mm = recomputed.height_mm,
        box_depth_mm = recomputed.depth_mm,
        box_size_source = recomputed.source
    from (values ${rows}) as recomputed (id, categories, weight, read_source, width_mm, height_mm, depth_mm, source)
    where game.id = recomputed.id
      and game.box_size_source is not distinct from recomputed.read_source
      and (
        game.box_size_source is null
        or not exists (select 1 from ${boxEstimateRuns} where ${boxEstimateRuns.version} > ${version})
      )
      and game.categories = recomputed.categories
      and game.weight is not distinct from recomputed.weight
      and (game.box_width_mm, game.box_height_mm, game.box_depth_mm, game.box_size_source)
        is distinct from
        (recomputed.width_mm, recomputed.height_mm, recomputed.depth_mm, recomputed.source)
    returning game.id
  `);

  return changedIdsSchema.parse(result.rows).map((row) => row.id);
}
