import type { SheetIndex } from "./GameSheet.types";

/**
 * The phone sheet's heights, in percent of the window's dynamic height, lowest first, and the one
 * it opens at.
 */
export const SHEET_HEIGHTS = [35, 60, 92] as const;
export const SHEET_INITIAL_INDEX: SheetIndex = 1;

/**
 * The height, in percent of the window's dynamic height, the sheet's box is laid out at: the top
 * height and the room a pull past it rubber-bands into, so no gap opens under the sheet.
 */
export const SHEET_BOX_PERCENT = 100;

/** How far past the top height the sheet follows a pull: this share of the pull's distance. */
export const SHEET_RUBBER_BAND = 0.2;

/** How far below the lowest height, in pixels, a released pull closes the sheet. */
export const SHEET_CLOSE_PULL_PX = 48;

/**
 * The release speed, in pixels per millisecond, from which a drag counts as a flick, carrying the
 * sheet one height on in its direction, or closing it from the lowest.
 */
export const SHEET_FLICK_PX_PER_MS = 0.4;

/**
 * The release speed, in pixels per millisecond, from which the pointer has turned back up, so a
 * pull below the lowest height no longer closes the sheet. Slower than that is a finger held still.
 */
export const SHEET_TURN_BACK_PX_PER_MS = 0.1;

/** The shortest, in milliseconds, a flicked sheet takes to settle, so a hard flick still shows it. */
export const SHEET_SETTLE_MIN_MS = 120;

/** How far back, in milliseconds, the pointer's moves count toward its release speed. */
export const SHEET_VELOCITY_WINDOW_MS = 100;

/** The farthest, in pixels, a press on the handle may move and still count as a tap. */
export const SHEET_TAP_SLOP_PX = 4;

export const SHEET_HANDLE_LABEL = "Resize the game sheet";

export const CLOSE_GAME_LABEL = "Close the game";

/** The width below which a collection's game opens as a sheet over it. */
export const SHEET_QUERY = "(max-width: 1199.98px)";

/** The attribute that marks a collection's game pane, the sheet below 1200 px. */
export const PANE_ATTRIBUTE = "data-game-pane";

/**
 * The attribute on the game's title, and on the skeleton's placeholder that stands where it will,
 * so a pane opening before its game has streamed in can tell whether the title is in view.
 */
export const PANE_TITLE_ATTRIBUTE = "data-pane-title";

/** The attribute on the collection wall's host while a 3D wall is mounted in it. */
export const WALL_DRAWING_ATTRIBUTE = "data-wall-drawing";

/** The attribute on a game box's stage while its 3D scene is mounted. */
export const BOX_DRAWING_ATTRIBUTE = "data-box-drawing";
