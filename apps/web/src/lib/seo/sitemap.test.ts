// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  absoluteUrl,
  escapeXml,
  GAMES_PER_SITEMAP,
  gameSitemapCount,
  parseGameSitemapPage,
  sitemapFileUrls,
  sitemapIndexXml,
  sitemapNotFoundResponse,
  sitemapResponse,
  sitemapUnavailableResponse,
  urlSetXml,
} from "./sitemap";

/** The document `xml` parses to, failing the test when it is not well formed. */
function parseXml(xml: string): Document {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  expect(document.getElementsByTagName("parsererror")).toHaveLength(0);

  return document;
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "https://meeplewall.com");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("gameSitemapCount", () => {
  it("needs no file for no game, one up to a full file, and another one past it", () => {
    expect(gameSitemapCount(0)).toBe(0);
    expect(gameSitemapCount(1)).toBe(1);
    expect(gameSitemapCount(GAMES_PER_SITEMAP)).toBe(1);
    expect(gameSitemapCount(GAMES_PER_SITEMAP + 1)).toBe(2);
  });

  it("keeps each file under the protocol's 50,000 addresses", () => {
    expect(GAMES_PER_SITEMAP).toBe(45_000);
  });
});

describe("parseGameSitemapPage", () => {
  it("reads the page from a file name counted from 1", () => {
    expect(parseGameSitemapPage("1.xml")).toBe(1);
    expect(parseGameSitemapPage("12.xml")).toBe(12);
  });

  it("refuses any other name, so each file has one address", () => {
    for (const fileName of [
      "0.xml",
      "01.xml",
      "1",
      "1.xml.gz",
      "-1.xml",
      "a.xml",
      "",
    ]) {
      expect(parseGameSitemapPage(fileName), fileName).toBeNull();
    }
  });
});

describe("absoluteUrl", () => {
  it("builds the address on the configured origin", () => {
    expect(absoluteUrl("/g/13-catan")).toBe(
      "https://meeplewall.com/g/13-catan"
    );
    expect(absoluteUrl("/")).toBe("https://meeplewall.com/");
  });
});

describe("escapeXml", () => {
  it("escapes the five characters XML gives a meaning", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });
});

describe("urlSetXml", () => {
  it("lists each address in a loc that reads back as written, with no lastmod, changefreq or priority", () => {
    const locations = [
      "https://meeplewall.com/",
      "https://meeplewall.com/u/a?b=1&c=<2>",
    ];

    const xml = urlSetXml(locations);
    const document = parseXml(xml);

    expect(document.documentElement.tagName).toBe("urlset");
    expect(document.documentElement.namespaceURI).toBe(
      "http://www.sitemaps.org/schemas/sitemap/0.9"
    );
    expect(
      [...document.getElementsByTagName("loc")].map((loc) => loc.textContent)
    ).toEqual(locations);
    for (const tag of ["lastmod", "changefreq", "priority"]) {
      expect(xml).not.toContain(`<${tag}>`);
    }
  });

  it("is a valid empty list for no address", () => {
    expect(parseXml(urlSetXml([])).getElementsByTagName("url")).toHaveLength(0);
  });
});

describe("sitemapIndexXml", () => {
  it("names each sitemap file in a loc of its own", () => {
    const document = parseXml(
      sitemapIndexXml(["https://meeplewall.com/sitemaps/pages.xml"])
    );

    expect(document.documentElement.tagName).toBe("sitemapindex");
    expect(
      [...document.querySelectorAll("sitemap > loc")].map(
        (loc) => loc.textContent
      )
    ).toEqual(["https://meeplewall.com/sitemaps/pages.xml"]);
  });
});

describe("sitemapFileUrls", () => {
  it("names the pages file alone when no game is stored", () => {
    expect(sitemapFileUrls(0)).toEqual([
      "https://meeplewall.com/sitemaps/pages.xml",
    ]);
  });

  it("names the pages file, then each game file from 1", () => {
    expect(sitemapFileUrls(GAMES_PER_SITEMAP * 2 + 1)).toEqual([
      "https://meeplewall.com/sitemaps/pages.xml",
      "https://meeplewall.com/sitemaps/games/1.xml",
      "https://meeplewall.com/sitemaps/games/2.xml",
      "https://meeplewall.com/sitemaps/games/3.xml",
    ]);
  });
});

describe("sitemap responses", () => {
  it("serves a sitemap as XML", async () => {
    const response = sitemapResponse("<urlset/>");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/xml; charset=utf-8"
    );
    expect(await response.text()).toBe("<urlset/>");
  });

  it("answers an outage with 503, Retry-After and no-store, and no sitemap", async () => {
    const response = sitemapUnavailableResponse();

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).not.toContain("<");
  });

  it("answers a missing file with 404", () => {
    expect(sitemapNotFoundResponse().status).toBe(404);
  });
});
