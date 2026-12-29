/**
 * How many times the page re-renders itself for a game the poll says is stored while it still
 * shows the waiting state, before it asks the visitor to reload.
 */
export const MAX_ARRIVAL_ATTEMPTS = 5;

/** The seconds a 503 `unavailable` waits when it names no `Retry-After`: the mark's hour. */
export const DEFAULT_UNAVAILABLE_SECONDS = 3_600;

/**
 * How long after a waiting page sends the visitor on to a stored game its title may take focus
 * for it: the navigation's render, with room for a slow one. Past it, focus is left alone.
 */
export const ARRIVAL_FOCUS_WINDOW_MS = 30_000;

/** The bot check the waiting page asks for. */
export const BOT_CHECK_ACTIONS = ["game"] as const;
