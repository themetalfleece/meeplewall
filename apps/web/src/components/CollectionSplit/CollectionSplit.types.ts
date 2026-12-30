import type { ReactNode, RefObject } from "react";
import type { NavigationFailure } from "@/lib/navigation/held-navigations";

export interface CollectionSplitProps {
  /** The collection: its heading, sync line, rail and view. */
  collection: ReactNode;
  /** The route's page: nothing on the collection, the game's pane with a game open. */
  pane: ReactNode;
}

export interface GamePaneProps {
  /** The game's nav, details and pager, as they stream. */
  children: ReactNode;
  /** Whether it is the split's own pane for a game on its way, holding only its skeleton. */
  isOpening?: boolean | undefined;
}

export interface UnlessGameFailedProps {
  /** The skeleton of a game on its way. */
  children: ReactNode;
}

export interface GameFailureNoticeProps {
  failure: NavigationFailure;
  /**
   * Whether it stands in the pane alone, in place of the game's skeleton, its heading then the
   * pane's title; else it sits above the game the pane still shows.
   */
  isAlone: boolean;
}

export interface GameArrivalProps {
  /** The game the pane now shows. */
  bggId: number;
}

/** The pane's share of the room beside the rail, in percent, that the divider allows now. */
export interface ShareLimits {
  min: number;
  max: number;
}

/**
 * How the open game was reached, which decides whether its entry scrolls into view and whether
 * focus moves to its title: the page loading on it, Back or Forward, a link in the collection's
 * view, a link in the pane (previous, next, an expansion or a base game), or the rail writing a
 * new state into the open game's address, which moves neither focus nor the view.
 */
export type GameOpeningSource = "load" | "history" | "view" | "pane" | "rail";

/** A drag of the divider under way: where it started, and the room it measured then. */
export interface DividerDrag {
  pointerId: number;
  startX: number;
  /** The share when the press began, which a click steps from. */
  startShare: number;
  /** The divider's middle, which tells a click on its left half from one on its right. */
  middleX: number;
  startPaneWidthPx: number;
  roomPx: number;
  limits: ShareLimits;
}

export interface SplitDividerProps {
  /** The id of the pane it resizes. */
  paneId: string;
  paneRef: RefObject<HTMLElement | null>;
}

export interface GameRegionProps {
  /** The game's nav, details and pager. */
  children: ReactNode;
}

/** The page's cookies, as `document.cookie` reads and writes them. */
export interface SplitCookieJar {
  read: () => string;
  /** Sets one cookie from an assignment such as `name=value; Path=/`. */
  write: (assignment: string) => void;
}

/** A game the visitor opened that is still on its way. */
export interface GameLoading {
  /** Whether the router's navigation to it is still running. */
  isPending: boolean;
  /**
   * Whether the pane still waits for it: from the open until the pane shows the game or its
   * not-found or error page, which may stream in after the navigation ends.
   */
  isAwaited: boolean;
  /** Its name, where the link carried one, while it is on its way; else null. */
  name: string | null;
  /** Its pathname, which the window's address may not name yet, while it is on its way; else null. */
  pathname: string | null;
  /**
   * Whether it was opened from the collection with no game open, so the page shows its pane at
   * once, with the game's skeleton, until the game's own page arrives.
   */
  isOpening: boolean;
  /** Ends the wait once the pane shows what was opened (`GameArrivedContext`). */
  arrive: () => void;
  /** Forgets it as the game the pane shows closes (`ForgetOpeningContext`). */
  forget: () => void;
  /** Gives up the game still on its way (`CancelOpeningContext`), saying whether there was one. */
  cancel: (options?: CancelOptions) => boolean;
}

/**
 * Where focus goes as a pane shows again: to its game's title, to the title only from something
 * the sheet covers, or nowhere.
 */
export type ReopenFocus = "title" | "covered" | "none";

/** How a game on its way is given up. */
export interface CancelOptions {
  /** Whether the caller writes the address next, which then takes the game's place in the router. */
  isAddressWrittenNext?: boolean;
  /** Whether a key gave it up, so its box and its sheet go at once. */
  isInstant?: boolean;
}

/** How the open game is closed. */
export interface CloseOptions {
  /** Whether a key closed it, so its box and its sheet go at once. */
  isInstant?: boolean;
}
