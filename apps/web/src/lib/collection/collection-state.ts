import {
  COLLECTION_SHELVES,
  type CollectionShelf,
  firstShelfOf,
  type ShelfFlags,
} from "@meeplewall/db/shelves";
import { type CollectionTag, searchGames } from "./collection-search";
import { MAIN_SHELF, shelfFromSlug, shelfSlug } from "./shelves";

export const COLLECTION_SORTS = [
  "name",
  "year",
  "rating",
  "my-rating",
  "weight",
  "time",
] as const;

export type CollectionSort = (typeof COLLECTION_SORTS)[number];

export type SortDirection = "asc" | "desc";

export const COLLECTION_VIEWS = ["column", "grid", "spine"] as const;

export type CollectionView = (typeof COLLECTION_VIEWS)[number];

/** A range on one of BGG's scales, both ends on a 0.5 step and included. */
export interface FilterRange {
  min: number;
  max: number;
}

/** The rating filter's choices: the lowest rating shown, each half step from 5 to 9.5. */
export const RATING_MINIMUMS = [
  5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5,
] as const;

export type RatingMinimum = (typeof RATING_MINIMUMS)[number];

/** The play time filter's choices, as the address names them: minutes from, exclusive, and to. */
export const PLAY_TIME_RANGES = [
  "0-30",
  "30-60",
  "60-120",
  "120-180",
  "180-",
] as const;

export type PlayTimeRange = (typeof PLAY_TIME_RANGES)[number];

/** The minutes each play time range holds: more than `over`, and `upTo` at most. */
const PLAY_TIME_BOUNDS: Record<PlayTimeRange, { over: number; upTo: number }> =
  {
    "0-30": { over: 0, upTo: 30 },
    "30-60": { over: 30, upTo: 60 },
    "60-120": { over: 60, upTo: 120 },
    "120-180": { over: 120, upTo: 180 },
    "180-": { over: 180, upTo: Number.POSITIVE_INFINITY },
  };

/**
 * What a collection shows, as its address names it: the chosen shelves, the search, the sort, the
 * filters and the view. This module is pure, so the collection page, the game page and the browser
 * order and filter a collection with the same code.
 */
export interface CollectionQuery {
  /** The chosen shelves in shelf order. Empty for none, which shows the whole collection. */
  shelves: CollectionShelf[];
  /** The search text as typed, or empty for none. */
  search: string;
  sort: CollectionSort;
  direction: SortDirection;
  /** A player count from 1 to 10, where 10 means 10 or more; null for any. */
  players: number | null;
  /** A count from 1 to 10 the game is best with, where 10 means 10 or more; null for any. */
  optimalPlayers: number | null;
  /** Null for any play time. */
  playTime: PlayTimeRange | null;
  /** BGG's ids of the tags a game must have, every one, in id order. */
  tags: readonly number[];
  /** Null for any weight, which the full 1 to 5 range also means. */
  weight: FilterRange | null;
  /**
   * The lowest rating shown, or null for any. A game is rated by the owner's
   * own vote where they gave one, otherwise by BGG's average.
   */
  rating: RatingMinimum | null;
  /**
   * The view the address names, or null where it names none: the page then shows the view the
   * device keeps, else the column (`shownView`).
   */
  view: CollectionView | null;
}

/** The ends of one of BGG's scales. A range filter moves in half steps on either. */
interface FilterScale {
  min: number;
  max: number;
}

/** BGG's weight scale. */
export const WEIGHT_SCALE: FilterScale = { min: 1, max: 5 };

const FILTER_STEP = 0.5;

/** Counts from 1 to 9, and 10 for 10 or more. */
const PLAYERS_MAX = 10;

const PLAYERS_VALUE = /^(?:[1-9]|10)$/;
const TAG_VALUE = /^[1-9]\d{0,8}$/;

/** The `shelf` value that names no shelf, for the whole collection. */
const NO_SHELF_VALUE = "all";

const RANGE_VALUE = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/;

/** The direction each sort takes until the visitor turns it. */
const SORT_DIRECTIONS: Record<CollectionSort, SortDirection> = {
  name: "asc",
  year: "asc",
  rating: "desc",
  "my-rating": "desc",
  weight: "desc",
  time: "asc",
};

