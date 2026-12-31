import {
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  use,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CollectionShelf } from "@meeplewall/db/shelves";
import {
  CancelOpeningContext,
  GameOpeningContext,
  HeldNavigationsContext,
  TagPicksContext,
  takeOverClosingNavigation,
} from "@/components/CollectionSplit/CollectionSplit.hooks";
import { viewScaleOf } from "@/components/CollectionViews/CollectionViews.data";
import {
  isAnotherStateOnItsWay,
  noteNavigation,
  noteRoutedState,
} from "@/components/GameSheet/GameSheet.hooks";
import {
  type CollectionTag,
  searchTags,
} from "@/lib/collection/collection-search";
import { CollectionSelection } from "@/lib/collection/collection-selection";
import {
  type CollectionQuery,
  type CollectionView,
  collectionQueryString,
  countTags,
  type FilterRange,
  parseCollectionQuery,
  parseRatingMinimum,
  shownView,
  type TagCount,
  WEIGHT_SCALE,
  withoutSearchOrFilter,
} from "@/lib/collection/collection-state";
import type { CollectionCard } from "@/lib/collection/collections";
import { isNarrowScreen } from "@/lib/display/narrow-screen";
import { pinnedBarHeight } from "@/lib/display/pinned-bar";
import { useStillPage } from "@/lib/display/still-page";
import { isTouchFirst } from "@/lib/display/touch";
import { warnStorageWriteFailed } from "@/lib/errors/storage-write-warning";
import {
  collectionPathOf,
  isSameCollectionPath,
} from "@/lib/navigation/route-params";
import {
  COLLECTION_VIEW_STORAGE_KEY,
  COPIED_SHOWN_MS,
  RAIL_IDS,
  SETTLE_DELAY_MS,
  VIEW_LABELS,
} from "./CollectionBrowser.constants";
import {
  collectionAddress,
  describeGameCount,
  emptyStateOf,
  isPlainClick,
  isShelfListed,
  parseStoredView,
  playersFromValue,
  playTimeFromValue,
  pressTag,
  rangeFilter,
  reversedDirection,
  sortFromValue,
  toggleShelf,
  toggleTag,
  withSort,
  withStoredView,
} from "./CollectionBrowser.data";
import type {
  CollectionBrowserState,
  CopyLinkProps,
  FilterDialogProps,
  LiveAnnouncement,
  PendingAddress,
  QueryChangeKind,
  RailHandlers,
  ShelfCheckProps,
  TagDialogProps,
  TagFilterProps,
  TagSearch,
  ViewPickHandler,
} from "./CollectionBrowser.types";
import { keepReloadPlace, returnToReloadPlace } from "./ReloadPlace";

/** The path a rail write goes on: the collection's own while its game closes, else `pathname`. */
function addressPathname({
  pathname,
  isClosing,
}: {
  pathname: string;
  isClosing: boolean;
}): string {
  const path = collectionPathOf(pathname);
  if (!isClosing || path === null) {
    return pathname;
  }

  return path.collection;
}

/** The query string of `address`, as the router's search params give it. */
function searchKeyOf(address: string): string {
  return new URL(address, window.location.origin).searchParams.toString();
}

/** Whether two states write the same address, so neither shows anything the other does not. */
function isSameState({
  first,
  second,
}: {
  first: CollectionQuery;
  second: CollectionQuery;
}): boolean {
  const at = { pathname: "", hash: "" };

  return (
    collectionAddress({ ...at, query: first }) ===
    collectionAddress({ ...at, query: second })
  );
}

