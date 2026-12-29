import type { APIRequestContext } from "@playwright/test";
import { BGG_NOTICE, SITE_DESCRIPTION } from "../src/lib/config/brand";
import { externalLinks } from "../src/lib/navigation/external-links";
import { routes } from "../src/lib/navigation/route-params";
import { expect, GOOGLEBOT_USER_AGENT, test } from "./browser";
import { EMPTY_USERNAME } from "./coverage-data";
import {
  SEED_GAME,
  SEED_USERNAME,
  SEEDED_ORIGIN,
  UNREACHABLE_ORIGIN,
  WAITING_GAME_ID,
} from "./fixtures";

// Every public route as a crawler that runs no JavaScript receives it: its status, one of each tag
// that describes it, one top heading and the footer's credit, all in the served document; then
// that the sitemap, robots.txt and the pages' own links agree with those routes. The structured
// data, the social images and the redirects have suites of their own (`structured-data`,
// `social-metadata`, `statuses`), and so do the sitemap's files (`sitemap`).

const CRAWLERS = {
  Googlebot: GOOGLEBOT_USER_AGENT,
  GPTBot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
};

const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug });
const collectionPath = routes.collection(SEED_USERNAME);

/** What a crawler must read off one address. */
interface PublicPage {
  address: string;
  status: number;
  title: string;
  /** Null where the page gives none; the site's own on the pages that need no better one. */
  description: string | null;
  /** The path the page names as its one address, or null where it names none. */
  canonicalPath: string | null;
  isIndexable: boolean;
  heading: string;
  /** Set where the page carries Open Graph and Twitter cards. */
  hasCards: boolean;
}

const PUBLIC_PAGES: PublicPage[] = [
  {
    address: routes.home(),
    status: 200,
    title: "Meeplewall",
    description: SITE_DESCRIPTION,
    canonicalPath: routes.home(),
    isIndexable: true,
    heading: "Board game collections, shelved as boxes.",
    hasCards: true,
  },
  {
    address: gamePath,
    status: 200,
    title: "CATAN | Meeplewall",
    description: "CATAN on BoardGameGeek, as a 3D box.",
    canonicalPath: gamePath,
    isIndexable: true,
    heading: "CATAN (1995)",
    hasCards: true,
  },
  {
    address: collectionPath,
    status: 200,
    title: "seed-user's collection | Meeplewall",
    description: "seed-user's board game collection from BoardGameGeek.",
    canonicalPath: collectionPath,
    isIndexable: true,
    heading: "seed-user’s collection",
    hasCards: true,
  },
  {
    address: `${collectionPath}?view=grid&sort=year&shelf=owned&shelf=wishlist`,
    status: 200,
    title: "seed-user's collection | Meeplewall",
    description: "seed-user's board game collection from BoardGameGeek.",
    canonicalPath: collectionPath,
    isIndexable: true,
    heading: "seed-user’s collection",
    hasCards: true,
  },
  {
    address: `${collectionPath}?q=azul`,
    status: 200,
    title: "seed-user's collection | Meeplewall",
    description: "seed-user's board game collection from BoardGameGeek.",
    canonicalPath: collectionPath,
    isIndexable: false,
    heading: "seed-user’s collection",
    hasCards: true,
  },
  {
    address: `${collectionPath}${gamePath}`,
    status: 200,
    title: "CATAN in seed-user's collection | Meeplewall",
    description: "CATAN on BoardGameGeek, as a 3D box.",
    canonicalPath: gamePath,
    isIndexable: true,
    heading: "CATAN (1995)",
    hasCards: true,
  },
  {
    address: `${collectionPath}${gamePath}?players=4`,
    status: 200,
    title: "CATAN in seed-user's collection | Meeplewall",
    description: "CATAN on BoardGameGeek, as a 3D box.",
    canonicalPath: gamePath,
    isIndexable: false,
    heading: "CATAN (1995)",
    hasCards: true,
  },
  {
    address: routes.collection(EMPTY_USERNAME),
    status: 200,
    title: "empty-shelves's collection | Meeplewall",
    description: "empty-shelves's board game collection from BoardGameGeek.",
    canonicalPath: routes.collection(EMPTY_USERNAME),
    isIndexable: false,
    heading: "empty-shelves’s collection",
    hasCards: true,
  },
  {
    address: `/g/${WAITING_GAME_ID}`,
    status: 200,
    title: "Fetching a game | Meeplewall",
    description: SITE_DESCRIPTION,
    canonicalPath: null,
    isIndexable: false,
    heading: "Fetching this game from BoardGameGeek",
    hasCards: false,
  },
  {
    address: routes.about(),
    status: 200,
    title: "About | Meeplewall",
    description:
      "What Meeplewall is, where its data comes from, and who it is not affiliated with.",
    canonicalPath: routes.about(),
    isIndexable: false,
    heading: "About Meeplewall",
    hasCards: true,
  },
  {
    address: routes.privacy(),
    status: 200,
    title: "Privacy | Meeplewall",
    description: "What Meeplewall stores, why, and how to have it removed.",
    canonicalPath: routes.privacy(),
    isIndexable: false,
    heading: "Privacy",
    hasCards: true,
  },
  {
    address: "/offline",
    status: 200,
    title: "Offline | Meeplewall",
    description: SITE_DESCRIPTION,
    canonicalPath: null,
    isIndexable: false,
    heading: "You are offline",
    hasCards: false,
  },
  {
    address: "/no-such-page",
    status: 404,
    title: "Meeplewall",
    description: SITE_DESCRIPTION,
    canonicalPath: null,
    isIndexable: false,
    heading: "Not found",
    hasCards: false,
  },
  {
    address: `${UNREACHABLE_ORIGIN}${collectionPath}`,
    status: 503,
    title: "Something went wrong | Meeplewall",
    description: null,
    canonicalPath: null,
    isIndexable: false,
    heading: "Something went wrong",
    hasCards: false,
  },
];