export const DEFAULT_COLLECTION_QUERY: CollectionQuery = {
  shelves: [MAIN_SHELF],
  search: "",
  sort: "name",
  direction: "asc",
  players: null,
  optimalPlayers: null,
  playTime: null,
  tags: [],
  weight: null,
  rating: null,
  view: null,
};

/** The view a collection opens in when neither the address nor the device names one. */
export const DEFAULT_COLLECTION_VIEW: CollectionView = "column";

/** The view `query` draws: the one it names, else the column. */
export function shownView(
  query: Pick<CollectionQuery, "view">
): CollectionView {
  if (query.view === null) {
    return DEFAULT_COLLECTION_VIEW;
  }

  return query.view;
}

/** The same comparison on the server and in the browser, so both order a collection alike. */
const NAME_COLLATOR = new Intl.Collator("en", {
  sensitivity: "base",
  numeric: true,
});

/** The direction `sort` takes when none is named. */
export function defaultDirection(sort: CollectionSort): SortDirection {
  return SORT_DIRECTIONS[sort];
}

function parseShelves(values: string[]): CollectionShelf[] {
  const named = new Set(values.map(shelfFromSlug));
  const shelves = COLLECTION_SHELVES.filter((shelf) => named.has(shelf));

  if (shelves.length === 0 && !values.includes(NO_SHELF_VALUE)) {
    return [MAIN_SHELF];
  }

  return shelves;
}

function parseSearch(value: string | null): string {
  if (value === null || value.trim() === "") {
    return "";
  }

  return value;
}

function parseSort(value: string | null): CollectionSort {
  const sort = COLLECTION_SORTS.find((candidate) => candidate === value);

  return sort ?? DEFAULT_COLLECTION_QUERY.sort;
}

function parseDirection({
  value,
  sort,
}: {
  value: string | null;
  sort: CollectionSort;
}): SortDirection {
  if (value === "asc" || value === "desc") {
    return value;
  }

  return defaultDirection(sort);
}

function parsePlayers(value: string | null): number | null {
  if (value === null || !PLAYERS_VALUE.test(value)) {
    return null;
  }

  return Number(value);
}

function parsePlayTime(value: string | null): PlayTimeRange | null {
  return PLAY_TIME_RANGES.find((range) => range === value) ?? null;
}

function parseTags(values: string[]): number[] {
  const ids = values
    .filter((value) => TAG_VALUE.test(value))
    .map((value) => Number(value));

  return [...new Set(ids)].sort((first, second) => first - second);
}

/** `value` on the nearest step, within `scale`. */
function snapToScale({
  value,
  scale,
}: {
  value: number;
  scale: FilterScale;
}): number {
  const snapped = Math.round(value / FILTER_STEP) * FILTER_STEP;

  return Math.min(scale.max, Math.max(scale.min, snapped));
}

/** The rating minimum a value names exactly as it is written, or null for any other. */
export function parseRatingMinimum(value: string | null): RatingMinimum | null {
  return RATING_MINIMUMS.find((minimum) => String(minimum) === value) ?? null;
}

/** A `min-max` range on `scale`, or null for none, a malformed value or the whole scale. */
function parseRange({
  value,
  scale,
}: {
  value: string | null;
  scale: FilterScale;
}): FilterRange | null {
  const match = value === null ? null : RANGE_VALUE.exec(value);
  if (match === null || match[1] === undefined || match[2] === undefined) {
    return null;
  }

  const first = snapToScale({ value: Number(match[1]), scale });
  const second = snapToScale({ value: Number(match[2]), scale });
  const min = Math.min(first, second);
  const max = Math.max(first, second);
  if (min === scale.min && max === scale.max) {
    return null;
  }

  return { min, max };
}

function parseView(value: string | null): CollectionView | null {
  const view = COLLECTION_VIEWS.find((candidate) => candidate === value);

  return view ?? null;
}

/**
 * The state a collection's address names. Unknown and malformed values are ignored, a repeated
 * shelf counts once, and of any other repeated value the first is read.
 */
