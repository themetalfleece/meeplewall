import { cache } from "react";
import { cacheLife } from "next/cache";
import { isUsernameUnavailable } from "@meeplewall/collection-sync/request-sync";
import {
  type CollectionSyncState,
  getLatestCollectionSync,
} from "@meeplewall/db/repositories/collection-syncs";
import {
  type CollectionCopy,
  type CollectionList,
  type CollectionListGame,
  getCollectionFingerprint,
  getCollectionList,
  getCollectionShelf,
} from "@meeplewall/db/repositories/collections";
import { listImageAssets } from "@meeplewall/db/repositories/image-assets";
import type { CollectionItem } from "@meeplewall/db/schema/collection-items";
import type { ImageAsset } from "@meeplewall/db/schema/image-assets";
import {
  type CollectionShelf,
  firstShelfOf,
  type ShelfFlags,
} from "@meeplewall/db/shelves";
import { publicObjectUrl } from "@meeplewall/storage/public-url";
import { storagePublicBaseUrl } from "@/lib/config/env";
import type { LinkedGame } from "@/lib/game/game-link";
import { coverSizeOf, resolveGameImages } from "@/lib/game/game-view";
import type { GameLink } from "@/lib/navigation/route-params";
import { getDatabase } from "@/lib/server/services";
import { needsSync, toSyncStatus } from "@/lib/sync/sync";
import { type CollectionStatus, isSyncActive } from "@/lib/sync/sync-status";
import { type CollectionBadge, collectionBadges } from "./collection-badges";
import { type CollectionBox, collectionBoxOf } from "./collection-box";
import type { CollectionTag } from "./collection-search";
import {
  baseGamesOf,
  byName,
  type CollectionQuery,
  type CollectionRecord,
  countShelves,
  isCollectionIndexable,
  locateCollectionGame,
  ownerExpansionsOf,
} from "./collection-state";
import { MAIN_SHELF, shelfLabel } from "./shelves";

/**
 * How long a collection's copy is kept in the server's memory. A change makes the next read miss,
 * so this only bounds how long an old copy, a removed user's included, takes up room.
 */
const STORED_COLLECTION_LIFE = {
  stale: 300,
  revalidate: 43_200,
  expire: 86_400,
};

/** One stored item of a collection, as the shared ordering code reads it, with its row and game. */
interface StoredRecord extends CollectionRecord {
  item: CollectionItem;
  game: CollectionListGame;
}

/** A user's collection as every page of it is built, in the shape the server caches. */
interface StoredCollection {
  displayName: string;
  /** Null while no sync has stored the collection to the end. */
  fetchedAt: Date | null;
  dataVersion: number;
  /** Every base game and expansion, in no order. */
  cards: CollectionCard[];
  /** Every tag its base games have, each once. */
  tags: CollectionTag[];
  /** Each expansion's thumbnail by BGG id, or null for one with none. */
  expansionThumbs: Map<number, string | null>;
}

/** What every item of a collection carries to the browser, base game or expansion. */
interface CollectionCardFields extends Omit<CollectionRecord, "isExpansion"> {
  badges: CollectionBadge[];
}

/** A base game as the page sends it, with the box the views draw. */
export interface BaseGameCard extends CollectionCardFields {
  isExpansion: false;
  box: CollectionBox;
}

/** An expansion as the page sends it: the views list it by name, so it has no box. */
export interface ExpansionCard extends CollectionCardFields {
  isExpansion: true;
  box: null;
}

/**
 * One base game or expansion of a collection as the page sends it to the browser, which orders,
 * filters and draws the collection from the whole list.
 */
export type CollectionCard = BaseGameCard | ExpansionCard;

/** A shelf of the collection, with how many base games sit on it whatever the filters. */
export interface ShelfTab {
  shelf: CollectionShelf;
  label: string;
  count: number;
}

