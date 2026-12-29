import { type APIResponse, expect, test } from "@playwright/test";
import { routes } from "../src/lib/navigation/route-params";
import {
  test as browserTest,
  waitForHydratedEffects,
  watchHydrationErrors,
} from "./browser";
import {
  MALFORMED_USERNAME,
  MARKED_GAME_ID,
  REMOVED_USERNAME,
  SEED_GAME,
  SEED_USERNAME,
  UNREACHABLE_ORIGIN,
  UNSYNCED_USERNAME,
  WAITING_GAME_ID,
} from "./fixtures";

// Statuses and robots tags as the standalone server sends them, read over HTTP with no browser,
// since only the served document shows the tags Next adds to the page's own. The not-found pages
// are also opened in a browser, since one the proxy rewrites is rendered for another path than
// the address the browser keeps, and must still hydrate.

const ROBOTS_TAG = /<meta\b[^>]*\bname="robots"[^>]*>/g;

const CANONICAL_TAG = /<link\b[^>]*\brel="canonical"[^>]*>/g;

const SOCIAL_IMAGE_TAG =
  /<meta\b[^>]*\b(?:property|name)="(?:og|twitter):image[^"]*"[^>]*>/g;

const storedGamePath = `/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;

/** Every `<meta name="robots">` tag in the document. */
async function robotsTagsOf(response: APIResponse): Promise<string[]> {
  return (await response.text()).match(ROBOTS_TAG) ?? [];
}

/**
 * Whether a cache shared between visitors (a CDN, a proxy) may keep an answer with this
 * `Cache-Control`: it may unless the answer is private or not to be stored.
 */
function isSharedCacheable(cacheControl: string | undefined): boolean {
  const directives = (cacheControl ?? "")
    .split(",")
    .map((directive) => directive.trim().toLowerCase());

  return !directives.some(
    (directive) => directive === "private" || directive === "no-store"
  );
}

/** The path of a redirect's `Location`, which Next sends as an absolute URL. */
function locationPathOf(response: APIResponse): string {
  const location = response.headers().location;
  if (location === undefined) {
    throw new Error(`No Location on the ${response.status()} answer`);
  }

  return new URL(location, response.url()).pathname;
}

test.describe("on the seeded server", () => {
  test("answers a stored game 200 with no robots tag", async ({ request }) => {
    const response = await request.get(storedGamePath, { maxRedirects: 0 });

    expect(response.status()).toBe(200);
    expect(await robotsTagsOf(response)).toEqual([]);
  });

  for (const path of [
    "/g/foo",
    `/g/${MARKED_GAME_ID}`,
    `/u/${SEED_USERNAME}/g/notanid`,
    routes.collection(MALFORMED_USERNAME),
    `${routes.collection(MALFORMED_USERNAME)}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`,
  ]) {
    test(`answers ${path} 404 with one noindex`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBe(404);
      expect(await robotsTagsOf(response)).toEqual([
        expect.stringContaining('content="noindex"'),
      ]);
    });
  }

  for (const path of [
    `/u/${REMOVED_USERNAME}`,
    `/u/${REMOVED_USERNAME}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`,
  ]) {
    test(`answers the removed user's ${path} 404 with one noindex`, async ({
      request,
    }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBe(404);
      expect(await robotsTagsOf(response)).toEqual([
        expect.stringContaining('content="noindex"'),
      ]);
    });
  }

  test("sends a marked game the fully stored collection lacks to its own page by 307, which answers 404 with one noindex", async ({
    request,
  }) => {
    const redirect = await request.get(
      `/u/${SEED_USERNAME}/g/${MARKED_GAME_ID}`,
      { maxRedirects: 0 }
    );
    expect(redirect.status()).toBe(307);
    expect(locationPathOf(redirect)).toBe(`/g/${MARKED_GAME_ID}`);

    const response = await request.get(locationPathOf(redirect), {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(404);
    expect(await robotsTagsOf(response)).toEqual([
      expect.stringContaining('content="noindex"'),
    ]);
  });

  for (const path of [
    `/g/${WAITING_GAME_ID}`,
    `/g/${WAITING_GAME_ID}-any-slug`,
  ]) {
    test(`answers ${path}, a game not stored here, 200 with the waiting page: one noindex, no canonical or social image, and no shared cache`, async ({
      request,
    }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      const html = await response.text();

      expect(response.status()).toBe(200);
      expect(html.match(ROBOTS_TAG)).toEqual([
        '<meta name="robots" content="noindex"/>',
      ]);
      expect(html.match(CANONICAL_TAG)).toBeNull();
      expect(html.match(SOCIAL_IMAGE_TAG)).toBeNull();
      expect(html).toContain("<title>Fetching a game | Meeplewall</title>");
      expect(html).toContain("Fetching this game from BoardGameGeek");
      expect(
        isSharedCacheable(response.headers()["cache-control"]),
        response.headers()["cache-control"]
      ).toBe(false);
    });
  }

  for (const [path, ownPath] of [
    [`/u/${SEED_USERNAME}/g/${WAITING_GAME_ID}`, `/g/${WAITING_GAME_ID}`],
    [`/u/never-stored/g/${WAITING_GAME_ID}-nope`, `/g/${WAITING_GAME_ID}`],
    [`/u/never-stored${storedGamePath}`, storedGamePath],
    [`/u/${UNSYNCED_USERNAME}/g/${WAITING_GAME_ID}`, `/g/${WAITING_GAME_ID}`],
  ] as const) {
    test(`sends ${path}, a game its collection cannot show, to ${ownPath} by 307, which answers 200`, async ({
      request,
    }) => {
      const redirect = await request.get(path, { maxRedirects: 0 });
      expect(redirect.status()).toBe(307);
      expect(locationPathOf(redirect)).toBe(ownPath);

      const response = await request.get(ownPath, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
    });
  }

  for (const [path, canonicalPath] of [
    [`/g/${SEED_GAME.bggId}`, storedGamePath],
    [`/g/${SEED_GAME.bggId}-stale-slug`, storedGamePath],
    [
      `/u/${SEED_USERNAME}/g/${SEED_GAME.bggId}`,
      `/u/${SEED_USERNAME}${storedGamePath}`,
    ],
  ] as const) {
    test(`fixes the slug of ${path} with a 308`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBe(308);
      expect(locationPathOf(response)).toBe(canonicalPath);
    });
  }
});