export function parseCollectionQuery(params: URLSearchParams): CollectionQuery {
  const sort = parseSort(params.get("sort"));

  return {
    shelves: parseShelves(params.getAll("shelf")),
    search: parseSearch(params.get("q")),
    sort,
    direction: parseDirection({ value: params.get("dir"), sort }),
    players: parsePlayers(params.get("players")),
    optimalPlayers: parsePlayers(params.get("optimal")),
    playTime: parsePlayTime(params.get("playtime")),
    tags: parseTags(params.getAll("tag")),
    weight: parseRange({ value: params.get("weight"), scale: WEIGHT_SCALE }),
    rating: parseRatingMinimum(params.get("rating")),
    view: parseView(params.get("view")),
  };
}

function isMainShelfAlone(shelves: CollectionShelf[]): boolean {
  return shelves.length === 1 && shelves[0] === MAIN_SHELF;
}

function hasSearch(query: Pick<CollectionQuery, "search">): boolean {
  return query.search.trim() !== "";
}

/**
 * The query string that opens `query`, starting with `?`, or empty when everything is a default
 * so the address is the canonical one. Each part is written in one order and only when it differs
 * from its default; `dir` only when it differs from the sort's own direction.
 */
export function collectionQueryString(query: CollectionQuery): string {
  const params = new URLSearchParams();
  if (query.shelves.length === 0) {
    params.set("shelf", NO_SHELF_VALUE);
  } else if (!isMainShelfAlone(query.shelves)) {
    for (const shelf of COLLECTION_SHELVES) {
      if (query.shelves.includes(shelf)) {
        params.append("shelf", shelfSlug(shelf));
      }
    }
  }
  if (hasSearch(query)) {
    params.set("q", query.search);
  }
  if (query.sort !== DEFAULT_COLLECTION_QUERY.sort) {
    params.set("sort", query.sort);
  }
  if (query.direction !== defaultDirection(query.sort)) {
    params.set("dir", query.direction);
  }
  if (query.players !== null) {
    params.set("players", String(query.players));
  }
  if (query.optimalPlayers !== null) {
    params.set("optimal", String(query.optimalPlayers));
  }
  if (query.playTime !== null) {
    params.set("playtime", query.playTime);
  }
  for (const tag of query.tags) {
    params.append("tag", String(tag));
  }
  if (query.weight !== null) {
    params.set("weight", `${query.weight.min}-${query.weight.max}`);
  }
  if (query.rating !== null) {
    params.set("rating", String(query.rating));
  }
  // A named view is written even when it is the column, so a link can keep the column on a
  // device that keeps another view.
  if (query.view !== null) {
    params.set("view", query.view);
  }

  const search = params.toString();
  return search === "" ? "" : `?${search}`;
}

/** The parts of a query that narrow a collection. */
type CollectionFilters = Pick<
  CollectionQuery,
  | "search"
  | "players"
  | "optimalPlayers"
  | "playTime"
  | "tags"
  | "weight"
  | "rating"
>;

/** Whether a search or a filter narrows the collection, which makes the page `noindex`. */
export function hasSearchOrFilter(query: CollectionFilters): boolean {
  return (
    hasSearch(query) ||
    query.players !== null ||
    query.optimalPlayers !== null ||
    query.playTime !== null ||
    query.tags.length > 0 ||
    query.weight !== null ||
    query.rating !== null
  );
}

/** `query` with its search and filters cleared, its shelves, sort, direction and view kept. */
export function withoutSearchOrFilter(query: CollectionQuery): CollectionQuery {
  return {
    ...query,
    search: DEFAULT_COLLECTION_QUERY.search,
    players: DEFAULT_COLLECTION_QUERY.players,
    optimalPlayers: DEFAULT_COLLECTION_QUERY.optimalPlayers,
    playTime: DEFAULT_COLLECTION_QUERY.playTime,
    tags: DEFAULT_COLLECTION_QUERY.tags,
    weight: DEFAULT_COLLECTION_QUERY.weight,
    rating: DEFAULT_COLLECTION_QUERY.rating,
  };
}

/** One stored item of a collection, base game or expansion, with what the views sort and filter by. */
export interface CollectionRecord {
  bggId: number;
  name: string;
  isExpansion: boolean;
  year: number | null;
  /** BGG's average rating. */
  averageRating: number | null;
  /** The owner's own rating. */
  userRating: number | null;
  weight: number | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  /** The player counts BGG's voters rate best, or null when nobody voted. */
  bestPlayerCounts: readonly number[] | null;
  /** BGG's ids of a base game's tags, in BGG's order. Empty for an expansion. */
  tagIds: readonly number[];
  minPlayTime: number | null;
  maxPlayTime: number | null;
  flags: ShelfFlags;
  /** For an expansion, the base games it is for, as BGG links them. Empty for a base game. */
  baseGameIds: readonly number[];
}

