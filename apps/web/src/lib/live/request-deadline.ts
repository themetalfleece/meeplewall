/**
 * How long the browser waits for one of the site's own answers: past what a start route takes
 * for the bot check and its queries. One that queues for the database at each step can take longer,
 * and the sync it starts then shows on the next press or visit.
 */
export const REQUEST_DEADLINE_MS = 30_000;

/**
 * A signal that aborts a request, its body included, after `REQUEST_DEADLINE_MS`, so a connection
 * that went silent fails like any other and does not leave the page waiting. With the caller's own
 * `signal` it aborts at whichever comes first; a browser with no `AbortSignal.any` keeps that
 * signal alone.
 */
export function requestDeadline(signal?: AbortSignal): AbortSignal {
  if (signal === undefined) {
    return AbortSignal.timeout(REQUEST_DEADLINE_MS);
  }
  if (typeof AbortSignal.any !== "function") {
    return signal;
  }

  return AbortSignal.any([signal, AbortSignal.timeout(REQUEST_DEADLINE_MS)]);
}