export interface CollectionPage {
  /** The username as BGG spells it once a sync has stored it, else as typed in the URL. */
  displayName: string;
  /** Every shelf in shelf order. */
  shelves: ShelfTab[];
  /**
   * Every base game and expansion of the collection, in no order: the browser lays out the games
   * the address's state shows from it, and again as the visitor changes it. Null until the first sync
   * stores a game.
   */
  items: CollectionCard[] | null;
  /** Every tag the base games have, which the search and the tag filter name. */
  tags: CollectionTag[];
  fetchedAt: string | null;
  sync: CollectionStatus;
  /**
   * True when the copy is missing, over a day old or of an earlier data version, so the browser
   * should pass the bot check and ask `POST /api/sync/[uId]` for a sync. The page itself never queues one.
   */
  needsSync: boolean;
}

function groupByGame(assets: ImageAsset[]): Map<number, ImageAsset[]> {
  const byGame = new Map<number, ImageAsset[]>();
  for (const asset of assets) {
    const group = byGame.get(asset.bggGameId);
    if (group === undefined) {
      byGame.set(asset.bggGameId, [asset]);
    } else {
      group.push(asset);
    }
  }

  return byGame;
}

function toRecords(list: CollectionList): StoredRecord[] {
  const baseGameIds = new Map<number, number[]>();
  for (const link of list.expansionLinks) {
    const ids = baseGameIds.get(link.expansionId);
    if (ids === undefined) {
      baseGameIds.set(link.expansionId, [link.baseGameId]);
    } else {
      ids.push(link.baseGameId);
    }
  }

  const tagIds = new Map<number, number[]>();
  for (const { gameId, tagId } of list.gameTags) {
    const ids = tagIds.get(gameId);
    if (ids === undefined) {
      tagIds.set(gameId, [tagId]);
    } else {
      ids.push(tagId);
    }
  }

  return list.items.map(({ item, game }) => ({
    bggId: game.id,
    name: game.name,
    isExpansion: game.type === "expansion",
    year: game.year,
    averageRating: game.averageRating,
    userRating: item.userRating,
    weight: game.weight,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    bestPlayerCounts: game.bestPlayerCounts,
    tagIds: tagIds.get(game.id) ?? [],
    minPlayTime: game.minPlayTime,
    maxPlayTime: game.maxPlayTime,
    flags: item,
    baseGameIds: baseGameIds.get(game.id) ?? [],
    item,
    game,
  }));
}

/** Each tag of `list` once. */
function tagsOf(list: CollectionList): CollectionTag[] {
  const names = new Map(list.gameTags.map(({ tagId, name }) => [tagId, name]));

  return [...names].map(([id, name]) => ({ id, name }));
}

/**
 * Reads a collection and builds its cards, cached under the fingerprint of the rows it is built
 * from (`getCollectionFingerprint`). Any write to one of them, by a worker or by hand, changes the
 * fingerprint, so the next read builds the collection again and nothing has to expire the old copy.
 * The fingerprint is read before the rows, so a copy is never older than its key.
 */
async function buildStoredCollection({
  username,
}: {
  username: string;
  /** Only part of the key. */
  fingerprint: string;
}): Promise<StoredCollection | null> {
  "use cache";
  cacheLife(STORED_COLLECTION_LIFE);

  const list = await getCollectionList(getDatabase(), { username });
  if (list === undefined) {
    return null;
  }
  const records = toRecords(list);
  const assetsByGame = await readAssets({ records });

  return {
    displayName: list.user.bggUsername,
    fetchedAt: list.collection.fetchedAt,
    dataVersion: list.collection.dataVersion,
    cards: toCards({ records, assetsByGame }),
    tags: tagsOf(list),
    expansionThumbs: thumbnailsOf({
      records: records.filter((record) => record.isExpansion),
      assetsByGame,
    }),
  };
}

// Positional, since React's cache keys on each argument's identity and an options object is new
// on every call. The collection page, its metadata and every part of a game page read the
// collection through this, so a request reads the fingerprint once.
const readStoredCollection = cache(async function readStoredCollection(
  username: string
): Promise<StoredCollection | null> {
  const fingerprint = await getCollectionFingerprint(getDatabase(), {
    username,
  });
  if (fingerprint === undefined) {
    return null;
  }

  // Lower-cased, so every spelling of the name shares one copy.
  return buildStoredCollection({
    username: username.toLowerCase(),
    fingerprint,
  });
});

const readLatestSync = cache(function readLatestSync(username: string) {
  return getLatestCollectionSync(getDatabase(), { username });
});