/** The view the device keeps, or null where it keeps none or storage cannot be read. */
function readStoredView(): CollectionView | null {
  try {
    return parseStoredView(
      window.localStorage.getItem(COLLECTION_VIEW_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

/**
 * Keeps the view the visitor picked for the next collection; a browser that refuses keeps none,
 * and the refusal is logged once a page.
 */
function writeStoredView(view: CollectionView): void {
  try {
    window.localStorage.setItem(COLLECTION_VIEW_STORAGE_KEY, view);
  } catch (error) {
    // Storage is full or blocked: the view still changes, it is only not remembered.
    warnStorageWriteFailed({ storageKey: COLLECTION_VIEW_STORAGE_KEY, error });
  }
}

/** Whether `pathname` is the collection the page loaded on, or a game open within it. */
function isSameCollection({
  pathname,
  loaded,
}: {
  pathname: string;
  loaded: string | null;
}): boolean {
  const here = collectionPathOf(pathname);
  const start = loaded === null ? null : collectionPathOf(loaded);

  return (
    here !== null &&
    start !== null &&
    isSameCollectionPath({ first: here, second: start })
  );
}

/**
 * The state the address names, from the router's view of it, so the request render reads the
 * same address as the browser. `key` is the query string, which says when it changed.
 */
function useAddressQuery(): { key: string; query: CollectionQuery } {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  const query = parseCollectionQuery(new URLSearchParams(key));

  return { key, query };
}

/**
 * Once the page loads: takes up the state the address names where it differs from the one the
 * page was rendered in, as when Back returns to a page Next kept from an earlier state, with the
 * view the device keeps when the address names none, then rewrites the address to its plain form
 * without a new history entry, so a link holding defaults, junk or repeats reads as the state it
 * opened, and a stored view shows in the address. It runs in a layout effect, so the hydrated
 * page's first paint draws the stored view; the server's HTML, painted before hydration, still
 * shows the column, since the server cannot read the device's storage. Returns the pathname the
 * page loaded on, which the history handler checks.
 */
function useAddressOnLoad({
  query,
  takeUp,
}: {
  query: CollectionQuery;
  takeUp: (query: CollectionQuery) => void;
}): RefObject<string | null> {
  const loadedPathname = useRef<string | null>(null);
  const { renderedSearch } = use(HeldNavigationsContext);
  const takeUpAddress = useEffectEvent(() => {
    const { pathname, search, hash } = window.location;
    loadedPathname.current = pathname;
    const opened = withStoredView({
      query: parseCollectionQuery(new URLSearchParams(search)),
      stored: readStoredView(),
    });
    if (!isSameState({ first: opened, second: query })) {
      takeUp(opened);
    }
    const plain = collectionQueryString(opened);
    if (plain !== search) {
      renderedSearch.write({
        address: `${pathname}${plain}${hash}`,
        mode: "replace",
      });
    }
  });

  useLayoutEffect(() => {
    takeUpAddress();
  }, []);

  return loadedPathname;
}

/**
 * On a phone, whose search and filters stay in reach however far the games are scrolled, puts the
 * list's start back under them once a change makes another list, which would else show from its
 * middle or its end. Beside the games, and with the start in sight, it moves nothing.
 */
function showListStart(view: HTMLElement | null): void {
  if (view === null || !isNarrowScreen()) {
    return;
  }
  if (view.getBoundingClientRect().top < pinnedBarHeight()) {
    view.scrollIntoView({ block: "start", behavior: "instant" });
  }
}

/**
 * The collection's state in the browser: the query the rail sets, the games it shows from the
 * whole list the page was sent, and the address and live region that follow it. The first render
 * shows the state the address names, as the server did. A shelf, the sort, the direction, the
 * play time, a tag (one pressed on the open game too) and clearing the filters each add a
 * history entry and announce the count at once; typing replaces the entry and announces once it
 * pauses for `SETTLE_DELAY_MS`; a slider, the two player counts and the rating, whose arrow keys
 * pass every choice on the way,
 * announce at once and add one entry once they rest. Back and forward bring their state back,
 * and so does a link the router follows to another state, such as a game opened beside the
 * collection with its own.
 */
export function useCollectionBrowser({
  items,
  tags,
  viewRef,
}: {
  items: CollectionCard[] | null;
  tags: CollectionTag[];
  /** The view that holds the games. */
  viewRef: RefObject<HTMLElement | null>;
}): CollectionBrowserState {
  const address = useAddressQuery();
  const initialQuery = address.query;
  const [query, setQuery] = useState(initialQuery);
  const router = useRouter();
  const opening = use(GameOpeningContext);
  const held = use(HeldNavigationsContext);
  const cancelOpening = use(CancelOpeningContext);
  const tagPicks = use(TagPicksContext);
  // The address the state last took up. The rail's own writes reach it naming the state already
  // shown, so only an address that names another state changes it.
  const [takenAddress, setTakenAddress] = useState(address.key);
  const [announcement, setAnnouncement] = useState<LiveAnnouncement>({
    text: "",
    key: 0,
  });
  // The query string the rail last wrote. A write the router lands after the visitor typed on
  // names a state already passed, so it is not taken up.
  const [writtenKey, setWrittenKey] = useState<string | null>(null);
  if (address.key !== takenAddress) {
    setTakenAddress(address.key);
    if (
      address.key !== writtenKey &&
      !isSameState({ first: address.query, second: query })
    ) {
      setQuery(address.query);
      setWrittenKey(null);
      // A state the visitor did not pick here speaks no count, and an earlier one no longer holds.
      setAnnouncement((previous) => ({ text: "", key: previous.key }));
    }
  }
  const stateSearch = collectionQueryString(query);
  const pending = useRef<PendingAddress | null>(null);
  // Only a state the address has or is given at once: one still held gets its own history entry,
  // which a game closed meanwhile must not write for it.
  useLayoutEffect(() => {
    if (pending.current === null) {
      held.noteSearch(stateSearch);
    }
  }, [held, stateSearch]);
  useLayoutEffect(
    () => () => {
      held.noteSearch(null);
    },
    [held]
  );
  const searchRef = useRef<HTMLInputElement>(null);
  // The state a history step brought back, or the load took up, drawn at once: the list then never shows the state
  // it left for a moment, which would lay the split out short around the game's pane.
  const [restoredQuery, setRestoredQuery] = useState<CollectionQuery | null>(
    null
  );
  // The field answers each key, and the view picker each press, at once; the whole list is ordered
  // or drawn again when React has time.
  const laggingQuery = useDeferredValue(query);
  const deferredQuery = restoredQuery === query ? query : laggingQuery;
  const [selection] = useState(() => new CollectionSelection<CollectionCard>());
  // The list is memoised by hand though the React Compiler runs: it re-orders every game, on every
  // key typed, and the compiler skips a component it cannot compile without failing the build.
  const { entries, emptyState } = useMemo(() => {
    if (items === null) {
      return { entries: [], emptyState: null };
    }
    const shown = selection.select({
      records: items,
      tags,
      query: deferredQuery,
    });

    return {
      entries: shown,
      emptyState: emptyStateOf({
        items,
        query: deferredQuery,
        shownCount: shown.length,
      }),
    };
  }, [items, tags, deferredQuery, selection]);
  // Only a shelf or a pick changes the list, so typing in the search counts nothing again.
  const { shelves: chosenShelves, tags: pickedTags } = query;
  const tagCounts = useMemo(
    () =>
      tags.length === 0
        ? null
        : countTags({
            records: items ?? [],
            tags,
            query: { shelves: chosenShelves, tags: pickedTags },
          }),
    [items, tags, chosenShelves, pickedTags]
  );

  const scale = useMemo(() => viewScaleOf(items ?? []), [items]);

  /** Shows `next` in the render this starts, its list with it, rather than after a deferred one. */
  function takeUpAtOnce(next: CollectionQuery): void {
    setQuery(next);
    setRestoredQuery(next);
  }

  const loadedPathname = useAddressOnLoad({
    query,
    takeUp: takeUpAtOnce,
  });

  /** Announces the count `next` shows, after the view's name where the visitor picked a view. */
  function announce({
    next,
    view = null,
  }: {
    next: CollectionQuery;
    view?: CollectionView | null;
  }): void {
    if (items === null) {
      return;
    }
    const count = selection.select({
      records: items,
      tags,
      query: next,
    }).length;
    const countText = describeGameCount(count);
    setAnnouncement((previous) => ({
      text: view === null ? countText : `${VIEW_LABELS[view]}, ${countText}`,
      key: previous.key + 1,
    }));
  }

  /**
   * Writes `next` into the address, adding a history entry or replacing the current one. On the
   * collection alone the history is written directly, since nothing else on the page reads it.
   * With a game open the router writes it, without scrolling, so the pane's links, which carry
   * the state, follow it; the pane keeps focus where it is. `isHistoryOnly` writes the history
   * directly on any route, for a write that must land before a link the router follows next.
   * A game on its way that the address does not name yet, a failed one too, is given up, since
   * the write takes its place in the router; one whose address the page already has keeps its
   * notice and is asked for again at once.
   */
  function writeAddress({
    query: next,
    mode,
    isHistoryOnly = false,
  }: {
    query: CollectionQuery;
    mode: PendingAddress["mode"];
    isHistoryOnly?: boolean;
  }): void {
    const { pathname, search, hash } = window.location;
    // First, since the write gives up a game on its way for the address in this state.
    held.noteSearch(collectionQueryString(next));
    // A game the visitor is closing stays closed: the state goes on the collection's address. A
    // write before a link stays on the address as it is, for the link to take over from.
    const isClosing = !isHistoryOnly && takeOverClosingNavigation();
    const written = collectionAddress({
      pathname: addressPathname({ pathname, isClosing }),
      query: next,
      hash,
    });
    // The address may have it only until the router lands an earlier write, or a game's link that
    // carries the state before this one, which this write replaces.
    const here = `${pathname}${search}${hash}`;
    if (written === here && !isAnotherStateOnItsWay()) {
      return;
    }
    setWrittenKey(searchKeyOf(written));
    const openGame = collectionPathOf(pathname)?.gameSegment;
    if (openGame === null || openGame === undefined || isHistoryOnly) {
      if (!isHistoryOnly) {
        cancelOpening({ isAddressWrittenNext: true });
      }
      held.renderedSearch.write({ address: written, mode });
      noteRoutedState(null);
      return;
    }

    // Notes the write as a navigation that keeps the game open, unless it closes the game. Another
    // game on its way from this one is given up, since the write takes its place too; a close has
    // done so, and giving it up again would bring the closing sheet back.
    if (!isClosing) {
      cancelOpening({ isAddressWrittenNext: true });
    }
    opening.record({ source: "rail", focused: document.activeElement });
    if (!isClosing) {
      noteNavigation();
    }
    held.renderedSearch.forget();
    const { pathname: routedPathname, search: routedSearch } = new URL(
      written,
      window.location.href
    );
    noteRoutedState({ pathname: routedPathname, search: routedSearch });
    // A close's write goes through the router, which still has the game, and adds an entry, so
    // the game's own stays in the history for Back.
    if (mode === "push" || isClosing) {
      router.push(written, { scroll: false });
    } else {
      router.replace(written, { scroll: false });
    }
    // The new state's page shares what a request held for the old one was to fill in.
    void held.retry();
  }

  function cancelPending(): void {
    if (pending.current !== null) {
      clearTimeout(pending.current.timer);
      pending.current = null;
    }
  }

  /**
   * Writes a held address now, as Enter or leaving for another page asks. Before a link, the
   * history is written at once, since the router would drop a write of its own that the link's
   * navigation overtakes.
   */
  function flushPending({
    isBeforeLink = false,
  }: {
    isBeforeLink?: boolean;
  } = {}): void {
    const held = pending.current;
    if (held === null) {
      return;
    }
    cancelPending();
    writeAddress({ query, mode: held.mode, isHistoryOnly: isBeforeLink });
    if (held.announces) {
      announce({ next: query });
    }
  }

  function settle({
    next,
    mode,
    announces,
  }: {
    next: CollectionQuery;
    mode: PendingAddress["mode"];
    announces: boolean;
  }): void {
    const previous = pending.current;
    cancelPending();
    // A burst that began with a history entry keeps it; one held announcement is still owed.
    const settledMode = previous?.mode === "push" ? "push" : mode;
    const settledAnnounces = announces || previous?.announces === true;
    pending.current = {
      mode: settledMode,
      announces: settledAnnounces,
      timer: setTimeout(() => {
        pending.current = null;
        writeAddress({ query: next, mode: settledMode });
        if (settledAnnounces) {
          announce({ next });
        }
      }, SETTLE_DELAY_MS),
    };
  }

  function changeQuery({
    next,
    kind,
    pickedView = null,
  }: {
    next: CollectionQuery;
    kind: QueryChangeKind;
    /** The view the visitor picked, which the count's announcement names. */
    pickedView?: CollectionView | null;
  }): void {
    setQuery(next);
    if (kind === "picking") {
      cancelPending();
      writeAddress({ query: next, mode: "push" });
      announce({ next, view: pickedView });
      return;
    }
    if (kind === "sliding") {
      announce({ next });
      settle({ next, mode: "push", announces: false });
      return;
    }
    if (kind === "typing") {
      settle({ next, mode: "replace", announces: true });
      return;
    }

    const unknownKind: never = kind;
    throw new Error(`Unknown query change: ${String(unknownKind)}`);
  }

  /** A change made in the rail, which the list shows from its start. */
  function changeFromRail(change: {
    next: CollectionQuery;
    kind: QueryChangeKind;
  }): void {
    changeQuery(change);
    showListStart(viewRef.current);
  }

  const handlePopState = useEffectEvent(() => {
    // Back to another route fires here before this page goes; its address is not this page's.
    // A game open in the collection's pane is the same collection.
    if (
      !isSameCollection({
        pathname: window.location.pathname,
        loaded: loadedPathname.current,
      })
    ) {
      return;
    }
    cancelPending();
    noteRoutedState(null);
    // The step ends what was written before it, whose address a link may name again.
    setWrittenKey(null);
    const next = parseCollectionQuery(
      new URLSearchParams(window.location.search)
    );
    takeUpAtOnce(next);
    held.noteSearch(collectionQueryString(next));
    // An entry in another view names it before the count, as a pick does.
    const view = shownView(next);
    announce({ next, view: view === shownView(query) ? null : view });
  });
  // Listened to once for the page's life: a listener put back on each render can be taken off by
  // a render another popstate listener runs first, and would then miss the step.
  useEffect(() => {
    function listen() {
      handlePopState();
    }
    window.addEventListener("popstate", listen);
    return () => {
      window.removeEventListener("popstate", listen);
    };
  }, []);

  // A link followed while a write is held, such as a game's card clicked within the pause after
  // typing, writes it first, so Back returns to the state the visitor left. It listens on the
  // window in the capture phase, so it runs before every listener on the document, the router's
  // and the collection's own link handling included. A link that opens a new tab leaves the
  // visitor here, so the write settles in its own time. Unmounting only drops the timer: by then
  // the address may already be the next page's.
  useEffect(() => {
    function handleLinkClick(event: globalThis.MouseEvent) {
      if (
        event.target instanceof Element &&
        event.target.closest('a[href]:not([target="_blank"])') !== null
      ) {
        flushPending({ isBeforeLink: true });
      }
    }

    window.addEventListener("click", handleLinkClick, { capture: true });
    return () => {
      window.removeEventListener("click", handleLinkClick, { capture: true });
    };
  });

  useEffect(
    () => () => {
      if (pending.current !== null) {
        clearTimeout(pending.current.timer);
        pending.current = null;
      }
    },
    []
  );

  function handleShelfToggle({
    shelf,
    checked,
  }: {
    shelf: CollectionShelf;
    checked: boolean;
  }) {
    changeFromRail({
      next: {
        ...query,
        shelves: toggleShelf({ shelves: query.shelves, shelf, checked }),
      },
      kind: "picking",
    });
  }

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    changeFromRail({
      next: { ...query, search: event.target.value },
      kind: "typing",
    });
  }

  function handleSortChange(event: ChangeEvent<HTMLSelectElement>) {
    const sort = sortFromValue(event.target.value);
    if (sort === null) {
      return;
    }
    changeFromRail({ next: withSort({ query, sort }), kind: "picking" });
  }

  function handleDirectionClick() {
    changeFromRail({
      next: { ...query, direction: reversedDirection(query) },
      kind: "picking",
    });
  }

  function handlePlayersChange(event: ChangeEvent<HTMLInputElement>) {
    changeFromRail({
      next: { ...query, players: playersFromValue(event.target.value) },
      kind: "sliding",
    });
  }

  function handleOptimalPlayersChange(event: ChangeEvent<HTMLInputElement>) {
    changeFromRail({
      next: { ...query, optimalPlayers: playersFromValue(event.target.value) },
      kind: "sliding",
    });
  }

  function handlePlayTimeChange(event: ChangeEvent<HTMLSelectElement>) {
    changeFromRail({
      next: { ...query, playTime: playTimeFromValue(event.target.value) },
      kind: "picking",
    });
  }

  function handleTagToggle({
    tagId,
    checked,
  }: {
    tagId: number;
    checked: boolean;
  }) {
    changeFromRail({
      next: {
        ...query,
        tags: toggleTag({
          picked: query.tags,
          tagId,
          checked,
        }),
      },
      kind: "picking",
    });
  }

  function handleWeightChange(range: FilterRange) {
    changeFromRail({
      next: { ...query, weight: rangeFilter({ range, scale: WEIGHT_SCALE }) },
      kind: "sliding",
    });
  }

  function handleRatingChange(event: ChangeEvent<HTMLInputElement>) {
    changeFromRail({
      next: { ...query, rating: parseRatingMinimum(event.target.value) },
      kind: "sliding",
    });
  }

  // A tag pressed on the open game's page, which stays open beside what it leaves.
  const handleTagPick = useEffectEvent((tagId: number) => {
    changeQuery({
      next: {
        ...query,
        tags: pressTag({ picked: query.tags, tagId }),
      },
      kind: "picking",
    });
  });
  useEffect(() => tagPicks.listen((tagId) => handleTagPick(tagId)), [tagPicks]);
  useEffect(() => {
    tagPicks.publish(query.tags);

    return () => tagPicks.publish(null);
  }, [tagPicks, query.tags]);

  function handleClearFilters(event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainClick(event)) {
      return;
    }
    event.preventDefault();
    changeFromRail({ next: withoutSearchOrFilter(query), kind: "picking" });
    searchRef.current?.focus();
  }

  // A view link opens its address in a new tab on a modified click; a plain one changes the view
  // in place and keeps it for the next collection.
  function handleViewPick({
    view,
    event,
  }: {
    view: CollectionView;
    event: MouseEvent<HTMLAnchorElement>;
  }) {
    if (!isPlainClick(event)) {
      return;
    }
    event.preventDefault();
    writeStoredView(view);
    changeQuery({
      next: { ...query, view },
      kind: "picking",
      pickedView: view,
    });
  }

  function handleSearchClear() {
    changeFromRail({ next: { ...query, search: "" }, kind: "picking" });
  }

  // The list already shows the search, so Enter owes only a held address write. The Enter that
  // ends an input method's composition is part of the typing.
  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      flushPending();
    }
  }

  return {
    query,
    shownQuery: deferredQuery,
    entries,
    tagCounts,
    scale,
    emptyState,
    announcement,
    handleViewPick,
    searchRef,
    handlers: {
      handleShelfToggle,
      handleSearchChange,
      handleSearchClear,
      handleSearchKeyDown,
      handleSortChange,
      handleDirectionClick,
      handlePlayersChange,
      handleOptimalPlayersChange,
      handlePlayTimeChange,
      handleTagToggle,
      handleWeightChange,
      handleRatingChange,
      handleClearFilters,
    },
  };
}

