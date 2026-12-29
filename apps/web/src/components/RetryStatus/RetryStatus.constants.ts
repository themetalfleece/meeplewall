/** What the site says while an error page's retry fetches the failed segment again. */
export const RETRYING_TEXT = "Trying again…";

/**
 * The least time the retry's line holds, from the press, so a screen reader speaks it after what
 * it says for the focus move, however soon the retried content arrives.
 */
export const RETRYING_MIN_MS = 1000;

/**
 * The most time the retry's line holds, from the press, if neither the retried content nor a new
 * error has shown, so Try again never stays disabled and the line never stays for good.
 */
export const RETRYING_MAX_MS = 10_000;
