/**
 * A hidden mark on a not-found page (`NOT_FOUND_MARK_ATTRIBUTE`), so its page view reports
 * `NOT_FOUND_ROUTE` rather than the address it answered, which can hold anything a visitor typed.
 * It is in the server's HTML, so the view sees it even before the page's own code has loaded.
 */
export function RouteNotFoundTracker() {
  return <span hidden data-route-not-found="" />;
}