/**
 * A shelf check's change handler, which tells the rail which shelf was checked or unchecked. An
 * empty shelf leaves the rail once unchecked, so the group of shelves takes over its focus.
 */
export function useShelfCheck({
  shelf,
  onToggle,
}: Pick<ShelfCheckProps, "shelf" | "onToggle">): (
  event: ChangeEvent<HTMLInputElement>
) => void {
  return (event) => {
    const { checked } = event.target;
    onToggle({ shelf: shelf.shelf, checked });
    if (!checked && !isShelfListed({ shelf, chosen: [] })) {
      event.target.closest("fieldset")?.focus();
    }
  };
}

/** A tag check's change handler, which tells the rail which tag was picked or unpicked. */
export function useTagCheck({
  tagId,
  onToggle,
}: {
  tagId: number;
  onToggle: RailHandlers["handleTagToggle"];
}): (event: ChangeEvent<HTMLInputElement>) => void {
  return (event) => onToggle({ tagId, checked: event.target.checked });
}

/**
 * The tag list's search field, and the tags it leaves with every picked one. The count
 * is announced once typing pauses. An unpicked tag that leaves the list with its tick takes
 * the focus with it, so the field takes it over, or the title on a touch screen.
 */
export function useTagSearch({
  dialogRef,
  tags,
  picked,
  onToggle,
  onClosed,
}: Pick<
  TagDialogProps,
  "dialogRef" | "tags" | "picked" | "onToggle" | "onClosed"
>): TagSearch {
  useModalDialog(dialogRef);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [announcement, setAnnouncement] = useState<number | null>(null);

  useEffect(() => () => window.clearTimeout(settleTimer.current), []);

  /** The tags `text` finds, and every picked one. */
  function listFor(text: string): TagCount[] {
    const found = new Set(searchTags({ tags, search: text }));

    return tags.filter((tag) => found.has(tag) || picked.includes(tag.id));
  }

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    const text = event.target.value;
    setSearch(text);
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      setAnnouncement(text.trim() === "" ? null : listFor(text).length);
    }, SETTLE_DELAY_MS);
  }

  function handleClosed() {
    window.clearTimeout(settleTimer.current);
    setSearch("");
    setAnnouncement(null);
    onClosed();
  }

  /** The field takes focus, or on a touch screen the title, so no keyboard covers the list. */
  function focusSearch() {
    if (isTouchFirst()) {
      titleRef.current?.focus();
      return;
    }
    searchRef.current?.focus();
  }

  function handleToggle(toggle: { tagId: number; checked: boolean }) {
    onToggle(toggle);
    const staysListed = searchTags({ tags, search }).some(
      ({ id, count }) => id === toggle.tagId && count > 0
    );
    if (!toggle.checked && !staysListed) {
      focusSearch();
    }
  }

  return {
    titleRef,
    searchRef,
    search,
    listed: listFor(search),
    announcement,
    handleSearchChange,
    handleToggle,
    handleClosed,
  };
}

