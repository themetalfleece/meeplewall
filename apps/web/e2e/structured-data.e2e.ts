import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test, waitForHydratedEffects } from "./browser";
import {
  SEED_GAME,
  SEED_USERNAME,
  SEEDED_ORIGIN,
  WAITING_GAME_ID,
} from "./fixtures";

// The game pages' schema.org data in the HTML the standalone server sends, read over HTTP as an
// AI crawler that runs no JavaScript, and in the browser once a game opens beside a collection.

const GPT_BOT =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)";

const storedGamePath = `/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;

const JSON_LD_SELECTOR = 'script[type="application/ld+json"]';

/**
 * The text of every JSON-LD element in `html`. The copy React's payload carries for hydration is
 * a string inside another script, not an element, so it is not counted.
 */
function jsonLdBlocksOf(html: string): string[] {
  return [
    ...html.matchAll(
      /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([^<]*)<\/script>/g
    ),
  ].map(([, text = ""]) => text);
}

/** The HTML `path` answers GPTBot with, after checking its status. */
async function htmlOf({
  request,
  path,
  status,
}: {
  request: APIRequestContext;
  path: string;
  status: number;
}): Promise<string> {
  const response = await request.get(path, {
    maxRedirects: 0,
    headers: { "user-agent": GPT_BOT },
  });
  expect(response.status(), path).toBe(status);

  return response.text();
}

for (const path of [storedGamePath, `/u/${SEED_USERNAME}${storedGamePath}`]) {
  test(`serves ${path} one BoardGame block that parses, at the game's canonical /g/ address`, async ({
    request,
  }) => {
    const blocks = jsonLdBlocksOf(await htmlOf({ request, path, status: 200 }));

    expect(blocks).toHaveLength(1);
    expect(JSON.parse(blocks[0] ?? "")).toMatchObject({
      "@context": "https://schema.org",
      "@type": "BoardGame",
      name: "CATAN",
      url: `${SEEDED_ORIGIN}${storedGamePath}`,
      sameAs: `https://boardgamegeek.com/boardgame/${SEED_GAME.bggId}`,
      author: [
        {
          "@type": "Person",
          name: "Klaus Teuber",
          sameAs: "https://boardgamegeek.com/boardgamedesigner/11",
        },
      ],
    });
  });
}

test("serves the waiting page with no schema.org block", async ({
  request,
}) => {
  const html = await htmlOf({
    request,
    path: `/g/${WAITING_GAME_ID}`,
    status: 200,
  });

  expect(html).toContain("Fetching");
  expect(jsonLdBlocksOf(html)).toEqual([]);
  expect(html).not.toContain("application/ld+json");
});

test("serves a game that cannot be one its 404 with no schema.org block", async ({
  request,
}) => {
  const html = await htmlOf({ request, path: "/g/foo", status: 404 });

  expect(html).not.toContain("application/ld+json");
});

/** The `[name, shown]` of every JSON-LD element in the page's document, in document order. */
async function blocksIn(page: Page): Promise<[string, boolean][]> {
  const blocks = await page.locator(JSON_LD_SELECTOR).evaluateAll((scripts) =>
    scripts.map((script) => ({
      text: script.textContent ?? "",
      shown: script.parentElement?.checkVisibility() ?? false,
    }))
  );

  return blocks.map(({ text, shown }) => {
    const data: unknown = JSON.parse(text);
    const name =
      typeof data === "object" && data !== null && "name" in data
        ? String(data.name)
        : "";

    return [name, shown];
  });
}

/** Clicks the collection's first link to the game at `gamePath` and waits for its address. */
async function openFromCollection({
  page,
  gamePath,
}: {
  page: Page;
  gamePath: string;
}): Promise<void> {
  const path = `/u/${SEED_USERNAME}${gamePath}`;
  await page.getByRole("main").locator(`a[href^="${path}"]`).first().click();
  await expect(page).toHaveURL(`${SEEDED_ORIGIN}${path}`);
}

// Next keeps up to three earlier routes in the page, hidden, so a game the pane showed before
// keeps its block in a hidden route; a crawler loads each address on its own and reads one.
test("shows only the open game's block as games open beside the collection, never one game's twice", async ({
  page,
}) => {
  await page.goto(`/u/${SEED_USERNAME}`);
  await waitForHydratedEffects(
    page.getByRole("main").getByRole("heading", { level: 1 })
  );
  expect(await blocksIn(page)).toEqual([]);

  await openFromCollection({ page, gamePath: storedGamePath });
  await expect(page.locator(JSON_LD_SELECTOR)).toHaveCount(1);
  expect(await blocksIn(page)).toEqual([["CATAN", true]]);

  await openFromCollection({ page, gamePath: "/g/822-carcassonne" });
  await expect(page.locator(JSON_LD_SELECTOR)).toHaveCount(2);
  await expect
    .poll(() => blocksIn(page))
    .toEqual([
      ["Carcassonne", true],
      ["CATAN", false],
    ]);

  await page.goBack();
  await expect
    .poll(() => blocksIn(page))
    .toEqual([
      ["CATAN", true],
      ["Carcassonne", false],
    ]);
});
