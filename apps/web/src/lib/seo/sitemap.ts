import { siteUrl } from "@/lib/config/env";
import { routes } from "@/lib/navigation/route-params";
import { UNAVAILABLE_RETRY_AFTER_SECONDS } from "@/lib/server/unavailable-page";

/**
 * Game addresses in one file of the game sitemap, under the protocol's 50,000 URLs and 50 MB a
 * file with room to spare: a game address is under 100 bytes.
 */
export const GAMES_PER_SITEMAP = 45_000;

const SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";

const GAME_SITEMAP_FILE = /^([1-9][0-9]{0,8})\.xml$/;

/** How many files the game sitemap needs for `gameCount` stored games; none for none. */
export function gameSitemapCount(gameCount: number): number {
  return Math.ceil(gameCount / GAMES_PER_SITEMAP);
}

/**
 * The page number in a game sitemap's file name, `1.xml` for the first, or null for any other
 * name, `01.xml` and `0.xml` included, so each file has one address.
 */
export function parseGameSitemapPage(fileName: string): number | null {
  const page = GAME_SITEMAP_FILE.exec(fileName)?.[1];

  return page === undefined ? null : Number(page);
}

/** `path` as an absolute URL on the configured site origin, never the request's host. */
export function absoluteUrl(path: string): string {
  return new URL(path, siteUrl()).href;
}

/** `text` with the five characters XML gives a meaning escaped, so it reads back as written. */
export function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function xmlDocument({
  root,
  entry,
  locations,
}: {
  root: string;
  entry: string;
  locations: readonly string[];
}): string {
  const entries = locations.map(
    (location) => `<${entry}><loc>${escapeXml(location)}</loc></${entry}>\n`
  );

  return `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="${SITEMAP_NAMESPACE}">\n${entries.join("")}</${root}>\n`;
}

/** A sitemap index naming each sitemap file at `locations`, in order. */
export function sitemapIndexXml(locations: readonly string[]): string {
  return xmlDocument({ root: "sitemapindex", entry: "sitemap", locations });
}

/**
 * A sitemap listing each page at `locations`, in order. It carries no `lastmod`: nothing stored
 * changes only when a page's content does. It carries no `changefreq` or `priority` either.
 */
export function urlSetXml(locations: readonly string[]): string {
  return xmlDocument({ root: "urlset", entry: "url", locations });
}

/** The absolute addresses of every sitemap file, the pages file first, for `gameCount` games. */
export function sitemapFileUrls(gameCount: number): string[] {
  const paths = [routes.pagesSitemap()];
  for (let page = 1; page <= gameSitemapCount(gameCount); page += 1) {
    paths.push(routes.gamesSitemap(page));
  }

  return paths.map(absoluteUrl);
}

/** A sitemap file's answer. */
export function sitemapResponse(xml: string): Response {
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}

/**
 * The answer while the database cannot be read: 503 with `Retry-After`, never cached, so a
 * crawler tries again later instead of reading an empty sitemap as every page removed.
 */
export function sitemapUnavailableResponse(): Response {
  return new Response("The sitemap cannot be read right now.\n", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Retry-After": String(UNAVAILABLE_RETRY_AFTER_SECONDS),
      "Cache-Control": "no-store",
    },
  });
}

/** The answer for a sitemap file that does not exist. */
export function sitemapNotFoundResponse(): Response {
  return new Response("No such sitemap.\n", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