/** The processed images of each of `records`, by BGG id, in one query whatever their number. */
async function readAssets({
  records,
}: {
  records: StoredRecord[];
}): Promise<Map<number, ImageAsset[]>> {
  if (records.length === 0) {
    return new Map();
  }
  const assets = await listImageAssets(getDatabase(), {
    bggGameIds: records.map((record) => record.bggId),
  });

  return groupByGame(assets);
}

/** The cover thumbnail of each of `records`, by BGG id. */
function thumbnailsOf({
  records,
  assetsByGame,
}: {
  records: StoredRecord[];
  assetsByGame: Map<number, ImageAsset[]>;
}): Map<number, string | null> {
  const publicBaseUrl = storagePublicBaseUrl();

  return new Map(
    records.map((record) => [
      record.bggId,
      resolveGameImages({
        game: record.game,
        assets: assetsByGame.get(record.bggId) ?? [],
        publicBaseUrl,
      }).thumbUrl,
    ])
  );
}

/** A base game's box as the views draw it, from its row and its processed images. */
function boxOf({
  record,
  assets,
  publicBaseUrl,
}: {
  record: StoredRecord;
  assets: ImageAsset[];
  publicBaseUrl: string;
}): CollectionBox {
  const cover = assets.find((asset) => asset.kind === "cover");

  return collectionBoxOf({
    game: record.game,
    cover,
    coverUrl:
      cover === undefined
        ? null
        : publicObjectUrl({ publicBaseUrl, key: cover.storageKey }),
    smaller: [
      coverSizeOf({ assets, kind: "thumb", publicBaseUrl }),
      coverSizeOf({ assets, kind: "medium", publicBaseUrl }),
    ],
  });
}

function shelfTabs(records: CollectionRecord[]): ShelfTab[] {
  return countShelves(records).map(({ shelf, count }) => ({
    shelf,
    label: shelfLabel(shelf),
    count,
  }));
}

/** The eight shelf flags of a stored item alone, without the rest of its row. */
function shelfFlagsOf(item: CollectionItem): ShelfFlags {
  return {
    owned: item.owned,
    preordered: item.preordered,
    wishlist: item.wishlist,
    wantToBuy: item.wantToBuy,
    wantToPlay: item.wantToPlay,
    wantInTrade: item.wantInTrade,
    forTrade: item.forTrade,
    previouslyOwned: item.previouslyOwned,
  };
}

/** What the browser orders, filters and draws of each stored item, base-game boxes included. */
function toCards({
  records,
  assetsByGame,
}: {
  records: StoredRecord[];
  assetsByGame: Map<number, ImageAsset[]>;
}): CollectionCard[] {
  const publicBaseUrl = storagePublicBaseUrl();

  return records.map((record) => {
    const fields: CollectionCardFields = {
      bggId: record.bggId,
      name: record.name,
      year: record.year,
      averageRating: record.averageRating,
      userRating: record.userRating,
      weight: record.weight,
      minPlayers: record.minPlayers,
      maxPlayers: record.maxPlayers,
      bestPlayerCounts: record.bestPlayerCounts,
      tagIds: record.tagIds,
      minPlayTime: record.minPlayTime,
      maxPlayTime: record.maxPlayTime,
      flags: shelfFlagsOf(record.item),
      baseGameIds: record.baseGameIds,
      badges: collectionBadges(record.item),
    };
    if (record.isExpansion) {
      return { ...fields, isExpansion: true, box: null };
    }

    return {
      ...fields,
      isExpansion: false,
      box: boxOf({
        record,
        assets: assetsByGame.get(record.bggId) ?? [],
        publicBaseUrl,
      }),
    };
  });
}

/**
 * Reads a user's stored collection and its latest sync, with every item the browser lays the
 * page out from and the count on every shelf. Says whether the copy is missing or a day old. Only
 * reads: a crawler or a visit without JavaScript never queues a sync. Returns null for a username
 * BGG did not know within the hour, or one removed on request.
 */
