import {
  and,
  asc,
  count,
  eq,
  getTableColumns,
  isNotNull,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { DatabaseExecutor } from "../database.ts";
import { bggGameLinks } from "../schema/bgg-game-links.ts";
import { type BggGame, bggGames } from "../schema/bgg-games.ts";
import { bggGameTags, bggTags } from "../schema/bgg-tags.ts";
import { type BggUser, bggUsers } from "../schema/bgg-users.ts";
import {
  type CollectionItem,
  collectionItems,
  type NewCollectionItem,
} from "../schema/collection-items.ts";
import type { CollectionSource } from "../schema/enums.ts";
import { imageAssets } from "../schema/image-assets.ts";
import {
  type UserCollection,
  userCollections,
} from "../schema/user-collections.ts";
import { COLLECTION_SHELVES, type CollectionShelf } from "../shelves.ts";
import { coverIsPending } from "./image-assets.ts";
import { mergedTags } from "./tags.ts";
import { ensureUser, findUser } from "./users.ts";

export type CollectionItemInput = Omit<NewCollectionItem, "collectionId">;

export interface CollectionWithItems {
  user: BggUser;
  collection: UserCollection;
  /** Base games only, ordered by `sortIndex`. */
  items: { item: CollectionItem; game: BggGame }[];
}

/** The social summary and its stored count read base games only. */
const IS_BASE_GAME = eq(bggGames.type, "base_game");

/**
 * Reads a user's stored collection with its base games, or undefined if it was never synced.
 * Expansions in the collection are left out.
 */
export async function getCollectionByUsername(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<CollectionWithItems | undefined> {
  const user = await findUser(database, { username });
  if (user === undefined) {
    return undefined;
  }

  const [collection] = await database
    .select()
    .from(userCollections)
    .where(eq(userCollections.userId, user.id));
  if (collection === undefined) {
    return undefined;
  }

  const items = await database
    .select({ item: collectionItems, game: bggGames })
    .from(collectionItems)
    .innerJoin(bggGames, eq(collectionItems.bggGameId, bggGames.id))
    .where(and(eq(collectionItems.collectionId, collection.id), IS_BASE_GAME))
    .orderBy(asc(collectionItems.sortIndex));

  return { user, collection, items };
}

/** A base game on a shelf, with what the social image draws of it. */
export interface ShelfGame {
  id: number;
  name: string;
  thumbUrlRaw: string | null;
}

/** One shelf of a user's stored collection. */
export interface CollectionShelfGames {
  /** The username as BGG spells it, once a sync has stored it. */
  displayName: string;
  /** Its base games, in no particular order. */
  games: ShelfGame[];
}

/**
 * Reads the base games on one shelf of a user's stored collection, or undefined when the user or
 * the collection is missing. It leaves the games' long columns in the database, since it runs
 * uncached for each social image.
 */
export async function getCollectionShelf(
  database: DatabaseExecutor,
  { username, shelf }: { username: string; shelf: CollectionShelf }
): Promise<CollectionShelfGames | undefined> {
  const [collection] = await database
    .select({ id: userCollections.id, displayName: bggUsers.bggUsername })
    .from(userCollections)
    .innerJoin(bggUsers, eq(userCollections.userId, bggUsers.id))
    .where(eq(sql`lower(${bggUsers.bggUsername})`, username.toLowerCase()));
  if (collection === undefined) {
    return undefined;
  }

  const games = await database
    .select({
      id: bggGames.id,
      name: bggGames.name,
      thumbUrlRaw: bggGames.thumbUrlRaw,
    })
    .from(collectionItems)
    .innerJoin(bggGames, eq(collectionItems.bggGameId, bggGames.id))
    .where(
      and(
        eq(collectionItems.collectionId, collection.id),
        eq(collectionItems[shelf], true),
        IS_BASE_GAME
      )
    );

  return { displayName: collection.displayName, games };
}

/** When a stored collection was last fetched, and the version of the data that fetch wrote. */
export interface CollectionCopy {
  fetchedAt: Date;
  dataVersion: number;
}

/**
 * The copy a sync last stored to the end, or undefined when none ever has: a collection whose first
 * sync is still running or failed midway counts as never stored. Reads one row, not the items.
 */
export async function getCollectionCopy(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<CollectionCopy | undefined> {
  const [row] = await database
    .select({
      fetchedAt: userCollections.fetchedAt,
      dataVersion: userCollections.dataVersion,
    })
    .from(userCollections)
    .innerJoin(bggUsers, eq(userCollections.userId, bggUsers.id))
    .where(
      and(
        eq(sql`lower(${bggUsers.bggUsername})`, username.toLowerCase()),
        isNotNull(userCollections.fetchedAt)
      )
    );

  if (row === undefined || row.fetchedAt === null) {
    return undefined;
  }
  return { fetchedAt: row.fetchedAt, dataVersion: row.dataVersion };
}

const fingerprintSchema = z.array(z.object({ fingerprint: z.string() })).max(1);

/**
 * A digest that changes whenever any stored row of the user's collection does: the collection, its
 * items, their games and the games' images, a write by hand in SQL included. It reads each row's
 * `xmin`, the transaction that last wrote it, so no writer has to remember to mark a change. The
 * user's own row is left out but for the name, since every view writes it. Undefined when the user
 * or the collection is missing. One query, which reads no game's data.
 */
export async function getCollectionFingerprint(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<string | undefined> {
  const result = await database.execute(sql`
    select concat_ws(
      ':',
      collection.id,
      collection.xmin,
      app_user.bgg_username,
      (
        select md5(string_agg(concat_ws(':', item.bgg_game_id, item.xmin, game.xmin), ',' order by item.bgg_game_id))
        from ${collectionItems} as item
        join ${bggGames} as game on game.id = item.bgg_game_id
        where item.collection_id = collection.id
      ),
      (
        select md5(string_agg(concat_ws(':', image.id, image.xmin), ',' order by image.id))
        from ${collectionItems} as item
        join ${imageAssets} as image on image.bgg_game_id = item.bgg_game_id
        where item.collection_id = collection.id
      ),
      (
        select md5(string_agg(concat_ws(':', tag.game_id, tag.tag_id, tag.xmin), ',' order by tag.game_id, tag.tag_id))
        from ${collectionItems} as item
        join ${bggGameTags} as tag on tag.game_id = item.bgg_game_id
        where item.collection_id = collection.id
      ),
      (
        select md5(string_agg(concat_ws(':', link.game_id, link.linked_id, link.kind, link.xmin), ',' order by link.game_id, link.linked_id, link.kind))
        from ${collectionItems} as item
        join ${bggGameLinks} as link on link.game_id = item.bgg_game_id
        where item.collection_id = collection.id
      ),
      (select md5(string_agg(concat_ws(':', id, xmin), ',' order by id)) from ${bggTags})
    ) as fingerprint
    from ${bggUsers} as app_user
    join ${userCollections} as collection on collection.user_id = app_user.id
    where lower(app_user.bgg_username) = ${username.toLowerCase()}
  `);

  return fingerprintSchema.parse(result.rows)[0]?.fingerprint;
}

/**
 * The base games of the user's collection whose cover the image processor has still to store
 * (`coverIsPending`). The page shows a placeholder for exactly these.
 */
export async function listPendingCoverIds(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<number[]> {
  const rows = await database
    .select({ id: bggGames.id })
    .from(bggUsers)
    .innerJoin(userCollections, eq(userCollections.userId, bggUsers.id))
    .innerJoin(
      collectionItems,
      eq(collectionItems.collectionId, userCollections.id)
    )
    .innerJoin(bggGames, eq(bggGames.id, collectionItems.bggGameId))
    .where(
      and(
        eq(sql`lower(${bggUsers.bggUsername})`, username.toLowerCase()),
        IS_BASE_GAME,
        coverIsPending(database)
      )
    );

  return rows.map((row) => row.id);
}

/**
 * Where a game stands in a user's collection: `no_user` when no user is stored under the name,
 * `not_stored_to_end` when no sync has stored the collection to the end (its first sync running,
 * failed midway or never run), and otherwise whether the collection holds an item of the game, on
 * any shelf or none.
 */
export type CollectionGamePlace =
  "no_user" | "not_stored_to_end" | "lacks_game" | "holds_game";

/**
 * Where the game `bggGameId` stands in the collection of `username`, matched in any case, in one
 * query that reads one row at most, not the items.
 */
export async function readCollectionGamePlace(
  database: DatabaseExecutor,
  { username, bggGameId }: { username: string; bggGameId: number }
): Promise<CollectionGamePlace> {
  const [row] = await database
    .select({
      fetchedAt: userCollections.fetchedAt,
      holdsGame: sql<boolean>`exists (${database
        .select({ one: sql`1` })
        .from(collectionItems)
        .where(
          and(
            eq(collectionItems.collectionId, userCollections.id),
            eq(collectionItems.bggGameId, bggGameId)
          )
        )})`.mapWith(Boolean),
    })
    .from(bggUsers)
    .leftJoin(userCollections, eq(userCollections.userId, bggUsers.id))
    .where(eq(sql`lower(${bggUsers.bggUsername})`, username.toLowerCase()));
  if (row === undefined) {
    return "no_user";
  }
  if (row.fetchedAt === null) {
    return "not_stored_to_end";
  }

  return row.holdsGame ? "holds_game" : "lacks_game";
}

/** The fields of a game the collection's views sort, filter and draw a cover from. */
const LIST_GAME_COLUMNS = {
  id: bggGames.id,
  type: bggGames.type,
  name: bggGames.name,
  year: bggGames.year,
  minPlayers: bggGames.minPlayers,
  maxPlayers: bggGames.maxPlayers,
  minPlayTime: bggGames.minPlayTime,
  maxPlayTime: bggGames.maxPlayTime,
  weight: bggGames.weight,
  averageRating: bggGames.averageRating,
  bestPlayerCounts: bggGames.bestPlayerCounts,
  imageUrlRaw: bggGames.imageUrlRaw,
  thumbUrlRaw: bggGames.thumbUrlRaw,
  coverGaveUpAt: bggGames.coverGaveUpAt,
  boxWidthMm: bggGames.boxWidthMm,
  boxHeightMm: bggGames.boxHeightMm,
  boxDepthMm: bggGames.boxDepthMm,
  packageShape: bggGames.packageShape,
  packageShapeParams: bggGames.packageShapeParams,
};

export type CollectionListGame = Pick<BggGame, keyof typeof LIST_GAME_COLUMNS>;

/** An expansion in a collection and one of the base games it is for in the same collection. */
export interface CollectionExpansionLink {
  expansionId: number;
  baseGameId: number;
}

/** A tag of a base game in a collection. */
export interface CollectionGameTag {
  gameId: number;
  tagId: number;
  name: string;
}

export interface CollectionList {
  user: BggUser;
  collection: UserCollection;
  /** Every stored item, base games and expansions, in no particular order. */
  items: { item: CollectionItem; game: CollectionListGame }[];
  /**
   * Each expansion's links to the base games it is for, as its own BGG links name them, kept only
   * where the base game is a base game of this collection.
   */
  expansionLinks: CollectionExpansionLink[];
  /** Each base game's tags, a game's categories before its mechanics, each name once. */
  gameTags: CollectionGameTag[];
}

/** Keeps the first of the rows that give one game the same tag, under two of BGG's ids. */
function uniqueGameTags(gameTags: CollectionGameTag[]): CollectionGameTag[] {
  const seenByGame = new Map<number, Set<number>>();

  return gameTags.filter(({ gameId, tagId }) => {
    const seen = seenByGame.get(gameId);
    if (seen === undefined) {
      seenByGame.set(gameId, new Set([tagId]));
      return true;
    }
    if (seen.has(tagId)) {
      return false;
    }
    seen.add(tagId);
    return true;
  });
}

/**
 * Reads a user's whole stored collection, expansions included, with the links from each
 * expansion to its base games in the collection and the base games' tags, or undefined when the user or the collection is
 * missing. A collection whose first sync is still running reads the games stored so far. Five
 * queries, whatever the collection's size.
 */
export async function getCollectionList(
  database: DatabaseExecutor,
  { username }: { username: string }
): Promise<CollectionList | undefined> {
  const user = await findUser(database, { username });
  if (user === undefined) {
    return undefined;
  }

  const [collection] = await database
    .select()
    .from(userCollections)
    .where(eq(userCollections.userId, user.id));
  if (collection === undefined) {
    return undefined;
  }

  const tags = mergedTags(database);
  const [items, links, gameTags] = await Promise.all([
    database
      .select({ item: collectionItems, game: LIST_GAME_COLUMNS })
      .from(collectionItems)
      .innerJoin(bggGames, eq(collectionItems.bggGameId, bggGames.id))
      .where(eq(collectionItems.collectionId, collection.id)),
    database
      .select({
        expansionId: bggGameLinks.gameId,
        baseGameId: bggGameLinks.linkedId,
      })
      .from(bggGameLinks)
      .innerJoin(
        collectionItems,
        and(
          eq(collectionItems.collectionId, collection.id),
          eq(collectionItems.bggGameId, bggGameLinks.gameId)
        )
      )
      .where(eq(bggGameLinks.kind, "expansion_for")),
    // A name BGG files twice is dropped in `uniqueGameTags`: with a `group by`, Postgres 19 groups
    // the tags of every stored game first, whatever the collection's size.
    database
      .select({
        gameId: bggGameTags.gameId,
        tagId: tags.mergedId,
        name: tags.name,
      })
      .from(collectionItems)
      .innerJoin(bggGames, eq(bggGames.id, collectionItems.bggGameId))
      .innerJoin(bggGameTags, eq(bggGameTags.gameId, bggGames.id))
      .innerJoin(tags, eq(tags.id, bggGameTags.tagId))
      .where(and(eq(collectionItems.collectionId, collection.id), IS_BASE_GAME))
      .orderBy(asc(bggGameTags.gameId), asc(bggGameTags.position)),
  ]);

  const baseGameIds = new Set(
    items
      .filter(({ game }) => game.type === "base_game")
      .map(({ game }) => game.id)
  );

  return {
    user,
    collection,
    items,
    expansionLinks: links.filter((link) => baseGameIds.has(link.baseGameId)),
    gameTags: uniqueGameTags(gameTags),
  };
}

/** Keeps the first entry for each game. BGG lists a game once per owned copy. */
function uniqueByGame(items: CollectionItemInput[]): CollectionItemInput[] {
  const seenGameIds = new Set<number>();

  return items.filter((item) => {
    if (seenGameIds.has(item.bggGameId)) {
      return false;
    }
    seenGameIds.add(item.bggGameId);
    return true;
  });
}

/** Every stored item of a user's collection, expansions included, in no particular order. */
export async function listCollectionItems(
  database: DatabaseExecutor,
  { userId }: { userId: string }
): Promise<CollectionItem[]> {
  return database
    .select(getTableColumns(collectionItems))
    .from(collectionItems)
    .innerJoin(
      userCollections,
      eq(collectionItems.collectionId, userCollections.id)
    )
    .where(eq(userCollections.userId, userId));
}

/**
 * The user's collection row, created empty and never fetched when it is missing, locked until the
 * transaction ends.
 */
async function ensureCollection(
  database: DatabaseExecutor,
  { userId, source }: { userId: string; source: CollectionSource }
): Promise<UserCollection> {
  await database
    .insert(userCollections)
    .values({ userId, source, fetchedAt: null, itemCount: 0 })
    .onConflictDoNothing({ target: userCollections.userId });
  const [collection] = await database
    .select()
    .from(userCollections)
    .where(eq(userCollections.userId, userId))
    .for("update");
  if (collection === undefined) {
    throw new Error(
      `The collection of user ${userId} was neither inserted nor found`
    );
  }

  return collection;
}

/**
 * Whether `stored` already holds every field of `item`, one left out counting as its default. Its
 * place in the order counts only with `comparePlaces`.
 */
function isStoredAs({
  item,
  stored,
  comparePlaces,
}: {
  item: CollectionItemInput;
  stored: CollectionItem;
  comparePlaces: boolean;
}): boolean {
  return (
    (!comparePlaces || item.sortIndex === stored.sortIndex) &&
    (item.wishlistPriority ?? null) === stored.wishlistPriority &&
    (item.userRating ?? null) === stored.userRating &&
    COLLECTION_SHELVES.every(
      (shelf) => (item[shelf] ?? false) === stored[shelf]
    )
  );
}

/**
 * The items a write has to store: the new ones and those with a changed field. Each batch of a
 * sync gives every item so far again, nearly all as they are stored but for their places, which
 * each new game shifts: without `comparePlaces` a new place alone is no change. Call it with the
 * collection's row locked, so no other write changes an item between this read and the write.
 */
async function listChangedItems(
  transaction: DatabaseExecutor,
  {
    collectionId,
    items,
    comparePlaces,
  }: {
    collectionId: string;
    items: CollectionItemInput[];
    comparePlaces: boolean;
  }
): Promise<CollectionItemInput[]> {
  const rows = await transaction
    .select()
    .from(collectionItems)
    .where(eq(collectionItems.collectionId, collectionId));
  const storedByGame = new Map(rows.map((row) => [row.bggGameId, row]));

  return items.filter((item) => {
    const stored = storedByGame.get(item.bggGameId);
    return stored === undefined || !isStoredAs({ item, stored, comparePlaces });
  });
}

/** Every item column a write may change, each set from the row that conflicted. */
const ITEM_UPDATES = {
  owned: sql`excluded.owned`,
  previouslyOwned: sql`excluded.previously_owned`,
  forTrade: sql`excluded.for_trade`,
  wantInTrade: sql`excluded.want_in_trade`,
  wantToPlay: sql`excluded.want_to_play`,
  wantToBuy: sql`excluded.want_to_buy`,
  wishlist: sql`excluded.wishlist`,
  wishlistPriority: sql`excluded.wishlist_priority`,
  preordered: sql`excluded.preordered`,
  userRating: sql`excluded.user_rating`,
  sortIndex: sql`excluded.sort_index`,
};

/** The most values Postgres takes in one statement. */
const MAX_BOUND_VALUES = 65_535;

/** How many items one insert can hold, as each binds a value for every column. */
const ITEMS_PER_INSERT = Math.floor(
  MAX_BOUND_VALUES / Object.keys(getTableColumns(collectionItems)).length
);

/**
 * Writes items into a user's collection, creating it on first need, and recounts its base games.
 * Items not given are kept, unless `fetchedAt` is: that marks the sync's last write, which also
 * removes every item not given, sets every item's `sortIndex`, and records when the collection was
 * fetched. Until then an item stored earlier may keep an old `sortIndex`. Every game must already
 * be in `bgg_games`.
 */
export async function writeCollectionItems(
  database: DatabaseExecutor,
  {
    userId,
    source,
    items,
    fetchedAt,
    dataVersion,
  }: {
    userId: string;
    source: CollectionSource;
    items: CollectionItemInput[];
    fetchedAt?: Date | undefined;
    /** The version of the items' shape, given with the sync's last write. */
    dataVersion?: number | undefined;
  }
): Promise<UserCollection> {
  const uniqueItems = uniqueByGame(items);

  return database.transaction(async (transaction) => {
    const collection = await ensureCollection(transaction, { userId, source });

    const changedItems = await listChangedItems(transaction, {
      collectionId: collection.id,
      items: uniqueItems,
      comparePlaces: fetchedAt !== undefined,
    });

    for (
      let start = 0;
      start < changedItems.length;
      start += ITEMS_PER_INSERT
    ) {
      await transaction
        .insert(collectionItems)
        .values(
          changedItems
            .slice(start, start + ITEMS_PER_INSERT)
            .map((item) => ({ ...item, collectionId: collection.id }))
        )
        .onConflictDoUpdate({
          target: [collectionItems.collectionId, collectionItems.bggGameId],
          set: ITEM_UPDATES,
        });
    }
    if (fetchedAt !== undefined) {
      await transaction.delete(collectionItems).where(
        and(
          eq(collectionItems.collectionId, collection.id),
          // One array value, since `notInArray` binds a value for every id.
          sql`${collectionItems.bggGameId} <> all(${sql.param(
            uniqueItems.map((item) => item.bggGameId)
          )}::int[])`
        )
      );
    }

    const [baseGames] = await transaction
      .select({ total: count() })
      .from(collectionItems)
      .innerJoin(bggGames, eq(collectionItems.bggGameId, bggGames.id))
      .where(
        and(eq(collectionItems.collectionId, collection.id), IS_BASE_GAME)
      );
    const [saved] = await transaction
      .update(userCollections)
      .set({
        source,
        itemCount: baseGames?.total ?? 0,
        fetchedAt: fetchedAt ?? collection.fetchedAt,
        dataVersion,
      })
      .where(eq(userCollections.id, collection.id))
      .returning();
    if (saved === undefined) {
      throw new Error(
        `Updating the collection of user ${userId} returned no row`
      );
    }
    if (fetchedAt !== undefined) {
      await transaction
        .update(bggUsers)
        .set({ lastSyncedAt: fetchedAt })
        .where(eq(bggUsers.id, userId));
    }

    return saved;
  });
}

/**
 * Replaces a user's stored collection with a freshly fetched one in one write, creating the user
 * on first sight. Every game must already be in `bgg_games`. The stored `itemCount` counts base
 * games only, as today's views do.
 */
export async function upsertCollection(
  database: DatabaseExecutor,
  {
    username,
    source,
    fetchedAt,
    items,
  }: {
    username: string;
    source: CollectionSource;
    fetchedAt: Date;
    items: CollectionItemInput[];
  }
): Promise<UserCollection> {
  return database.transaction(async (transaction) => {
    const user = await ensureUser(transaction, { username });

    return writeCollectionItems(transaction, {
      userId: user.id,
      source,
      items,
      fetchedAt,
    });
  });
}