/** A record that is a base game, the only kind a view shows as an entry. */
export type BaseGameOf<Game extends CollectionRecord> = Game & {
  isExpansion: false;
};

/** A base game a collection shows, in its place in the order. */
export interface CollectionEntry<Game extends CollectionRecord> {
  record: BaseGameOf<Game>;
  /** True when the game is on none of the chosen shelves and shows for one of its expansions. */
  isContext: boolean;
  /** Its expansions on a chosen shelf, by name. */
  expansions: Game[];
}

function isOnChosenShelf({
  record,
  shelves,
}: {
  record: CollectionRecord;
  shelves: CollectionShelf[];
}): boolean {
  return shelves.length === 0 || shelves.some((shelf) => record.flags[shelf]);
}

type NamedGame = Pick<CollectionRecord, "name" | "bggId">;

function compareNames(first: NamedGame, second: NamedGame): number {
  return NAME_COLLATOR.compare(first.name, second.name);
}

/** The collection's default order: by name, ties to the BGG id. */
export function byName(first: NamedGame, second: NamedGame): number {
  const names = compareNames(first, second);
  if (names !== 0) {
    return names;
  }

  return first.bggId - second.bggId;
}

/** The listed maximum play time, or the minimum when no maximum is listed. */
function playTime(record: CollectionRecord): number | null {
  if (record.maxPlayTime !== null) {
    return record.maxPlayTime;
  }

  return record.minPlayTime;
}

function sortValue({
  record,
  sort,
}: {
  record: CollectionRecord;
  sort: Exclude<CollectionSort, "name">;
}): number | null {
  if (sort === "year") {
    return record.year;
  }
  if (sort === "rating") {
    return record.averageRating;
  }
  if (sort === "my-rating") {
    return record.userRating;
  }
  if (sort === "weight") {
    return record.weight;
  }
  if (sort === "time") {
    return playTime(record);
  }

  const unknownSort: never = sort;
  throw new Error(`Unknown collection sort: ${String(unknownSort)}`);
}

/**
 * The order of `query`: by the sorted value in its direction, a game missing it last either way,
 * and ties by name, then BGG id.
 */
function comparatorFor(
  query: Pick<CollectionQuery, "sort" | "direction">
): (first: CollectionRecord, second: CollectionRecord) => number {
  const sign = query.direction === "asc" ? 1 : -1;
  const { sort } = query;

  if (sort === "name") {
    return (first, second) => {
      const names = compareNames(first, second);
      if (names !== 0) {
        return sign * names;
      }

      return first.bggId - second.bggId;
    };
  }

  return (first, second) => {
    const firstValue = sortValue({ record: first, sort });
    const secondValue = sortValue({ record: second, sort });
    if (firstValue === secondValue) {
      return byName(first, second);
    }
    if (firstValue === null) {
      return 1;
    }
    if (secondValue === null) {
      return -1;
    }

    return sign * (firstValue - secondValue);
  };
}

function matchesPlayers({
  record,
  players,
}: {
  record: CollectionRecord;
  players: number;
}): boolean {
  const { minPlayers, maxPlayers } = record;
  if (minPlayers === null || maxPlayers === null) {
    return false;
  }
  if (players === PLAYERS_MAX) {
    return maxPlayers >= PLAYERS_MAX;
  }

  return minPlayers <= players && players <= maxPlayers;
}

function matchesOptimalPlayers({
  record,
  players,
}: {
  record: CollectionRecord;
  players: number;
}): boolean {
  const counts = record.bestPlayerCounts ?? [];
  if (players === PLAYERS_MAX) {
    return counts.some((count) => count >= PLAYERS_MAX);
  }

  return counts.includes(players);
}

function matchesPlayTime({
  record,
  range,
}: {
  record: CollectionRecord;
  range: PlayTimeRange;
}): boolean {
  const minutes = playTime(record);
  const { over, upTo } = PLAY_TIME_BOUNDS[range];

  return minutes !== null && over < minutes && minutes <= upTo;
}

