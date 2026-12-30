import type {
  ChangeEvent,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
  RefObject,
} from "react";
import type { CollectionShelf } from "@meeplewall/db/shelves";
import type { ViewScale } from "@/components/CollectionViews/CollectionViews.types";
import type { CollectionTag } from "@/lib/collection/collection-search";
import type {
  CollectionEntry,
  CollectionQuery,
  CollectionView,
  FilterRange,
  TagCount,
} from "@/lib/collection/collection-state";
import type { CollectionCard, ShelfTab } from "@/lib/collection/collections";

export interface CollectionBrowserProps {
  /** The username as the page spells it, for the heading and every link. */
  username: string;
  /** Every shelf in shelf order, with its count of base games. */
  shelves: ShelfTab[];
  /** Every item of the collection, or null while nothing is stored yet. */
  items: CollectionCard[] | null;
  /** Every tag the collection's base games have. */
  tags: CollectionTag[];
  /** Drawn between the heading and the rail, such as the sync's status line. */
  children?: ReactNode;
}

/** How a change to the query came about, which decides when the address and the count follow. */
export type QueryChangeKind = "typing" | "sliding" | "picking";

/** Which message the view shows in place of its games, or null when it has games to show. */
export type EmptyStateKind = "shelves" | "filters" | null;

/** A shelf in the rail: its label, and its count, or null while the collection loads. */
export interface RailShelf {
  shelf: CollectionShelf;
  label: string;
  count: number | null;
}

/** What the rail's controls call as the visitor changes them. */
export interface RailHandlers {
  handleShelfToggle: (toggle: {
    shelf: CollectionShelf;
    checked: boolean;
  }) => void;
  handleSearchChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** The search field's own clear button. */
  handleSearchClear: () => void;
  handleSearchKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  handleSortChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  handleDirectionClick: () => void;
  handlePlayersChange: (event: ChangeEvent<HTMLInputElement>) => void;
  handleOptimalPlayersChange: (event: ChangeEvent<HTMLInputElement>) => void;
  handlePlayTimeChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  handleTagToggle: (toggle: { tagId: number; checked: boolean }) => void;
  handleWeightChange: (range: FilterRange) => void;
  handleRatingChange: (event: ChangeEvent<HTMLInputElement>) => void;
  handleClearFilters: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export interface RailProps {
  /** Null in the skeleton, which the shell draws before it knows whose collection it is. */
  username: string | null;
  query: CollectionQuery;
  shelves: readonly RailShelf[];
  /**
   * The tags to filter by with their counts, by name. Null, with no filter
   * shown, where no game of the collection has any.
   */
  tags: readonly TagCount[] | null;
  /** How many games show, which the dialogs say as a pick changes it; null with none stored yet. */
  gameCount: number | null;
  /** False until scripts run: the sliders, which only scripts can apply, wait for them. */
  isInteractive: boolean;
  searchRef?: RefObject<HTMLInputElement | null> | undefined;
  handlers: RailHandlers;
}

/** The sort and every filter, beside the games or in the phone's dialog. */
export interface FilterControlsProps
  extends Pick<RailProps, "query" | "tags" | "isInteractive" | "handlers"> {
  /** The ids of the picked tags the collection has. */
  picked: readonly number[];
  tagOpenerRef: RefObject<HTMLButtonElement | null>;
  onOpenTags: () => void;
}

/** The phone's dialog of the sort and filters, which are its children. */
export interface FilterDialogProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  username: string | null;
  query: CollectionQuery;
  /** How many games show, which its closing button says; null with none stored yet. */
  gameCount: number | null;
  onClearFilters: RailHandlers["handleClearFilters"];
  /** Closes the dialog. */
  onClose: () => void;
  /** Runs once it closed, however it did. */
  onClosed: () => void;
  children: ReactNode;
}

export interface ShelfCheckProps {
  shelf: RailShelf;
  isChecked: boolean;
  onToggle: RailHandlers["handleShelfToggle"];
}

export interface TagFilterProps {
  tags: readonly TagCount[];
  /** The ids of the picked tags. */
  picked: readonly number[];
  onToggle: RailHandlers["handleTagToggle"];
  /** The button that opens the dialog, which takes the focus of a removed tag. */
  openerRef: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
}

