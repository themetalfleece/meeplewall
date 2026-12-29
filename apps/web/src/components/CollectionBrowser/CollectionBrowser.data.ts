import {
  COLLECTION_SHELVES,
  type CollectionShelf,
} from "@meeplewall/db/shelves";
import {
  COLLECTION_SORTS,
  COLLECTION_VIEWS,
  type CollectionQuery,
  type CollectionSort,
  type CollectionView,
  collectionQueryString,
  DEFAULT_COLLECTION_QUERY,
  defaultDirection,
  type FilterRange,
  PLAY_TIME_RANGES,
  type PlayTimeRange,
  selectCollectionEntries,
  withoutSearchOrFilter,
} from "@/lib/collection/collection-state";
import type { CollectionCard } from "@/lib/collection/collections";
import { type CountedNoun, formatCounted } from "@/lib/display/format";
import { ANY_PLAYERS } from "./CollectionBrowser.constants";
import type {
  ClickModifiers,
  EmptyStateKind,
  RailShelf,
} from "./CollectionBrowser.types";

const GAMES: CountedNoun = { one: "game", other: "games" };
const TAGS: CountedNoun = { one: "tag", other: "tags" };

const SCALE_VALUE_FORMAT = new Intl.NumberFormat("en", {
  maximumFractionDigits: 1,
});

/** How a number of games reads: `1 game`, `1,284 games`. */
export function describeGameCount(count: number): string {
  return formatCounted({ count, noun: GAMES });
}

/** How the tag list says how many it holds: `1 tag`, `12 tags`. */
export function describeTagCount(count: number): string {
  return formatCounted({ count, noun: TAGS });
}

/**
 * The chosen shelves once `shelf` is checked or unchecked, in shelf order. Unchecking the last
 * leaves none, which shows the whole collection.
 */
export function toggleShelf({
  shelves,
  shelf,
  checked,
}: {
  shelves: readonly CollectionShelf[];
  shelf: CollectionShelf;
  checked: boolean;
}): CollectionShelf[] {
  return COLLECTION_SHELVES.filter((candidate) => {
    if (candidate === shelf) {
      return checked;
    }

    return shelves.includes(candidate);
  });
}

/**
 * Which message the view shows when `query` shows no game: the chosen shelves' one when no game
 * is on them even without search and filters, which wins, else the filters' one. Null when a game
 * shows.
 */
export function emptyStateOf({
  items,
  query,
  shownCount,
}: {
  items: CollectionCard[];
  query: CollectionQuery;
  shownCount: number;
}): EmptyStateKind {
  if (shownCount > 0) {
    return null;
  }
  const onShelves = selectCollectionEntries({
    records: items,
    // Nothing is searched or filtered by a tag here.
    tags: [],
    query: withoutSearchOrFilter(query),
  });

  return onShelves.length === 0 ? "shelves" : "filters";
}

/** The sort a select's value names, or null when it names none. */
export function sortFromValue(value: string): CollectionSort | null {
  return COLLECTION_SORTS.find((sort) => sort === value) ?? null;
}

/** The query once the visitor picks `sort`, which takes its own direction. */
export function withSort({
  query,
  sort,
}: {
  query: CollectionQuery;
  sort: CollectionSort;
}): CollectionQuery {
  return { ...query, sort, direction: defaultDirection(sort) };
}

/** The direction the direction toggle turns `query` to. */
export function reversedDirection(
  query: Pick<CollectionQuery, "direction">
): CollectionQuery["direction"] {
  return query.direction === "asc" ? "desc" : "asc";
}

/** The players count a select's value names, or null for any or a value it does not list. */
export function playersFromValue(value: string): number | null {
  if (!/^(?:[1-9]|10)$/.test(value)) {
    return null;
  }

  return Number(value);
}

/** The players select's value for a count, or "Any" for none. */
export function playersValue(players: number | null): string {
  return players === null ? ANY_PLAYERS : String(players);
}

/** The play time range a select's value names, or null for any or a value it does not list. */
export function playTimeFromValue(value: string): PlayTimeRange | null {
  return PLAY_TIME_RANGES.find((range) => range === value) ?? null;
}

/** The picked tags once `tagId` is checked or unchecked, in id order. */
export function toggleTag({
  picked,
  tagId,
  checked,
}: {
  picked: readonly number[];
  tagId: number;
  checked: boolean;
}): number[] {
  const others = picked.filter((id) => id !== tagId);

  return checked
    ? [...others, tagId].sort((first, second) => first - second)
    : others;
}

/**
 * The picked tags once the open game's tag for `tagId` is pressed: that one alone in
 * place of the others, or, where it was picked, the others without it, so a second press takes it back.
 */
export function pressTag({
  picked,
  tagId,
}: {
  picked: readonly number[];
  tagId: number;
}): number[] {
  return picked.includes(tagId) ? picked.filter((id) => id !== tagId) : [tagId];
}

