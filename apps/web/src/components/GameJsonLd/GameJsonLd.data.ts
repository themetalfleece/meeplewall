import type { GameCredit } from "@meeplewall/db/schema/bgg-games";
import { flattenDescription } from "@/lib/game/description";
import { externalLinks } from "@/lib/navigation/external-links";
import type {
  BoardGameLd,
  CreditLd,
  JsonLdGame,
  PlayerCountLd,
} from "./GameJsonLd.types";

/** How many publishers the block names, in BGG's order: a game can list dozens of editions. */
export const JSON_LD_PUBLISHER_LIMIT = 5;

/** A name wholly in one pair of parentheses, as BGG writes its placeholder credits. */
const PLACEHOLDER_CREDIT = /^\([^()]+\)$/;

/** `value` when BGG gave a count above zero, else undefined: BGG stores 0 for "not given". */
function positive(value: number | null): number | undefined {
  if (value === null || value <= 0) {
    return undefined;
  }

  return value;
}

/**
 * The ends of a range BGG gives above zero, low then high, as `formatRange` orders them for the
 * page: BGG can store a minimum above the maximum. One end given is both ends; none is null.
 */
function rangeEnds(range: {
  min: number | null;
  max: number | null;
}): { low: number; high: number } | null {
  const ends = [positive(range.min), positive(range.max)].filter(
    (end) => end !== undefined
  );
  if (ends.length === 0) {
    return null;
  }

  return { low: Math.min(...ends), high: Math.max(...ends) };
}

/** The player range, either end left out when BGG gives only the other. */
function playerCount(
  players: JsonLdGame["players"]
): PlayerCountLd | undefined {
  const ends = rangeEnds(players);
  if (ends === null) {
    return undefined;
  }
  if (positive(players.min) === undefined) {
    return {
      "@type": "QuantitativeValue",
      minValue: undefined,
      maxValue: ends.high,
    };
  }
  if (positive(players.max) === undefined) {
    return {
      "@type": "QuantitativeValue",
      minValue: ends.low,
      maxValue: undefined,
    };
  }

  return {
    "@type": "QuantitativeValue",
    minValue: ends.low,
    maxValue: ends.high,
  };
}

/**
 * The longest play time BGG gives, the maximum or else the minimum, as an ISO 8601 duration in
 * minutes, such as `PT90M`.
 */
function timeRequired(playTime: JsonLdGame["playTime"]): string | undefined {
  const ends = rangeEnds(playTime);
  if (ends === null) {
    return undefined;
  }

  return `PT${ends.high}M`;
}

/**
 * The year as an ISO 8601 year of four digits. It arrives positive or null, since the BGG parser
 * stores a year of zero or below as null; the guard keeps a year before 1 out all the same, as a
 * schema.org date cannot hold one without the expanded form most readers reject.
 */
function datePublished(year: number | null): string | undefined {
  const published = positive(year);
  if (published === undefined) {
    return undefined;
  }

  return String(published).padStart(4, "0");
}

function description(text: string | null): string | undefined {
  const flattened = text === null ? "" : flattenDescription(text);
  if (flattened === "") {
    return undefined;
  }

  return flattened;
}

/**
 * A name BGG gives in place of a credit, wholly in parentheses: `(Uncredited)`,
 * `(Self-Published)`, `(Unknown)`, `(Public Domain)`, `(Web published)`. It names no person or
 * company, so the block leaves it out.
 */
function isPlaceholderCredit(name: string): boolean {
  return PLACEHOLDER_CREDIT.test(name.trim());
}

function credits({
  names,
  type,
  linkOf,
  limit,
}: {
  names: GameCredit[];
  type: CreditLd["@type"];
  linkOf: (creditId: number) => string;
  /** How many of the real credits to name, in BGG's order. */
  limit: number;
}): CreditLd[] | undefined {
  const named = names
    .filter((credit) => !isPlaceholderCredit(credit.name))
    .slice(0, limit);
  if (named.length === 0) {
    return undefined;
  }

  return named.map((credit) => ({
    "@type": type,
    name: credit.name,
    sameAs: linkOf(credit.id),
  }));
}

function genre(categories: string[]): string[] | undefined {
  if (categories.length === 0) {
    return undefined;
  }

  return categories;
}

/**
 * The schema.org `BoardGame` for a stored game, from the fields its page already read, at
 * `canonicalUrl`, the absolute `/g/` address both game routes name as canonical. Every field
 * without data is undefined, so it is left out; there is no rating, artist or expansion.
 */
export function boardGameLd({
  game,
  canonicalUrl,
}: {
  game: JsonLdGame;
  canonicalUrl: string;
}): BoardGameLd {
  return {
    "@context": "https://schema.org",
    "@type": "BoardGame",
    name: game.name,
    url: canonicalUrl,
    image: game.images.processedCoverUrl ?? undefined,
    description: description(game.description),
    numberOfPlayers: playerCount(game.players),
    timeRequired: timeRequired(game.playTime),
    datePublished: datePublished(game.year),
    author: credits({
      names: game.designers,
      type: "Person",
      linkOf: externalLinks.bggDesigner,
      limit: Number.POSITIVE_INFINITY,
    }),
    publisher: credits({
      names: game.publishers,
      type: "Organization",
      linkOf: externalLinks.bggPublisher,
      limit: JSON_LD_PUBLISHER_LIMIT,
    }),
    genre: genre(game.categories),
    sameAs: externalLinks.bggGame(game.bggId),
  };
}

/**
 * `data` as JSON safe inside an HTML `<script>`: every `<` is written as the six-character escape
 * `\u003c`, so a description holding `</script>` or `<!--` cannot end or change the element, and
 * U+2028 and U+2029 are escaped for readers that take the block as JavaScript. `JSON.parse` reads back the same value.
 */
export function serialiseJsonLd(data: BoardGameLd): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}