/**
 * What every modal dialog here needs: the page behind it stays still under a finger, and it closes
 * as its page hides or it goes. The router keeps a page it leaves, hidden,
 * and a modal left open in it still blocks the next page. Called by the component that renders it.
 */
function useModalDialog(dialogRef: RefObject<HTMLDialogElement | null>): void {
  useStillPage(dialogRef);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, [dialogRef]);
}

/**
 * The phone's dialog of the sort and filters, opened by its button and closed by its own two. A
 * window that widens past a phone's with it open shows the filters beside the games instead, which
 * take its focus, since its button is gone.
 */
export function useFilterDialog({ isNarrow }: { isNarrow: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const inlineRef = useRef<HTMLDivElement>(null);
  const isOpenRef = useRef(false);

  useLayoutEffect(() => {
    if (!isNarrow && isOpenRef.current) {
      isOpenRef.current = false;
      inlineRef.current?.focus();
    }
  }, [isNarrow]);

  function handleOpen() {
    isOpenRef.current = true;
    dialogRef.current?.showModal();
  }

  function handleClosed() {
    isOpenRef.current = false;
  }

  function handleClose() {
    dialogRef.current?.close();
  }

  return {
    dialogRef,
    openerRef,
    inlineRef,
    handleOpen,
    handleClose,
    handleClosed,
  };
}

/**
 * Inside the phone's dialog: closes it as the router hides the page, and clears the filters. The
 * title takes the focus of the link that cleared them, which hides with nothing left to clear.
 */
export function useFilterDialogBody({
  dialogRef,
  onClearFilters,
}: Pick<FilterDialogProps, "dialogRef" | "onClearFilters">) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useModalDialog(dialogRef);

  function handleClear(event: MouseEvent<HTMLAnchorElement>) {
    onClearFilters(event);
    if (event.defaultPrevented) {
      titleRef.current?.focus();
    }
  }

  return { titleRef, handleClear };
}

