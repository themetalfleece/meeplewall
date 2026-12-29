/** The attribute on an entry's slot while its box is away, travelling, which hides the slot's front. */
export const TRAVEL_ORIGIN_ATTRIBUTE = "data-travel-origin";

/** The attribute on an entry's slot as its box comes back under a copy that has landed. */
export const TRAVEL_LANDED_ATTRIBUTE = "data-travel-landed";

/** The attribute on the page's root while a box travels, which hides the open pane's box. */
export const TRAVELLING_ATTRIBUTE = "data-box-travelling";

/**
 * The attribute on the page's root while any travelling copy is on the page, landed and handing
 * over included, which keeps the open pane's 3D box hidden until the copy has gone.
 */
export const COPY_SHOWN_ATTRIBUTE = "data-box-copy-shown";

/**
 * The attribute on the page's root for the two frames after the last copy goes, on which the open
 * pane's 3D box, shown again in one step, starts its swing over from the front.
 */
export const COPY_GONE_ATTRIBUTE = "data-box-copy-gone";

/** The attribute on a title card's name and year (`TitleCard`), which a copy's text is sized by. */
export const CARD_PART_ATTRIBUTE = "data-card-part";

/** The attribute on an entry's front that the 3D wall draws its box over. */
export const SLOT_DRAWN_ATTRIBUTE = "data-box-drawn";

/** The attribute holding a title card part's size in the card's own units, never raised. */
export const CARD_FRONT_SIZE_ATTRIBUTE = "data-card-front-size";

/** The attribute on an entry's front in a collection's view, cover or title card, which travels. */
export const TRAVEL_SLOT_ATTRIBUTE = "data-box-slot";

/** The attribute on a travelling copy, which no query for the page's own fronts may take. */
export const TRAVEL_COPY_ATTRIBUTE = "data-box-travel-copy";

/** The attribute on a game's box square, the viewer's and its skeleton's, which the travel aims at. */
export const BOX_SQUARE_ATTRIBUTE = "data-box-square";

/** The attribute on a game box's stage, naming the game, which the travel hands over to. */
export const BOX_STAGE_ATTRIBUTE = "data-box-stage";

/** The attribute on the box's flat front in its stage, which the travel waits on. */
export const BOX_FRONT_ATTRIBUTE = "data-box-front";

/** How long, in milliseconds, a landed copy waits on a pane that shows no square before it fades. */
export const TRAVEL_WAIT_MS = 1500;

/** The least time, in milliseconds, a copy takes to reach a stage that moved while it travelled. */
export const TRAVEL_RETARGET_MIN_MS = 215;

/**
 * How far below the pane's top the box's square starts beside the collection: the pane's
 * padding and the game's name over it on one line, as most names take.
 */
export const ESTIMATED_PANE_SQUARE_TOP_PX = 83;

/**
 * How far below the sheet's handle bar the box's square starts: the sheet's own row of links and
 * the game's name over it on one line, as most names take.
 */
export const ESTIMATED_SHEET_SQUARE_TOP_PX = 107;

/** The sheet's handle bar, above the pane's content (`--sheet-bar-block-size`). */
export const SHEET_BAR_PX = 32;

/** The gap between the box's column and the title's in the phone sheet (`GameDetail`). */
export const SHEET_COLUMN_GAP_PX = 16;

/** The widest window whose sheet lays the box beside the title (`GameDetail`). */
export const SHEET_SIDE_BY_SIDE_MAX_VIEWPORT_PX = 820;
