/**
 * User agents that announce a crawler or a headless browser. A crawler that runs JavaScript still
 * must not keep a collection from retention (`docs/specs/sync.md`, the 2026-12-18 decision).
 */
// `(?<!cu)`: Cubot phones name their model "CUBOT" in a real browser's user agent.
const CRAWLER_USER_AGENT =
  /googlebot|bingbot|(?<!cu)bot\b|crawler|spider|headless/i;

/** Whether the request comes from a crawler that announces itself. */
export function isCrawler(userAgent: string | null): boolean {
  return userAgent !== null && CRAWLER_USER_AGENT.test(userAgent);
}