/**
 * The tag filter's dialog, opened by its button and closed by its own, Escape or a click beside
 * it. It opens with focus on its search field, but on a touch screen on its title: the keyboard
 * the field brings up would cover the list. It stays open as a phone turns, which moves the
 * button it was opened from into the filters' dialog or out of it; `fallbackRef`, the button that
 * opens those, then takes its focus as it closes where the button cannot.
 */
export function useTagDialog({
  fallbackRef,
}: {
  fallbackRef: RefObject<HTMLButtonElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  function handleOpen() {
    const dialog = dialogRef.current;
    // The dialog gives its first focus to what carries `autofocus`, else to the first element that
    // can take any, which the title can.
    const isTouch = isTouchFirst();
    dialog
      ?.querySelector(`#${RAIL_IDS.tagDialogTitle}`)
      ?.toggleAttribute("autofocus", isTouch);
    dialog
      ?.querySelector(`#${RAIL_IDS.tagSearch}`)
      ?.toggleAttribute("autofocus", !isTouch);
    dialog?.showModal();
  }

  function handleClose() {
    dialogRef.current?.close();
  }

  function handleClosed() {
    const { activeElement } = document;
    // The closing dialog still holds focus until it has faded, where nothing else took it.
    const isFocusLost =
      activeElement === null ||
      activeElement === document.body ||
      dialogRef.current?.contains(activeElement) === true;
    if (isFocusLost) {
      openerRef.current?.focus();
    }
    if (document.activeElement === openerRef.current) {
      // The browser gives the button its focus back without scrolling, and the tags picked
      // meanwhile, which stand above it, may have pushed it out of sight.
      openerRef.current?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (isFocusLost) {
      fallbackRef.current?.focus();
    }
  }

  return { dialogRef, openerRef, handleOpen, handleClose, handleClosed };
}

/** Takes a picked tag out. The button that opens the dialog takes its focus, since it is gone. */
export function useTagRemover({
  onToggle,
  openerRef,
}: Pick<TagFilterProps, "onToggle" | "openerRef">): (tagId: number) => void {
  return (tagId) => {
    onToggle({ tagId, checked: false });
    openerRef.current?.focus();
  };
}

/** A picked tag's removal handler, which tells the filter which one goes. */
export function useTagRemoval({
  tagId,
  onRemove,
}: {
  tagId: number;
  onRemove: (tagId: number) => void;
}): () => void {
  return () => onRemove(tagId);
}

/** A view link's click handler, which tells the browser which view was picked. */
export function useViewLink({
  view,
  onPick,
}: {
  view: CollectionView;
  onPick: ViewPickHandler;
}): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => onPick({ view, event });
}

/** Copies `text`, and says whether the browser let it: a page served without HTTPS may not. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    return false;
  }
}

/**
 * The copy button's press, and whether it copied a moment ago. Where the browser refuses to copy,
 * it shows the link to copy by hand.
 */
export function useCopyLink({ path }: CopyLinkProps) {
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // The router keeps this state with the page it hides, so the word goes with its timer.
  useLayoutEffect(
    () => () => {
      window.clearTimeout(timer.current);
      setIsCopied(false);
    },
    []
  );

  async function handleClick(): Promise<void> {
    const link = `${window.location.origin}${path}`;
    if (!(await copyText(link))) {
      window.prompt("Copy this link:", link);
      return;
    }

    setIsCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setIsCopied(false);
    }, COPIED_SHOWN_MS);
  }

  return { isCopied, handleClick };
}

