/**
 * localStorage key holding the game pane's share of the room beside the rail, in percent, as a
 * plain number such as `55`, which the next collection opens its split at.
 */
export const SPLIT_STORAGE_KEY = "meeplewall:split";

/**
 * The cookie that holds the same share, the number alone, so the server renders the split at it
 * and the pane does not move once the page hydrates. Sent to this site only.
 */
export const SPLIT_COOKIE = {
  name: "meeplewall-split",
  maxAgeSeconds: 60 * 60 * 24 * 365,
};

/**
 * The game pane's share of the room beside the rail, in percent: where it opens, how far the
 * divider may take it either way, and how far one arrow key moves it.
 */
export const SPLIT_SHARE = {
  initial: 50,
  min: 30,
  max: 70,
  step: 5,
};

/** The narrowest the collection's view and the game's pane may be, in pixels. */
export const SPLIT_MIN_VIEW_PX = 280;
export const SPLIT_MIN_PANE_PX = 420;

/** The ids the collection's parts take, one collection to a page. */
export const SPLIT_IDS = {
  /** The collection's view, which takes focus when the closed game's entry is not shown. */
  view: "collection-view",
  /** The collection's title, which names its view. */
  title: "collection-title",
};

export const DIVIDER_LABEL = "Resize the game panel";

/**
 * The farthest, in pixels, a press on the divider may move before its release and still count as
 * a click, which steps the share toward the half clicked: a single pointer's way to move it.
 */
export const DIVIDER_CLICK_SLOP_PX = 4;

/**
 * The attribute on the marker a pane holds once it shows its game, or the page that says the game
 * cannot be shown: the game's id, or its part of the address.
 */
export const SHOWN_GAME_ATTRIBUTE = "data-shown-game";

/**
 * How many files' timings the browser is asked to keep, over its usual 250, which the covers of
 * one large collection fill: `isLoadingCode` tells by them that a script has come.
 */
export const RESOURCE_TIMINGS_KEPT = 10_000;

/** The attribute on the notice of a game that could not be loaded. */
export const FAILURE_ATTRIBUTE = "data-game-failure";

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * The attribute on a game's pane from the moment the visitor closes it until the collection's
 * address commits, holding the count of navigations noted at the close (`navigationsNoted`).
 * Beside the collection the pane goes at once and the split returns to the collection alone; a
 * sheet slides out, and goes at once under reduced motion, where it does not slide.
 */
export const GAME_CLOSING_ATTRIBUTE = "data-game-closing";

/**
 * The attribute on a closing pane once the rail has written the collection's address in the
 * close's place, so the close's own navigation, still to run after a sheet's slide, runs none.
 */
export const CLOSE_TAKEN_ATTRIBUTE = "data-game-close-taken";

/** The attribute that marks the split, which an entry is centred within and a travelling box measures. */
export const SPLIT_ATTRIBUTE = "data-collection-split";

/**
 * The attribute on the nav above an open game: the collection's state, as a query string, that the
 * pane's links were written for (`followedSearch`).
 */
export const LINKED_STATE_ATTRIBUTE = "data-linked-state";