/** The filter a slider's range sets: none when it spans the whole scale. */
export function rangeFilter({
  range,
  scale,
}: {
  range: FilterRange;
  scale: FilterRange;
}): FilterRange | null {
  if (range.min === scale.min && range.max === scale.max) {
    return null;
  }

  return { min: range.min, max: range.max };
}

/** Where a slider's thumbs sit for a filter: at the ends of the scale for none. */
export function sliderRange({
  filter,
  scale,
}: {
  filter: FilterRange | null;
  scale: FilterRange;
}): FilterRange {
  return filter ?? { min: scale.min, max: scale.max };
}

/** A value on a filter's scale as it reads: `1.5`, `3`. */
export function formatScaleValue(value: number): string {
  return SCALE_VALUE_FORMAT.format(value);
}

/** A filter's range as it reads beside its slider: `1.5 to 3`, or `Any` for none. */
export function describeRange(filter: FilterRange | null): string {
  if (filter === null) {
    return "Any";
  }

  return `${formatScaleValue(filter.min)} to ${formatScaleValue(filter.max)}`;
}

/**
 * The picked ids the collection has a tag for, since the filter ignores any other an address
 * names. Every one, while the collection's tags are not known yet.
 */
export function knownPicks({
  picked,
  tags,
}: {
  picked: readonly number[];
  tags: readonly { id: number }[] | null;
}): number[] {
  return picked.filter(
    (id) => tags === null || tags.some((known) => known.id === id)
  );
}

/** How many of the rail's filters are set, each picked tag counting as one. */
export function countFilters(query: CollectionQuery): number {
  const single = [
    query.players,
    query.optimalPlayers,
    query.playTime,
    query.weight,
    query.rating,
  ].filter((filter) => filter !== null);

  return single.length + query.tags.length;
}

/** What the phone's button that opens the filters says, with how many are set. */
export function filtersToggleLabel(query: CollectionQuery): string {
  const count = countFilters(query);

  return count === 0 ? "Sort and filter" : `Sort and filter (${count})`;
}

/** What the tag dialog says of its picks: `2 selected, 14 games`. */
export function describeTagPicks({
  pickedCount,
  gameCount,
}: {
  pickedCount: number;
  gameCount: number;
}): string {
  return `${pickedCount} selected, ${describeGameCount(gameCount)}`;
}

/** Whether the query sets a sort, a direction or a filter of its own, beyond the defaults. */
export function hasSortOrFilter(query: CollectionQuery): boolean {
  return (
    query.sort !== DEFAULT_COLLECTION_QUERY.sort ||
    query.direction !== defaultDirection(query.sort) ||
    countFilters(query) > 0
  );
}

/**
 * Whether a click is a plain one the page may handle itself. A click with a modifier or another
 * button opens the link where the visitor asked, such as a new tab.
 */
export function isPlainClick(click: ClickModifiers): boolean {
  return (
    click.button === 0 &&
    !click.metaKey &&
    !click.ctrlKey &&
    !click.shiftKey &&
    !click.altKey
  );
}

/** The address of the collection page at `pathname` in the state `query`, keeping `hash`. */
export function collectionAddress({
  pathname,
  query,
  hash,
}: {
  pathname: string;
  query: CollectionQuery;
  hash: string;
}): string {
  return `${pathname}${collectionQueryString(query)}${hash}`;
}

/** The rail's shelves: their counts once games are stored, and none while a first sync runs. */
export function railShelvesOf({
  shelves,
  isStored,
}: {
  shelves: readonly RailShelf[];
  isStored: boolean;
}): readonly RailShelf[] {
  if (isStored) {
    return shelves;
  }

  return shelves.map((shelf) => ({ ...shelf, count: null }));
}

/**
 * Whether the rail lists `shelf`: one that shows a game, or a chosen one whatever it holds, so it
 * can be unticked. Until the counts are known, _Owned_ stands in for the shelves that may come.
 */
export function isShelfListed({
  shelf,
  chosen,
}: {
  shelf: RailShelf;
  chosen: readonly CollectionShelf[];
}): boolean {
  if (chosen.includes(shelf.shelf)) {
    return true;
  }

  return shelf.count === null ? shelf.shelf === "owned" : shelf.count > 0;
}

/** The view a stored value names, or null for none or one this page does not know. */
export function parseStoredView(raw: string | null): CollectionView | null {
  return COLLECTION_VIEWS.find((view) => view === raw) ?? null;
}

/**
 * The state a page opens in once the device's stored view is taken up: the address's own, with
 * the stored view only when the address names no valid view, so a link that names a view, the
 * column included, shows the view it names.
 */
export function withStoredView({
  query,
  stored,
}: {
  query: CollectionQuery;
  stored: CollectionView | null;
}): CollectionQuery {
  if (stored === null || query.view !== null) {
    return query;
  }

  return { ...query, view: stored };
}