function decodeEntities(text: string): string {
  return text
    .replaceAll(/&#x([0-9a-f]+);/gi, (_entity, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/** The document without its scripts and styles, which name its tags in strings. */
function markupOf(html: string): string {
  return html.replaceAll(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, "");
}

/** The words of every `tag` element, its inner tags dropped. */
function textsOf({ html, tag }: { html: string; tag: string }): string[] {
  return [
    ...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "g")),
  ].map(([, inner = ""]) =>
    decodeEntities(inner.replaceAll(/<[^>]*>/g, ""))
      .replaceAll(/\s+/g, " ")
      .trim()
  );
}

function attributeOf({
  tag,
  name,
}: {
  tag: string;
  name: string;
}): string | null {
  const value = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
  return value === undefined ? null : decodeEntities(value);
}

/** The `content` of every `<meta>` whose `name` or `property` is `key`. */
function metaOf({
  html,
  key,
}: {
  html: string;
  key: string;
}): (string | null)[] {
  return [...html.matchAll(/<meta\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter(
      (tag) =>
        attributeOf({ tag: tag, name: "name" }) === key ||
        attributeOf({ tag: tag, name: "property" }) === key
    )
    .map((tag) => attributeOf({ tag: tag, name: "content" }));
}

function canonicalsOf(html: string): (string | null)[] {
  return [...html.matchAll(/<link\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => attributeOf({ tag: tag, name: "rel" }) === "canonical")
    .map((tag) => attributeOf({ tag: tag, name: "href" }));
}

/**
 * The path and query of an absolute address. A prerendered page carries the origin its build was
 * given, which the suite's servers do not share, and `social-metadata` proves the origin.
 */
function pathOf(address: string | null): string | null {
  if (address === null) {
    return null;
  }
  const { pathname, search } = new URL(address);
  return `${pathname}${search}`;
}

function hrefsOf(html: string): string[] {
  return [...html.matchAll(/<a\b[^>]*>/g)]
    .map(([tag]) => attributeOf({ tag: tag, name: "href" }))
    .filter((href) => href !== null);
}

/** What the crawler `userAgent` is answered at `address`, with no redirect followed. */
async function fetchAs({
  request,
  address,
  userAgent,
}: {
  request: APIRequestContext;
  address: string;
  userAgent: string;
}): Promise<{ status: number; html: string }> {
  const response = await request.get(address, {
    maxRedirects: 0,
    headers: { "user-agent": userAgent },
  });

  return { status: response.status(), html: markupOf(await response.text()) };
}

for (const [crawler, userAgent] of Object.entries(CRAWLERS)) {
  test.describe(`to ${crawler}, with no JavaScript`, () => {
    for (const expected of PUBLIC_PAGES) {
      test(`answers ${expected.address} ${expected.status} with one title, description, robots rule and top heading`, async ({
        request,
      }) => {
        const { status, html } = await fetchAs({
          request,
          address: expected.address,
          userAgent,
        });
        const head = html.slice(0, html.indexOf("</head>"));
        expect(canonicalsOf(head)).toEqual(canonicalsOf(html));
        expect(metaOf({ html: head, key: "description" })).toEqual(
          metaOf({ html, key: "description" })
        );
        expect({
          status,
          language: attributeOf({
            tag: /<html\b[^>]*>/.exec(html)?.[0] ?? "",
            name: "lang",
          }),
          titles: textsOf({ html, tag: "title" }),
          descriptions: metaOf({ html, key: "description" }),
          robots: metaOf({ html, key: "robots" }),
          headings: textsOf({ html, tag: "h1" }),
        }).toEqual({
          status: expected.status,
          language: "en",
          titles: [expected.title],
          descriptions:
            expected.description === null ? [] : [expected.description],
          robots: expected.isIndexable ? [] : ["noindex"],
          headings: [expected.heading],
        });
      });

      test(`names one address for ${expected.address}, the same to search and to share`, async ({
        request,
      }) => {
        const { html } = await fetchAs({
          request,
          address: expected.address,
          userAgent,
        });
        const named =
          expected.canonicalPath === null ? [] : [expected.canonicalPath];

        expect({
          canonicals: canonicalsOf(html).map(pathOf),
          shared: metaOf({ html, key: "og:url" }).map(pathOf),
        }).toEqual({ canonicals: named, shared: named });
      });

      test(`puts the footer's BGG credit and links home on ${expected.address}`, async ({
        request,
      }) => {
        const { html } = await fetchAs({
          request,
          address: expected.address,
          userAgent,
        });
        const [footer = "", ...otherFooters] =
          html.match(/<footer\b[\s\S]*?<\/footer>/g) ?? [];

        expect(otherFooters).toEqual([]);
        expect(footer).toContain('alt="Powered by BGG"');
        expect(hrefsOf(footer)).toContain(externalLinks.bggHome);
        expect(textsOf({ html: footer, tag: "p" })).toEqual([BGG_NOTICE]);
        expect(hrefsOf(html)).toContain(routes.home());
      });
    }

    for (const expected of PUBLIC_PAGES.filter(({ hasCards }) => hasCards)) {
      test(`shares ${expected.address} under its own title and description`, async ({
        request,
      }) => {
        const { html } = await fetchAs({
          request,
          address: expected.address,
          userAgent,
        });
        const shareTitle = expected.title.replace(/ \| Meeplewall$/, "");

        expect({
          title: metaOf({ html, key: "og:title" }),
          description: metaOf({ html, key: "og:description" }),
          type: metaOf({ html, key: "og:type" }),
          siteName: metaOf({ html, key: "og:site_name" }),
          twitterTitle: metaOf({ html, key: "twitter:title" }),
          twitterDescription: metaOf({ html, key: "twitter:description" }),
        }).toEqual({
          title: [shareTitle],
          description: [expected.description],
          type: ["website"],
          siteName: ["Meeplewall"],
          twitterTitle: [shareTitle],
          twitterDescription: [expected.description],
        });
      });
    }
  });
}

test("lists in the sitemap only games that answer 200, may be indexed and name that very address", async ({
  request,
}) => {
  const xml = await (await request.get(routes.gamesSitemap(1))).text();
  // The seed's games stand for the rest: the list is cached, so it may lack what a suite stored
  // since. The home page, the sitemap's one other entry here, is checked above.
  const sampled = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)]
    .map(([, address = ""]) => address)
    .filter((address) => /\/g\/(13|822|926|30549|230802)-/.test(address));
  expect(sampled).toHaveLength(5);

  for (const address of sampled) {
    const { status, html } = await fetchAs({
      request,
      address,
      userAgent: CRAWLERS.Googlebot,
    });
    expect(status, address).toBe(200);
    expect(metaOf({ html, key: "robots" }), address).toEqual([]);
    expect(canonicalsOf(html), address).toEqual([address]);
  }
});

for (const address of [
  routes.home(),
  routes.about(),
  routes.privacy(),
  gamePath,
  collectionPath,
]) {
  test(`draws the preview image ${address} names, at the size cards are shown`, async ({
    request,
  }) => {
    const { html } = await fetchAs({
      request,
      address,
      userAgent: CRAWLERS.Googlebot,
    });
    const image = metaOf({ html, key: "og:image" }).map(pathOf)[0] ?? "";
    const response = await request.get(image);
    const png = await response.body();

    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
    // A PNG's width and height stand at bytes 16 and 20.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
}

test("lets robots.txt keep no public page from a crawler, so each noindex can be read", async ({
  request,
}) => {
  const rules = await (await request.get("/robots.txt")).text();

  expect(rules).toContain("Allow: /");
  expect(rules).not.toMatch(/^Disallow:/im);
});

/** Every address on the site that the main kinds of page link to, as Googlebot reads them. */
async function linkedAddresses(request: APIRequestContext): Promise<string[]> {
  const linked = new Set<string>();
  for (const address of [
    routes.home(),
    gamePath,
    collectionPath,
    `${collectionPath}${gamePath}`,
    routes.about(),
    routes.privacy(),
  ]) {
    const { html } = await fetchAs({
      request,
      address,
      userAgent: CRAWLERS.Googlebot,
    });
    for (const href of hrefsOf(html)) {
      const url = new URL(href, `${SEEDED_ORIGIN}${address}`);
      if (url.origin === SEEDED_ORIGIN) {
        linked.add(`${url.pathname}${url.search}`);
      }
    }
  }

  return [...linked];
}

test("links from the home page, a game, a collection and the legal pages to nothing broken", async ({
  request,
}) => {
  const linked = await linkedAddresses(request);
  // The crawl found the games and the pages, not an empty document's nothing.
  expect(linked).toEqual(
    expect.arrayContaining([
      `${collectionPath}${gamePath}`,
      "/g/926-catan-cities-knights",
      routes.about(),
      routes.privacy(),
    ])
  );

  const broken: string[] = [];
  for (const address of linked) {
    const { status } = await fetchAs({
      request,
      address,
      userAgent: CRAWLERS.Googlebot,
    });
    if (status !== 200) {
      broken.push(`${status} ${address}`);
    }
  }
  expect(broken).toEqual([]);
});