export async function loadCollectionPage({
  username,
}: {
  username: string;
}): Promise<CollectionPage | null> {
  const [unavailable, stored, latestSync] = await Promise.all([
    isUsernameUnavailable(getDatabase(), { username }),
    readStoredCollection(username),
    readLatestSync(username),
  ]);
  if (unavailable) {
    return null;
  }

  const sync = toSyncStatus({ sync: latestSync });

  if (stored === null) {
    return {
      displayName: username,
      shelves: shelfTabs([]),
      items: null,
      tags: [],
      fetchedAt: null,
      sync: { ...sync, coversPending: 0 },
      needsSync: true,
    };
  }

  // A first sync that has stored nothing yet says nothing about the collection: the page shows
  // its progress, never an empty state.
  const awaitingFirstGames =
    stored.cards.length === 0 &&
    stored.fetchedAt === null &&
    isSyncInProgress(latestSync);

  return {
    displayName: stored.displayName,
    shelves: shelfTabs(stored.cards),
    items: awaitingFirstGames ? null : stored.cards,
    tags: stored.tags,
    fetchedAt: stored.fetchedAt?.toISOString() ?? null,
    sync: { ...sync, coversPending: countPendingCovers(stored.cards) },
    needsSync: needsSync({ copy: copyOf(stored), now: new Date() }),
  };
}

/** How many of `cards` show the placeholder for a cover still to be stored. */
function countPendingCovers(cards: CollectionCard[]): number {
  return cards.filter((card) => card.box?.front.kind === "pending").length;
}

/** The copy a sync stored to the end, as `needsSync` judges it. */
function copyOf({
  fetchedAt,
  dataVersion,
}: StoredCollection): CollectionCopy | undefined {
  return fetchedAt === null ? undefined : { fetchedAt, dataVersion };
}

function isSyncInProgress(sync: CollectionSyncState | undefined): boolean {
  return isSyncActive(toSyncStatus({ sync }));
}

/**
 * Whether the collection page in the state `query` may be indexed (`isCollectionIndexable`),
 * through the same reads the page renders from.
 */
export async function loadCollectionIndexable({
  username,
  query,
}: {
  username: string;
  query: CollectionQuery;
}): Promise<boolean> {
  const [stored, latestSync] = await Promise.all([
    readStoredCollection(username),
    readLatestSync(username),
  ]);
  if (stored === null) {
    return isCollectionIndexable({
      query,
      records: [],
      firstSyncRunning: isSyncInProgress(latestSync),
    });
  }

  return isCollectionIndexable({
    query,
    records: stored.cards,
    firstSyncRunning: stored.fetchedAt === null && isSyncInProgress(latestSync),
  });
}

/** The previous or next game in the order, as a link to it names it. */
export type NeighbourGame = GameLink & LinkedGame;

/** A base game in the order of a collection's state. */
export interface CollectionGame {
  displayName: string;
  /**
   * The state the position and neighbours are counted in, which the links back and on carry:
   * the one opened with, or the game's own shelf without search or filters when that one left the
   * game out.
   */
  query: CollectionQuery;
  /** Every shelf the game sits on, whichever it was opened on. */
  flags: ShelfFlags;
  badges: CollectionBadge[];
  /** One-based, for "3 of 40". */
  position: number;
  itemCount: number;
  previous: NeighbourGame | null;
  next: NeighbourGame | null;
}

function gameLinkOf(
  record: CollectionRecord | undefined
): NeighbourGame | null {
  if (record === undefined) {
    return null;
  }

  return { bggId: record.bggId, name: record.name, year: record.year };
}

/**
 * Reads a base game's place in the order `query` names in a user's stored collection, or null
 * when it is not a base game there. A game the query leaves out is placed on its own shelf
 * (`locateCollectionGame`).
 */
export async function loadCollectionGame({
  username,
  bggId,
  query,
}: {
  username: string;
  bggId: number;
  query: CollectionQuery;
}): Promise<CollectionGame | null> {
  const stored = await readStoredCollection(username);
  if (stored === null) {
    return null;
  }
  const position = locateCollectionGame({
    records: stored.cards,
    tags: stored.tags,
    query,
    bggId,
  });
  const entry = position?.entries[position.index];
  if (position === null || entry === undefined) {
    return null;
  }

  return {
    displayName: stored.displayName,
    query: position.query,
    flags: entry.record.flags,
    badges: entry.record.badges,
    position: position.index + 1,
    itemCount: position.entries.length,
    previous: gameLinkOf(position.entries[position.index - 1]?.record),
    next: gameLinkOf(position.entries[position.index + 1]?.record),
  };
}

