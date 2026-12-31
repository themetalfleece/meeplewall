import {
  NEW_TAB_ATTRIBUTES,
  NEW_TAB_NOTE,
} from "@meeplewall/ui/atoms/LinkExternal/constants";
import {
  BGG_NOTICE,
  BRAND_BACKGROUND_COLOR,
  BRAND_BACKGROUND_COLOR_DARK,
  SITE_NAME,
} from "@/lib/config/brand";
import { externalLinks } from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";

/** Seconds a visitor or crawler is asked to wait before asking for the page again. */
export const UNAVAILABLE_RETRY_AFTER_SECONDS = 120;

// A whole document, since the proxy answers before any route renders. Its text is fixed: it
// names nothing from the request, so nothing in it needs escaping.
const UNAVAILABLE_DOCUMENT = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>Something went wrong | ${SITE_NAME}</title>
<style>
body { margin: 0; background: ${BRAND_BACKGROUND_COLOR}; font-family: system-ui, sans-serif; font-size: 1rem; line-height: 1.5; }
@media (prefers-color-scheme: dark) { body { background: ${BRAND_BACKGROUND_COLOR_DARK}; } }
main, footer { max-width: 720px; margin: 0 auto; padding: 48px 20px; }
h1 { font-size: 1.75rem; margin: 0 0 12px; overflow-wrap: anywhere; }
p { margin: 0 0 16px; }
footer { padding-top: 32px; font-size: 0.85rem; }
footer img { display: block; margin-bottom: 12px; }
</style>
</head>
<body>
<main>
<h1>Something went wrong</h1>
<p>This page cannot be shown right now. Try again in a few minutes.</p>
<a href="${routes.home()}">Back to the home page</a>
</main>
<footer>
<a href="${externalLinks.bggHome}" target="${NEW_TAB_ATTRIBUTES.target}" rel="${NEW_TAB_ATTRIBUTES.rel}" aria-label="Powered by BGG ${NEW_TAB_NOTE}"><picture><source srcset="/powered-by-bgg-reversed.svg" media="(prefers-color-scheme: dark)"><img src="/powered-by-bgg.svg" alt="Powered by BGG" width="171" height="38"></picture></a>
<p>${BGG_NOTICE}</p>
</footer>
</body>
</html>
`;

/**
 * The answer for a collection's address, or a game in one, while the database cannot be read:
 * 503 with `Retry-After`, so a crawler retries instead of reading the page as removed, `noindex`
 * in the document, and never cached, so the outage page does not outlast the outage.
 */
export function unavailableResponse(): Response {
  return new Response(UNAVAILABLE_DOCUMENT, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Retry-After": String(UNAVAILABLE_RETRY_AFTER_SECONDS),
      "Cache-Control": "no-store",
    },
  });
}
