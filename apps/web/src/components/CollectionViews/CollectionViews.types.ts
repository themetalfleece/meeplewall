import type {
  CSSProperties,
  FocusEvent,
  KeyboardEvent,
  RefObject,
} from "react";
import type { BoxLift } from "@/components/CollectionWall/CollectionWall.types";
import type { CardTokens } from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionFront } from "@/lib/collection/collection-box";
import type {
  CollectionEntry,
  CollectionQuery,
} from "@/lib/collection/collection-state";
import type { CollectionCard } from "@/lib/collection/collections";

/**
 * What every box of a view is measured against, so all boxes of a view share one scale and their
 * relative sizes show: the widest front, which the column fits to its width, and the longest
 * front side, which the grid fits to a cell. In millimetres, over every base game of the
 * collection, whatever the filters, so a box keeps its size as the list narrows. No box measures
 * more than a large game box does (`collectionBoxOf`), so none shrinks the rest to a speck.
 */
export interface ViewScale {
  widestFrontMm: number;
  longestFrontSideMm: number;
}

export interface CollectionViewProps {
  username: string;
  /** The collection's state, which names the view and each game's link carries. */
  query: CollectionQuery;
  /** The base games the state shows, in its order; never empty. */
  entries: CollectionEntry<CollectionCard>[];
  scale: ViewScale;
  /** The game open beside the collection, whose entry is marked, or null. */
  openGameId: number | null;
}

/** The entries near the window, by index: from `start` up to `end`, which is not one of them. */
export interface NearRange {
  start: number;
  end: number;
}

export interface ViewEntryProps {
  username: string;
  query: CollectionQuery;
  entry: CollectionEntry<CollectionCard>;
  scale: ViewScale;
  /** Whether the entry is among the first a visitor sees, whose cover loads at once. */
  isEager: boolean;
  /**
   * Whether the entry is near the window. One that is not is its text and its link, in the room its
   * box will take: it loads no cover, takes no slot on the 3D wall and prefetches nothing.
   */
  isNear: boolean;
  /**
   * The game open beside the collection where it is this entry's or one of its expansions, else
   * null: the open game's link is the current page, and its box or its line is marked.
   */
  openGameId: number | null;
}

/** An image the front shows: the cover, in its stored sizes, or the placeholder. */
export interface FrontImage {
  src: string;
  /** The sizes of a processed cover, so a slot loads one no larger than it needs. */
  srcSet: string | undefined;
}

/** The file a front's image showed once it loaded, for the `src` it was given then. */
export interface LoadedImage {
  src: string;
  shownSrc: string;
}

/** What an entry knows of its cover however often its front mounts, from `useCoverMemory`. */
export interface CoverMemory {
  /** Whether a pending cover's wait is over. */
  hasWaitEnded: boolean;
  /** The image that failed to load, or null. */
  failedSrc: string | null;
  onFail: (src: string | null) => void;
}

/** The image a front shows now, from `useFrontImage`, and what its `<img>` takes. */
export interface FrontImageState {
  /** Null for the title card. */
  image: FrontImage | null;
  imageRef: RefObject<HTMLImageElement | null>;
  /**
   * The URL the image shows once it has loaded, the one its `srcset` chose, so the 3D box loads
   * the file the browser already has; null while it has not loaded and for the title card.
   */
  shownSrc: string | null;
  handleError: () => void;
  handleLoad: () => void;
}

/** What the front of a column or grid entry near the window takes, in its slot. */
export interface EntryFrontProps
  extends Pick<ViewEntryProps, "entry" | "isEager"> {
  tokens: CardTokens;
  view: "column" | "grid";
  /** The front's size at the view's scale. */
  size: CSSProperties;
  memory: CoverMemory;
  liftRef: RefObject<BoxLift>;
}

/** What the room of a column or grid entry's box takes, near the window or not. */
export interface EntrySlotProps
  extends Omit<EntryFrontProps, "memory">,
    Pick<ViewEntryProps, "isNear"> {}

/** What a spine near the window takes to stand on the 3D wall, in the slot its link is. */
export interface SpineBoxProps extends Pick<ViewEntryProps, "entry"> {
  tokens: CardTokens;
  memory: CoverMemory;
  slotRef: RefObject<HTMLAnchorElement | null>;
  onDrawnChange: (change: { isDrawn: boolean }) => void;
}

export interface BoxFrontProps {
  name: string;
  year: number | null;
  front: CollectionFront;
  /** The entry's `useFrontImage`, which its 3D box draws the same front from. */
  frontImage: FrontImageState;
  tokens: CardTokens;
  /** The image's `sizes`: how wide the slot it fills is drawn. */
  sizes: string;
  /** Loads the cover at once and first, for the entries the page opens on. */
  isEager: boolean;
}

export interface EntryFactsProps {
  entry: CollectionEntry<CollectionCard>;
  query: CollectionQuery;
}

export interface ExpansionListProps {
  username: string;
  query: CollectionQuery;
  /** The base game they are listed under, which names the list, with at least one expansion. */
  entry: CollectionEntry<CollectionCard>;
  /** The game open beside the collection where it is one of these expansions, else null. */
  openGameId: number | null;
  /** Whether each name links to its page, as by default. Not inside a card that is one link. */
  isLinked?: boolean | undefined;
  /** Whether the entry is near the window; the links of one that is not prefetch nothing. */
  isNear: boolean;
}

/** The spine's expansion list, shown and hidden by its count button. */
/** Which side of its spine a list opens from, and the room the list of spines leaves it. */
export interface SpinePanelPlacement {
  side: "start" | "end";
  /** The widest it may be in pixels, or null before it has been measured. */
  roomPx: number | null;
}

export interface SpineDisclosure {
  isOpen: boolean;
  placement: SpinePanelPlacement;
  buttonRef: RefObject<HTMLButtonElement | null>;
  handleToggle: () => void;
  handleKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  handleBlur: (event: FocusEvent<HTMLElement>) => void;
}

/** What a card's text takes: its game, and the handlers that turn its box. */
export interface EntryTextProps
  extends Pick<
    ViewEntryProps,
    "username" | "query" | "entry" | "openGameId" | "isNear"
  > {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

/** The custom properties a column entry's guessed height is worked out from while it is not drawn. */
export type EntryRoom = CSSProperties & {
  "--entry-box-share": string;
  "--entry-expansions": number;
};