/** The BGG ids of the tags a user's stored base games have. Empty where none is stored. */
export async function loadCollectionTagIds({
  username,
}: {
  username: string;
}): Promise<number[]> {
  const stored = await readStoredCollection(username);

  return stored === null ? [] : stored.tags.map(({ id }) => id);
}

/** One of the owner's expansions of a game, as the game's page lists it. */
export interface OwnerExpansion {
  bggId: number;
  name: string;
  year: number | null;
  thumbUrl: string | null;
  /** Every shelf it sits on; the first chosen one colours its title card without a thumbnail. */
  flags: ShelfFlags;
  badges: CollectionBadge[];
}

/**
 * Reads the owner's expansions of a base game on any shelf of the state the game is counted in
 * (`loadCollectionGame`), by name. Empty when the base game is not in the collection.
 */
export async function loadOwnerExpansions({
  username,
  baseGameId,
  query,
}: {
  username: string;
  baseGameId: number;
  query: CollectionQuery;
}): Promise<OwnerExpansion[]> {
  const stored = await readStoredCollection(username);
  if (stored === null) {
    return [];
  }
  const position = locateCollectionGame({
    records: stored.cards,
    tags: stored.tags,
    query,
    bggId: baseGameId,
  });
  if (position === null) {
    return [];
  }

  const shown = ownerExpansionsOf({
    records: stored.cards,
    query: position.query,
    baseGameId,
  });
  if (shown.length === 0) {
    return [];
  }

  return shown.map((record) => ({
    bggId: record.bggId,
    name: record.name,
    year: record.year,
    thumbUrl: stored.expansionThumbs.get(record.bggId) ?? null,
    flags: record.flags,
    badges: record.badges,
  }));
}

/** An expansion opened from a collection: the owner's flags and the base games to go back to. */
export interface CollectionExpansion {
  displayName: string;
  /** The first shelf the expansion sits on, in shelf order. */
  firstShelf: CollectionShelf | null;
  /** Every shelf the expansion sits on. */
  flags: ShelfFlags;
  badges: CollectionBadge[];
  /** The base games it is for that the owner has, by name. */
  baseGames: GameLink[];
}

/** Reads an expansion in a user's stored collection, or null when it is not one there. */
export async function loadCollectionExpansion({
  username,
  bggId,
}: {
  username: string;
  bggId: number;
}): Promise<CollectionExpansion | null> {
  const stored = await readStoredCollection(username);
  const record = stored?.cards.find(
    (candidate) => candidate.bggId === bggId && candidate.isExpansion
  );
  if (stored === null || record === undefined) {
    return null;
  }

  return {
    displayName: stored.displayName,
    firstShelf: firstShelfOf(record.flags),
    flags: record.flags,
    badges: record.badges,
    baseGames: baseGamesOf({ records: stored.cards, expansionId: bggId }).map(
      (baseGame) => ({ bggId: baseGame.bggId, name: baseGame.name })
    ),
  };
}

/** How many covers a collection's social image shows. */
const SUMMARY_COVER_COUNT = 5;

export interface CollectionSummary {
  displayName: string;
  /** Games on the main wall. */
  itemCount: number;
  /** BGG's own thumbnails, which the social image renderer can read. */
  coverUrls: string[];
}

/** A read-only summary of a stored collection for its social image. Never starts a sync. */
export async function loadCollectionSummary({
  username,
}: {
  username: string;
}): Promise<CollectionSummary | null> {
  const wall = await getCollectionShelf(getDatabase(), {
    username,
    shelf: MAIN_SHELF,
  });
  if (wall === undefined) {
    return null;
  }

  const games = wall.games.toSorted((first, second) =>
    byName(
      { name: first.name, bggId: first.id },
      { name: second.name, bggId: second.id }
    )
  );

  return {
    displayName: wall.displayName,
    itemCount: games.length,
    coverUrls: games
      .flatMap(({ thumbUrlRaw }) => (thumbUrlRaw === null ? [] : [thumbUrlRaw]))
      .slice(0, SUMMARY_COVER_COUNT),
  };
}
