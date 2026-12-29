import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

/**
 * Crawlers that must find the title, description and canonical in the document's `<head>`: the AI
 * answer engines and link previews that run no script, and Google, which takes a canonical from
 * the `<head>` alone while Next streams it into the body.
 */
const HEAD_READERS = [
  "Googlebot",
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-User",
  "PerplexityBot",
  "CCBot",
  "Mastodon",
  "Bluesky",
];

/**
 * The crawlers Next renders the whole document for before sending a byte (`htmlLimitedBots` in
 * `next.config.ts`): Next's own list, which has none of them, extended rather than restated.
 */
export const HTML_LIMITED_BOTS = new RegExp(
  `${HTML_LIMITED_BOT_UA_RE.source}|${HEAD_READERS.join("|")}`,
  HTML_LIMITED_BOT_UA_RE.flags
);

/** Next streams to a user agent longer than this whatever it names, so it is no bot here either. */
const MAX_BOT_USER_AGENT_LENGTH = 1024;

/** Whether `userAgent` is one of `HTML_LIMITED_BOTS`, which never see a streamed page. */
export function isHtmlLimitedBot(userAgent: string | null): boolean {
  if (userAgent === null || userAgent.length > MAX_BOT_USER_AGENT_LENGTH) {
    return false;
  }

  return HTML_LIMITED_BOTS.test(userAgent);
}
