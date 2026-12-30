import type { ReactNode, RefObject } from "react";

/** One of the sheet's heights, by its place in `SHEET_HEIGHTS`, lowest first. */
export type SheetIndex = 0 | 1 | 2;

/** Where a released drag leaves the sheet: at one of its heights, or closed. */
export type SheetSettle =
  { kind: "height"; index: SheetIndex } | { kind: "close" };

/** A pointer position the drag passed through, for its release speed. */
export interface PointerSample {
  /** The pointer's distance from the window's top, in pixels. */
  y: number;
  /** When, in milliseconds. */
  time: number;
}

/** A drag of the handle the sheet follows. */
export interface SheetDrag {
  pointerId: number;
  startY: number;
  /** How much of the sheet showed at the press, in pixels: between two heights if it was moving. */
  startShownPx: number;
  viewportPx: number;
  samples: PointerSample[];
  /** Whether the pointer has moved past the tap slop, so its release is not a tap. */
  hasMoved: boolean;
}

export interface SheetHandleProps {
  /** What else the bar holds, shown beside the collection too: the button that closes the game. */
  children?: ReactNode;
  /** The sheet's element, which the handle's drag moves. */
  sheetRef: RefObject<HTMLElement | null>;
  /** The sheet's id, which the handle controls. */
  sheetId: string;
  /** Closes the game, back to the collection, sliding the sheet out (`closePane`). */
  onClose: () => void;
}

export interface CloseGameButtonProps {
  /** Closes the game, back to the collection, at once for `isInstant` (`closePane`). */
  onClose: (options: { isInstant: boolean }) => void;
}

/** The collection's state a navigation given to the router carries. */
export interface RoutedState {
  /** Where it goes, or null where only its state matters, as for a game's link. */
  pathname: string | null;
  /** The search, with its question mark, or empty. */
  search: string;
}
