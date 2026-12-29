import type { CollectionShelf } from "@meeplewall/db/shelves";
import type { CardTokens, TurnButtonSpec } from "./GameBoxViewer.types";

/** The token in `@meeplewall/ui` that holds the colour the 3D box stands on. */
export const BOX_SCENE_TOKEN = "--ds-box-scene";

/** The title card's family list: Comfortaa's Greek subset, then the display face. */
export const TITLE_CARD_FONT_TOKEN = "--ds-font-title-card";

/** The query whose answer switches the tokens between the light and dark schemes. */
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

/**
 * localStorage key holding the visitor's or the device check's choice between the 3D box and the
 * flat cover, as `{ "mode": "3d" | "2d", "by": "visitor" | "check" }`.
 */
export const BOX_VIEW_STORAGE_KEY = "meeplewall:box-view";

/** How often the page asks again for a cover the image processor has not stored yet. */
export const COVER_POLL_INTERVAL_MS = 10_000;

/** How long the page waits for that cover before it shows the title card instead. */
export const COVER_WAIT_MS = 120_000;

/** The title card's colour and text colour on each shelf; coral is the colour off any shelf. */
export const SHELF_CARD_TOKENS: Record<CollectionShelf, CardTokens> = {
  owned: { background: "--ds-shelf-owned", ink: "--ds-on-shelf-owned" },
  preordered: {
    background: "--ds-shelf-preordered",
    ink: "--ds-on-shelf-preordered",
  },
  wishlist: {
    background: "--ds-shelf-wishlist",
    ink: "--ds-on-shelf-wishlist",
  },
  wantToBuy: {
    background: "--ds-shelf-want-to-buy",
    ink: "--ds-on-shelf-want-to-buy",
  },
  wantToPlay: {
    background: "--ds-shelf-want-to-play",
    ink: "--ds-on-shelf-want-to-play",
  },
  wantInTrade: {
    background: "--ds-shelf-want-in-trade",
    ink: "--ds-on-shelf-want-in-trade",
  },
  forTrade: {
    background: "--ds-shelf-for-trade",
    ink: "--ds-on-shelf-for-trade",
  },
  previouslyOwned: {
    background: "--ds-shelf-previously-owned",
    ink: "--ds-on-shelf-previously-owned",
  },
};

/** Coral, in the shade the current scheme uses for the accent, with its paired text colour. */
export const CORAL_CARD_TOKENS: CardTokens = {
  background: "--ds-accent",
  ink: "--ds-on-accent",
};

/** The box's description for screen readers, naming its keys. */
export const BOX_KEYS_DESCRIPTION =
  "Left and Right turn the box, Up and Down tilt it, plus and minus zoom, and Home resets it.";

/** Why the flat cover shows, when the device check chose it. */
export const SLOW_DEVICE_LINE =
  "3D is off on this device because it looked too slow to draw it smoothly.";

/** Why the flat cover shows, when the browser has no WebGL. */
export const NO_WEBGL_LINE =
  "3D needs WebGL, which this browser does not offer.";

/**
 * Why the flat cover shows, when the 3D box lost its WebGL context during the visit, or the
 * renderer could not start WebGL though the device check could.
 */
export const CONTEXT_LOST_LINE = "3D stopped working on this page.";

/** Why the flat cover shows, when the 3D box's code did not load. */
export const LOAD_FAILED_LINE =
  "3D could not load. Check your connection and try again.";

/** Why the flat cover shows, when the 3D box's front texture did not load. */
export const COVER_FAILED_LINE = "3D could not load this box's cover.";

/**
 * Why the flat cover shows, when the renderer could not lay this box out or paint its title card.
 */
export const DRAW_FAILED_LINE = "3D could not draw this box.";

/**
 * What the line says while the switch reads "Cancel 3D": at once after the visitor pressed
 * "Try 3D", and once `LOADING_LINE_DELAY_MS` has passed for 3D the check chose, until the 3D box
 * shows.
 */
export const LOADING_3D_LINE = "Loading 3D…";