/** Whether a list has looked for a reload's place. Module state, so it lasts one page load. */
let hasTakenReloadPlace = false;

/**
 * Keeps the visitor's place in the list over a reload. The browser puts the page back before the
 * list has arrived, when it is still too short for a place further down. The place is noted once
 * a scroll rests, since the browser keeps nothing written as the page goes, and again after a new
 * address or a refreshed list, whose history entry the router writes without it. It is taken up in
 * a layout effect, so the list first paints in its place, and before an open game would centre its
 * entry; and only by the page's first list, since the browser puts a kept page back itself.
 */
export function useReloadPlace({
  viewRef,
  openGameId,
  items,
}: {
  viewRef: RefObject<HTMLElement | null>;
  openGameId: number | null;
  items: CollectionCard[] | null;
}): void {
  const searchKey = useSearchParams().toString();

  useLayoutEffect(() => {
    if (viewRef.current !== null && !hasTakenReloadPlace) {
      returnToReloadPlace(viewRef.current);
    }
    hasTakenReloadPlace = true;
  }, [viewRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address or list is what starts the wait again.
  useEffect(() => {
    function notePlace() {
      if (viewRef.current !== null) {
        keepReloadPlace(viewRef.current);
      }
    }

    let timer = setTimeout(notePlace, SETTLE_DELAY_MS);
    function handleScroll() {
      clearTimeout(timer);
      timer = setTimeout(notePlace, SETTLE_DELAY_MS);
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [viewRef, openGameId, searchKey, items]);
}
