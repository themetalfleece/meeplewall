import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";
import { describe, expect, it } from "vitest";
import { HTML_LIMITED_BOTS, isHtmlLimitedBot } from "./html-limited-bots";

describe("isHtmlLimitedBot", () => {
  it.each([
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
    "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    "OAI-SearchBot/1.0; +https://openai.com/searchbot",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "facebookexternalhit/1.1",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
    "Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
    "CCBot/2.0 (https://commoncrawl.org/faq/)",
    "Mastodon/4.3.0 (http.rb/5.2.0; +https://mastodon.social/)",
    "Mozilla/5.0 (compatible; Bluesky Cardyb/1.1; +mailto:support@bsky.app)",
  ])("is true for %s", (userAgent) => {
    expect(isHtmlLimitedBot(userAgent)).toBe(true);
  });

  it.each([
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
    "",
  ])("is false for %j, which Next streams to", (userAgent) => {
    expect(isHtmlLimitedBot(userAgent)).toBe(false);
  });

  it("is false with no user agent", () => {
    expect(isHtmlLimitedBot(null)).toBe(false);
  });

  it("is false for a user agent over 1024 characters, which Next streams to whatever it names", () => {
    expect(isHtmlLimitedBot(`GPTBot/1.2 ${"x".repeat(1024)}`)).toBe(false);
  });
});

describe("HTML_LIMITED_BOTS", () => {
  it("extends Next's own list, keeping its flags", () => {
    expect(
      HTML_LIMITED_BOTS.source.startsWith(HTML_LIMITED_BOT_UA_RE.source)
    ).toBe(true);
    expect(HTML_LIMITED_BOTS.flags).toBe(HTML_LIMITED_BOT_UA_RE.flags);
  });
});