browserTest.describe("not-found pages in a browser", () => {
  for (const path of [
    `/u/${REMOVED_USERNAME}`,
    `/u/${REMOVED_USERNAME}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`,
    `/g/${MARKED_GAME_ID}`,
    "/g/foo",
    `/u/${SEED_USERNAME}/g/notanid`,
    routes.collection(MALFORMED_USERNAME),
    "/no-such-page",
  ]) {
    browserTest(
      `hydrates ${path}'s not-found page as the server rendered it, its skip link leading to the content`,
      async ({ page }) => {
        const hydrationErrors = watchHydrationErrors(page);

        const response = await page.goto(path);
        expect(response?.status()).toBe(404);
        const skipLink = page.getByRole("link", { name: /^Skip to/ });
        await waitForHydratedEffects(skipLink);
        await expect(skipLink).toHaveText("Skip to the content");

        expect(hydrationErrors).toEqual([]);
      }
    );
  }
});

test("answers a stored collection and a game in it 200 on the seeded server", async ({
  request,
}) => {
  for (const path of [
    `/u/${SEED_USERNAME}`,
    `/u/${SEED_USERNAME}${storedGamePath}`,
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });

    expect(response.status(), path).toBe(200);
  }
});

test.describe("on the server whose database is unreachable", () => {
  for (const path of [
    `/u/${SEED_USERNAME}`,
    `/u/${SEED_USERNAME}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`,
  ]) {
    test(`answers ${path} 503 with Retry-After, uncached, with one noindex`, async ({
      request,
    }) => {
      const response = await request.get(`${UNREACHABLE_ORIGIN}${path}`, {
        maxRedirects: 0,
      });

      expect(response.status()).toBe(503);
      expect(response.headers()["retry-after"]).toBe("120");
      expect(response.headers()["cache-control"]).toBe("no-store");
      expect(await robotsTagsOf(response)).toEqual([
        '<meta name="robots" content="noindex">',
      ]);
    });
  }
});

test.describe("a game page on the server whose database is unreachable", () => {
  const gptBot =
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)";

  test("answers GPTBot 503 with Retry-After and the outage page's text, one noindex", async ({
    request,
  }) => {
    const response = await request.get(
      `${UNREACHABLE_ORIGIN}${storedGamePath}`,
      {
        maxRedirects: 0,
        headers: { "user-agent": gptBot },
      }
    );
    const html = await response.text();

    expect(response.status()).toBe(503);
    expect(response.headers()["retry-after"]).toBe("120");
    expect(html).toContain("<h1>Something went wrong</h1>");
    expect(html).toContain("Powered by BGG");
    expect(html.match(ROBOTS_TAG)).toEqual([
      '<meta name="robots" content="noindex">',
    ]);
  });

  test("lets a browser through to the page, which streams its shell", async ({
    request,
  }) => {
    const response = await request.get(
      `${UNREACHABLE_ORIGIN}${storedGamePath}`,
      {
        maxRedirects: 0,
      }
    );

    expect(response.status()).toBe(200);
    expect(response.headers()["retry-after"]).toBeUndefined();
  });
});