export interface TagDialogProps
  extends Pick<TagFilterProps, "tags" | "picked" | "onToggle"> {
  /** How many games show with the picked tags. */
  gameCount: number;
  dialogRef: RefObject<HTMLDialogElement | null>;
  /** Closes the dialog. */
  onClose: () => void;
  /** Runs once it closed, however it did. */
  onClosed: () => void;
}

export interface PickedTagProps {
  tag: TagCount;
  onRemove: (tagId: number) => void;
}

export interface TagCheckProps {
  tag: TagCount;
  isChecked: boolean;
  onToggle: RailHandlers["handleTagToggle"];
}

/** What the tag list's search field hands the filter. */
export interface TagSearch {
  /** The dialog's title, which takes that focus in place of the field on a touch screen. */
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** The field, which takes the focus of an unpicked tag that leaves the list. */
  searchRef: RefObject<HTMLInputElement | null>;
  search: string;
  /** The tags the field leaves, and every picked one, by name. */
  listed: readonly TagCount[];
  /** How many were listed once typing paused, to announce, or null for an empty field. */
  announcement: number | null;
  handleSearchChange: (event: ChangeEvent<HTMLInputElement>) => void;
  handleToggle: RailHandlers["handleTagToggle"];
  /** Empties the field, as the dialog closes. */
  handleClosed: () => void;
}

export interface EmptyStateProps {
  kind: Exclude<EmptyStateKind, null>;
  username: string;
  /** The address of the same state without search and filters. */
  clearHref: string;
  onClear: RailHandlers["handleClearFilters"];
}

/**
 * The live region's text: the count after the last change, once it settles. `key` changes on
 * every announcement, so the same count said twice is drawn as a new node and spoken again.
 */
export interface LiveAnnouncement {
  text: string;
  key: number;
}

/** What the browser's state hook hands the component. */
export interface CollectionBrowserState {
  /** The state the rail and the address show, as the visitor sets it. */
  query: CollectionQuery;
  /**
   * The state the games are drawn in. It trails `query` as the visitor types or picks, so the
   * control answers at once and the list follows when React has time.
   */
  shownQuery: CollectionQuery;
  /** The base games `shownQuery` shows, in its order. Empty while nothing is stored. */
  entries: CollectionEntry<CollectionCard>[];
  /** The tags of the chosen shelves' games as the rail lists them, or null for no filter. */
  tagCounts: TagCount[] | null;
  /** The scale the views draw every box at, from the whole collection. */
  scale: ViewScale;
  /** Which empty state the games show, or null while there are games or nothing is stored. */
  emptyState: EmptyStateKind;
  announcement: LiveAnnouncement;
  handleViewPick: ViewPickHandler;
  searchRef: RefObject<HTMLInputElement | null>;
  handlers: RailHandlers;
}

/** What a view link calls when it is clicked, with the view it leads to. */
export type ViewPickHandler = (pick: {
  view: CollectionView;
  event: MouseEvent<HTMLAnchorElement>;
}) => void;

export interface ViewPickerProps {
  /** Null in the skeleton, where the views are drawn as buttons, with no address to link to. */
  username: string | null;
  /** The state shown, whose view is marked and which every other view's link keeps. */
  query: CollectionQuery;
  onPick: ViewPickHandler;
}

export interface ViewLinkProps {
  view: CollectionView;
  label: string;
  href: string;
  isCurrent: boolean;
  onPick: ViewPickHandler;
}

/** An address write the browser holds back while the visitor types or drags. */
export interface PendingAddress {
  timer: ReturnType<typeof setTimeout>;
  mode: "push" | "replace";
  /** Whether the count is announced when the write happens. */
  announces: boolean;
}

/** The parts of a click that say whether the browser should open the link itself. */
export interface ClickModifiers {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface CopyLinkProps {
  /** The collection's own path, with no state. */
  path: string;
}

export interface ViewOnBggProps {
  /** The collection's address on BoardGameGeek, or null in the skeleton. */
  href: string | null;
}

/** The game at the window's top once the last scroll rested, and its top's distance from the window's. */
export interface ReloadPlace {
  entryId: string;
  top: number;
}