function isInRange({
  value,
  range,
}: {
  value: number | null;
  range: FilterRange;
}): boolean {
  if (value === null) {
    return false;
  }

  return range.min <= value && value <= range.max;
}

function isRatedAtLeast({
  rating,
  minimum,
}: {
  rating: number | null;
  minimum: RatingMinimum;
}): boolean {
  return rating !== null && rating >= minimum;
}

/** The rating the rating filter reads: the owner's own vote, otherwise BGG's average. */
export function filterRatingOf(
  record: Pick<CollectionRecord, "userRating" | "averageRating">
): number | null {
  if (record.userRating !== null) {
    return record.userRating;
  }

  return record.averageRating;
}

/**
 * Whether a record passes the filters of `query`. A picked tag that no game of the
 * collection has is ignored, as any value of the address that means nothing here is.
 */
function matcherFor({
  query,
  tags,
}: {
  query: Omit<CollectionFilters, "search">;
  tags: readonly CollectionTag[];
}): (record: CollectionRecord) => boolean {
  const { players, optimalPlayers, playTime: playTimeRange } = query;
  const { weight, rating } = query;
  const known = new Set(tags.map(({ id }) => id));
  const picked = query.tags.filter((id) => known.has(id));

  return (record) => {
    if (players !== null && !matchesPlayers({ record, players })) {
      return false;
    }
    if (
      optimalPlayers !== null &&
      !matchesOptimalPlayers({ record, players: optimalPlayers })
    ) {
      return false;
    }
    if (
      playTimeRange !== null &&
      !matchesPlayTime({ record, range: playTimeRange })
    ) {
      return false;
    }
    if (!picked.every((id) => record.tagIds.includes(id))) {
      return false;
    }
    if (
      weight !== null &&
      !isInRange({ value: record.weight, range: weight })
    ) {
      return false;
    }
    if (
      rating !== null &&
      !isRatedAtLeast({ rating: filterRatingOf(record), minimum: rating })
    ) {
      return false;
    }

    return true;
  };
}

/** The base games of the collection each expansion is for, keyed by the expansion's id. */
function baseGamesByExpansion<Game extends CollectionRecord>(
  records: Game[]
): Map<number, Game[]> {
  const baseGames = new Map<number, Game>();
  for (const record of records) {
    if (!record.isExpansion) {
      baseGames.set(record.bggId, record);
    }
  }

  const byExpansion = new Map<number, Game[]>();
  for (const record of records) {
    if (record.isExpansion) {
      byExpansion.set(
        record.bggId,
        record.baseGameIds.flatMap((baseGameId) => {
          const baseGame = baseGames.get(baseGameId);
          return baseGame === undefined ? [] : [baseGame];
        })
      );
    }
  }

  return byExpansion;
}

/**
 * The base games `query` shows, in its order, each with its expansions on a chosen shelf. A base
 * game on a chosen shelf shows; so does, as a context entry, each base game of an expansion on a
 * chosen shelf when none of that expansion's base games is on one. Search and filters then apply
 * to both, so an expansion never brings in a base game they hide. `tags` are the
 * collection's, whose names the search reads. With no shelf chosen every base game shows.
 */
export function selectCollectionEntries<Game extends CollectionRecord>({
  records,
  tags,
  query,
}: {
  records: Game[];
  tags: readonly CollectionTag[];
  query: CollectionQuery;
}): CollectionEntry<Game>[] {
  const { shelves } = query;
  const basesOf = baseGamesByExpansion(records);
  const expansionsByBaseGame = new Map<number, Game[]>();
  const contextIds = new Set<number>();

  for (const record of records) {
    if (!(record.isExpansion && isOnChosenShelf({ record, shelves }))) {
      continue;
    }
    const baseGames = basesOf.get(record.bggId) ?? [];
    for (const baseGame of baseGames) {
      const listed = expansionsByBaseGame.get(baseGame.bggId);
      if (listed === undefined) {
        expansionsByBaseGame.set(baseGame.bggId, [record]);
      } else {
        listed.push(record);
      }
    }
    if (
      !baseGames.some((baseGame) =>
        isOnChosenShelf({ record: baseGame, shelves })
      )
    ) {
      for (const baseGame of baseGames) {
        contextIds.add(baseGame.bggId);
      }
    }
  }

  const onShelves = records
    .filter((record): record is BaseGameOf<Game> => !record.isExpansion)
    .filter(
      (record) =>
        isOnChosenShelf({ record, shelves }) || contextIds.has(record.bggId)
    );
  const shown = searchGames({
    games: onShelves,
    tags,
    search: query.search,
  })
    .filter(matcherFor({ query, tags }))
    .sort(comparatorFor(query));

  return shown.map((record) => ({
    record,
    isContext: !isOnChosenShelf({ record, shelves }),
    expansions: [...(expansionsByBaseGame.get(record.bggId) ?? [])].sort(
      byName
    ),
  }));
}

