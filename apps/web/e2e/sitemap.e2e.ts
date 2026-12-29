import type { APIRequestContext } from "@playwright/test";
import { expect, storeGame, test } from "./browser";
import {
  INTERNAL_REVALIDATE_SECRET,
  MARKED_GAME_ID,
  SEED_GAME,
  SEED_USERNAME,
  SEEDED_ORIGIN,
  UNREACHABLE_ORIGIN,
  WAITING_GAME_ID,
} from "./fixtures";

// robots.txt and the sitemap as the standalone server sends them, read over HTTP with no browser.

/** A game id no other suite stores, which this one stores to see it join the sitemap. */
const JOINING_GAME = { bggId: 99_999_990, name: "Sitemap Joiner" };

/** Every `<loc>` of a sitemap or index, its entities read back. */
function locationsOf(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, location = ""]) =>
    location.replaceAll("&amp;", "&")
  );
}

/** The XML body of a sitemap file that answered 200 as XML. */
async function sitemapXml({
  request,
  path,
}: {
  request: APIRequestContext;
  path: string;
}): Promise<string> {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  expect(response.headers()["content-type"], path).toBe(
    "application/xml; charset=utf-8"
  );
  const xml = await response.text();
  expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'), path).toBe(
    true
  );

  return xml;
}

test("robots.txt allows every crawler and names the sitemap index at its absolute address", async ({
  request,
}) => {
  const response = await request.get("/robots.txt");

  // The file is prerendered, so it names the origin the build was given, which the suite's
  // servers do not share; the build's origin is checked by the unit test.
  expect(response.status()).toBe(200);
  expect(await response.text()).toMatch(
    /^User-Agent: \*\nAllow: \/\n\nSitemap: https?:\/\/[^/\s]+\/sitemap\.xml\n$/
  );
});

test("the sitemap index names the pages file and one game file, at absolute addresses", async ({
  request,
}) => {
  const xml = await sitemapXml({ request, path: "/sitemap.xml" });

  expect(xml).toContain("<sitemapindex ");
  expect(locationsOf(xml)).toEqual([
    `${SEEDED_ORIGIN}/sitemaps/pages.xml`,
    `${SEEDED_ORIGIN}/sitemaps/games/1.xml`,
  ]);
});

test("the pages file lists the home page and no collection outside the curated list", async ({
  request,
}) => {
  const xml = await sitemapXml({ request, path: "/sitemaps/pages.xml" });

  expect(locationsOf(xml)).toEqual([`${SEEDED_ORIGIN}/`]);
  expect(xml).not.toContain(SEED_USERNAME);
});

test("the game file lists stored games at their canonical address, and no marked or waiting id", async ({
  request,
}) => {
  const xml = await sitemapXml({ request, path: "/sitemaps/games/1.xml" });
  const locations = locationsOf(xml);

  expect(locations).toContain(
    `${SEEDED_ORIGIN}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`
  );
  for (const location of locations) {
    expect(location).toMatch(
      new RegExp(`^${SEEDED_ORIGIN}/g/[1-9][0-9]*(-[a-z0-9-]+)?$`)
    );
  }
  expect(xml).not.toContain(`/g/${MARKED_GAME_ID}`);
  expect(xml).not.toContain(`/g/${WAITING_GAME_ID}`);
  expect(xml).not.toContain("<lastmod>");
});

test("a game file past the last answers 404", async ({ request }) => {
  expect((await request.get("/sitemaps/games/2.xml")).status()).toBe(404);
});

test("a game stored and revalidated joins the game file", async ({
  request,
  seededDatabase,
}) => {
  const path = `/g/${JOINING_GAME.bggId}-sitemap-joiner`;
  await sitemapXml({ request, path: "/sitemaps/games/1.xml" });

  await storeGame(seededDatabase, JOINING_GAME);
  const revalidated = await request.post("/api/internal/revalidate", {
    headers: { authorization: `Bearer ${INTERNAL_REVALIDATE_SECRET}` },
    data: { bggGameId: JOINING_GAME.bggId },
  });
  expect(revalidated.status()).toBe(200);

  // The first request after the expiry may be served the stale copy while the read runs again.
  await expect
    .poll(async () => sitemapXml({ request, path: "/sitemaps/games/1.xml" }))
    .toContain(`${SEEDED_ORIGIN}${path}`);
});

for (const path of [
  "/sitemap.xml",
  "/sitemaps/pages.xml",
  "/sitemaps/games/1.xml",
]) {
  test(`${path} answers 503 with Retry-After, never an empty sitemap, while the database cannot be read`, async ({
    request,
  }) => {
    const response = await request.get(`${UNREACHABLE_ORIGIN}${path}`);

    expect(response.status()).toBe(503);
    expect(response.headers()["retry-after"]).toBe("120");
    expect(await response.text()).not.toContain("<");
  });
}
