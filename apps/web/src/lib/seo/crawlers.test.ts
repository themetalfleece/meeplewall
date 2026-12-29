import { describe, expect, it } from "vitest";
import { isCrawler } from "./crawlers";

const BROWSER =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

describe("isCrawler", () => {
  it.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Mozilla/5.0 (compatible; YandexBot/3.0)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36",
    "Screaming Frog SEO Spider/20.0",
    "some-crawler/1.0",
  ])("knows %s for a crawler", (userAgent) => {
    expect(isCrawler(userAgent)).toBe(true);
  });

  it("takes a browser, or a request with no user agent, for a visitor", () => {
    expect(isCrawler(BROWSER)).toBe(false);
    expect(isCrawler(null)).toBe(false);
    expect(
      isCrawler(
        "Mozilla/5.0 (Linux; Android 11; CUBOT X19) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36"
      )
    ).toBe(false);
  });
});
