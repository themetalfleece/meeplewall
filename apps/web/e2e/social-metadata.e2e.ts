import { type APIRequestContext, expect, test } from "@playwright/test";
import {
  SEED_GAME,
  SEED_USERNAME,
  SEEDED_ORIGIN,
  WAITING_GAME_ID,
} from "./fixtures";

// The Open Graph and Twitter tags in the served `<head>`, read over HTTP with no browser and with
// an AI crawler's user agent, which reads the first `<head>` alone.

const GPT_BOT =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)";

const storedGamePath = `/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;

/** The document's `<head>`, read as GPTBot. */
async function headOf({
  request,
  path,
}: {
  request: APIRequestContext;
  path: string;
}): Promise<string> {
  const response = await request.get(path, {
    maxRedirects: 0,
    headers: { "user-agent": GPT_BOT },
  });
  expect(response.status(), path).toBe(200);
  const html = await response.text();
  const headEnd = html.indexOf("</head>");
  expect(headEnd, path).toBeGreaterThan(0);

  return html.slice(0, headEnd);
}

/** The `content` of every `<meta>` whose `property` or `name` is exactly `key`, in order. */
function metaContents({ head, key }: { head: string; key: string }): string[] {
  const tags =
    head.match(/<meta\b[^>]*\b(?:property|name)="[^"]*"[^>]*>/g) ?? [];

  return tags
    .filter((tag) => tag.includes(`="${key}"`))
    .map((tag) => /\bcontent="([^"]*)"/.exec(tag)?.[1] ?? "");
}

/** The `href` of every canonical link. */
function canonicalHrefs(head: string): string[] {
  return [...head.matchAll(/<link\b[^>]*\brel="canonical"[^>]*>/g)].map(
    ([tag]) => /\bhref="([^"]*)"/.exec(tag)?.[1] ?? ""
  );
}

for (const [path, canonicalPath] of [
  [storedGamePath, storedGamePath],
  [`/u/${SEED_USERNAME}`, `/u/${SEED_USERNAME}`],
  [`/u/${SEED_USERNAME}${storedGamePath}`, storedGamePath],
] as const) {
  test(`puts og:url at the canonical, og:site_name and a large Twitter card with the page's image in ${path}'s head`, async ({
    request,
  }) => {
    const head = await headOf({ request, path });
    const canonical = `${SEEDED_ORIGIN}${canonicalPath}`;
    const openGraphImages = metaContents({ head, key: "og:image" });

    expect(canonicalHrefs(head)).toEqual([canonical]);
    expect(metaContents({ head, key: "og:url" })).toEqual([canonical]);
    expect(metaContents({ head, key: "og:site_name" })).toEqual(["Meeplewall"]);
    expect(metaContents({ head, key: "twitter:card" })).toEqual([
      "summary_large_image",
    ]);
    expect(openGraphImages).toEqual([
      expect.stringMatching(
        new RegExp(`^${SEEDED_ORIGIN}${path}/opengraph-image\\?`)
      ),
    ]);
    expect(metaContents({ head, key: "twitter:image" })).toEqual(
      openGraphImages
    );
  });
}

test("puts no og:url and no social image in the waiting page's head", async ({
  request,
}) => {
  const head = await headOf({ request, path: `/g/${WAITING_GAME_ID}` });

  expect(metaContents({ head, key: "og:url" })).toEqual([]);
  expect(metaContents({ head, key: "og:image" })).toEqual([]);
  expect(metaContents({ head, key: "twitter:image" })).toEqual([]);
});