export interface ShelfCount {
  shelf: CollectionShelf;
  count: number;
}

/**
 * How many base games sit on each shelf, every shelf in shelf order. Expansions are not counted,
 * and nor are search and filters. A shelf that holds expansions alone counts the base games it
 * shows them under, so 0 means a shelf that shows nothing.
 */
export function countShelves(records: CollectionRecord[]): ShelfCount[] {
  const baseGames = records.filter((record) => !record.isExpansion);
  const basesOf = baseGamesByExpansion(records);

  return COLLECTION_SHELVES.map((shelf) => {
    const onShelf = baseGames.filter((record) => record.flags[shelf]).length;
    if (onShelf > 0) {
      return { shelf, count: onShelf };
    }
    const shownFor = records
      .filter((record) => record.isExpansion && record.flags[shelf])
      .flatMap((expansion) => basesOf.get(expansion.bggId) ?? []);

    return { shelf, count: new Set(shownFor).size };
  });
}

/** A tag in the rail's list, with how many of the shown shelves' games have it. */
export interface TagCount extends CollectionTag {
  count: number;
}

/**
 * The tags of the games the chosen shelves show, context entries included, by name, each with
 * how many of those games have it whatever the search and the filters, and any picked one of the
 * collection that none of them has.
 */
export function countTags({
  records,
  tags,
  query,
}: {
  records: CollectionRecord[];
  tags: readonly CollectionTag[];
  query: Pick<CollectionQuery, "shelves" | "tags">;
}): TagCount[] {
  const counts = new Map<number, number>();
  const shown = selectCollectionEntries({
    records,
    tags,
    query: { ...DEFAULT_COLLECTION_QUERY, shelves: query.shelves },
  });
  for (const { record } of shown) {
    for (const id of record.tagIds) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return tags
    .map(({ id, name }) => ({ id, name, count: counts.get(id) ?? 0 }))
    .filter(({ id, count }) => count > 0 || query.tags.includes(id))
    .sort((first, second) => NAME_COLLATOR.compare(first.name, second.name));
}

/** Where a base game sits in a collection's order. */
export interface CollectionPosition<Game extends CollectionRecord> {
  /** The query the order was taken from, which links on from the game carry. */
  query: CollectionQuery;
  entries: CollectionEntry<Game>[];
  /** The game's zero-based place in `entries`. */
  index: number;
}

/** The shelf a game the query leaves out is placed on: its first chosen shelf, else its first. */
function fallbackShelf({
  record,
  shelves,
}: {
  record: CollectionRecord;
  shelves: CollectionShelf[];
}): CollectionShelf | null {
  const chosen = shelves.find((shelf) => record.flags[shelf]);
  if (chosen !== undefined) {
    return chosen;
  }

  return firstShelfOf(record.flags);
}

function positionIn<Game extends CollectionRecord>({
  records,
  tags,
  query,
  bggId,
}: {
  records: Game[];
  tags: readonly CollectionTag[];
  query: CollectionQuery;
  bggId: number;
}): CollectionPosition<Game> | null {
  const entries = selectCollectionEntries({ records, tags, query });
  const index = entries.findIndex((entry) => entry.record.bggId === bggId);

  return index === -1 ? null : { query, entries, index };
}

/**
 * Where the base game `bggId` sits in the order `query` names, or null when it is not a base game
 * of the collection. A game the query leaves out (a stale link, one the search or filters hide) is
 * placed with no search or filter on its first chosen shelf, or on its own first shelf when it is
 * on none of them, keeping the sort and the view. A game on no shelf at all, shown only as the
 * context of an expansion, is placed on the chosen shelves with no search or filter, and so is any
 * game while no shelf is chosen.
 */
export function locateCollectionGame<Game extends CollectionRecord>({
  records,
  tags,
  query,
  bggId,
}: {
  records: Game[];
  tags: readonly CollectionTag[];
  query: CollectionQuery;
  bggId: number;
}): CollectionPosition<Game> | null {
  const record = records.find(
    (candidate) => candidate.bggId === bggId && !candidate.isExpansion
  );
  if (record === undefined) {
    return null;
  }

  const position = positionIn({ records, tags, query, bggId });
  if (position !== null) {
    return position;
  }

  const unfiltered = withoutSearchOrFilter(query);
  const shelf = fallbackShelf({ record, shelves: query.shelves });
  if (shelf === null || query.shelves.length === 0) {
    return positionIn({ records, tags, query: unfiltered, bggId });
  }

  return positionIn({
    records,
    tags,
    query: { ...unfiltered, shelves: [shelf] },
    bggId,
  });
}

/**
 * The expansions of the base game `baseGameId` that sit on a chosen shelf, by name. Empty when
 * the game is not a base game of the collection.
 */
export function ownerExpansionsOf<Game extends CollectionRecord>({
  records,
  query,
  baseGameId,
}: {
  records: Game[];
  query: Pick<CollectionQuery, "shelves">;
  baseGameId: number;
}): Game[] {
  const basesOf = baseGamesByExpansion(records);

  return records
    .filter(
      (record) =>
        record.isExpansion &&
        isOnChosenShelf({ record, shelves: query.shelves }) &&
        (basesOf.get(record.bggId) ?? []).some(
          (baseGame) => baseGame.bggId === baseGameId
        )
    )
    .sort(byName);
}

/**
 * The base games of the collection the expansion `expansionId` is for, by name. Empty when the
 * game is not an expansion of the collection.
 */
export function baseGamesOf<Game extends CollectionRecord>({
  records,
  expansionId,
}: {
  records: Game[];
  expansionId: number;
}): Game[] {
  const baseGames = baseGamesByExpansion(records).get(expansionId) ?? [];

  return [...baseGames].sort(byName);
}

/**
 * Whether any base game among `records` sits on a shelf, the content a collection's page needs to
 * be indexed or listed in the sitemap.
 */
export function hasShelvedBaseGame(
  records: readonly Pick<CollectionRecord, "isExpansion" | "flags">[]
): boolean {
  return records.some(
    (record) => !record.isExpansion && firstShelfOf(record.flags) !== null
  );
}

/**
 * Whether a collection's page may be indexed: not with a search or a filter, and not when no
 * base game of the collection sits on any shelf, unless its first sync is still running and
 * nothing has landed, which says nothing yet about the collection.
 */
export function isCollectionIndexable({
  query,
  records,
  firstSyncRunning,
}: {
  query: CollectionQuery;
  records: CollectionRecord[];
  /** Whether a sync of a collection never stored to the end is waiting or running. */
  firstSyncRunning: boolean;
}): boolean {
  if (hasSearchOrFilter(query)) {
    return false;
  }
  if (hasShelvedBaseGame(records)) {
    return true;
  }

  return firstSyncRunning;
}

/**
 * The query string a link beside an open game is followed with. The link was written for the state
 * `rendered`, and names other shelves and filters where that state leaves the open game out; the
 * rail may have moved on to `current` since. So the link's shelves and filters hold while the
 * rail's are still the ones it was written for, and the sort and the view are the rail's.
 */
export function followedSearch({
  link,
  rendered,
  current,
}: {
  link: string;
  rendered: string;
  current: string;
}): string {
  const now = parseCollectionQuery(new URLSearchParams(current));
  const then = parseCollectionQuery(new URLSearchParams(rendered));
  const { sort, direction, view } = now;
  if (
    collectionQueryString({ ...then, sort, direction, view }) !==
    collectionQueryString(now)
  ) {
    return current;
  }

  return collectionQueryString({
    ...parseCollectionQuery(new URLSearchParams(link)),
    sort,
    direction,
    view,
  });
}