/**
 * How long 3D the check chose may take to show before the line says it is loading, so a fast load
 * never flashes the line.
 */
export const LOADING_LINE_DELAY_MS = 1000;

/**
 * What the line says once the 3D box it said was loading shows, until the next switch press.
 * The line is hidden while the 3D box shows, so this is an announcement for screen readers
 * through the line's status role rather than text a sighted visitor reads.
 */
export const READY_3D_LINE = "3D box ready.";

/**
 * Every line the box can show under it. Each is laid out unseen in the line's place, so the line's
 * room is the tallest of them from the server render on, and no line appearing moves the front.
 * The stylesheet draws those unseen copies (`LineSizers`), keeping their words out of the page's
 * text, so `GameBoxViewer.module.css` repeats each line, in this order.
 */
export const FLAT_LINES = [
  SLOW_DEVICE_LINE,
  NO_WEBGL_LINE,
  CONTEXT_LOST_LINE,
  LOAD_FAILED_LINE,
  COVER_FAILED_LINE,
  DRAW_FAILED_LINE,
  LOADING_3D_LINE,
  READY_3D_LINE,
];

export const SHOW_FLAT_LABEL = "Show flat cover";
/** The switch while 3D loads behind the flat cover, so it never offers what is already shown. */
export const CANCEL_3D_LABEL = "Cancel 3D";
export const TRY_3D_LABEL = "Try 3D";

/**
 * Every label the switch can show, laid out unseen in its place, so its width never changes. The
 * stylesheet draws those unseen copies (`SwitchSizers`), so `GameBoxViewer.module.css` repeats
 * each label, in this order.
 */
export const SWITCH_LABELS = [SHOW_FLAT_LABEL, CANCEL_3D_LABEL, TRY_3D_LABEL];

/**
 * What the switch draws in place of each label where its row is icons, as `TURN_BUTTONS`' glyphs
 * are drawn: a cover laid flat, a cross and a box in perspective.
 */
export const SHOW_FLAT_GLYPH_PATH = "M5 3h14v18H5zM5 16h14";
export const CANCEL_3D_GLYPH_PATH = "M6 6l12 12M18 6L6 18";
export const TRY_3D_GLYPH_PATH =
  "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9";

/**
 * The longest line, in characters, that stays in one piece. A longer one is laid out as two of
 * about the same length, so it reads as two even rows on a phone.
 */
export const LINE_PART_MAX_LENGTH = 40;

/** The name of the group of buttons that step the 3D box. */
export const TURN_BUTTONS_LABEL = "Box view";

/**
 * The buttons beside the switch, in the order they show. Each does what its key does; turning and
 * tilting are left to a drag and the arrow keys. Each glyph is a plus, a minus or an anticlockwise
 * arrow, drawn as a path in a 24 by 24 box.
 */
export const TURN_BUTTONS: TurnButtonSpec[] = [
  { action: "zoom-in", label: "Zoom in", glyphPath: "M5 12h14M12 5v14" },
  { action: "zoom-out", label: "Zoom out", glyphPath: "M5 12h14" },
  {
    action: "reset",
    label: "Reset view",
    glyphPath: "M3 12a9 9 0 1 0 2.64-6.36L3 8M3 3v5h5",
  },
];

/** Box size note, shown under the box when the size is the estimate. */
export const ESTIMATED_SIZE_NOTE =
  "Box size estimated: BGG lists no dimensions for this game.";

/** How much of the square's width the flat front's long side takes, in percent. */
export const FRONT_LONG_SIDE = 60;

/**
 * The widest the box's square is drawn on a window over 820 px wide: in pixels on the game's own
 * page, half its frame less its gap, and in percent of the window's height in a collection's
 * pane, as `GameDetail`'s stylesheet bounds it there.
 */
export const WIDE_STAGE_PX = 444;
export const PANE_STAGE_SVH = 55;

/** The least room kept above and below the flat front, in total, in pixels. */
export const FRONT_MARGIN_PX = 24;
