import {
  type CountedNoun,
  formatCount,
  formatCounted,
  formatRange,
  formatRating,
  formatWeight,
} from "@/lib/display/format";
import type { RelatedGame } from "@/lib/game/game-relations";
import type { GameView } from "@/lib/game/games";
import { routes } from "@/lib/navigation/route-params";
import type {
  CollectionContext,
  CreditRow,
  GameExpansions,
  GameFact,
  GameTag,
} from "./GameDetail.types";

const pluralRules = new Intl.PluralRules("en-GB");
const listFormat = new Intl.ListFormat("en-GB", {
  style: "long",
  type: "conjunction",
});

const PLAYERS: CountedNoun = { one: "player", other: "players" };
const MINUTES: CountedNoun = { one: "min", other: "min" };
const RATINGS: CountedNoun = { one: "rating", other: "ratings" };

/** The facts row under a game's title, skipping whatever BGG does not know. */
export function gameFacts(game: GameView): GameFact[] {
  const facts: (GameFact | null)[] = [
    toFact({
      label: "Players",
      value: formatRange({ ...game.players, unit: PLAYERS }),
    }),
    toFact({ label: "Best player count", value: describeBestPlayers(game) }),
    toFact({
      label: "Playing time",
      value: formatRange({ ...game.playTime, unit: MINUTES }),
    }),
    toFact({
      label: "Weight",
      value: game.weight === null ? null : formatWeight(game.weight),
    }),
    toFact({ label: "BGG rating", value: describeRating(game) }),
    toFact({
      label: "BGG rank",
      value: game.rank === null ? null : `#${formatCount(game.rank)}`,
    }),
  ];

  return facts.filter((fact) => fact !== null);
}

function toFact({
  label,
  value,
}: {
  label: string;
  value: string | null;
}): GameFact | null {
  return value === null ? null : { label, value };
}

function describeRating({
  averageRating,
  ratingCount,
}: GameView): string | null {
  if (averageRating === null) {
    return null;
  }
  if (ratingCount === null) {
    return formatRating(averageRating);
  }

  return `${formatRating(averageRating)} from ${formatCounted({ count: ratingCount, noun: RATINGS })}`;
}

/**
 * BGG's own wording of the best player count when it gave one, else the counts where Best won
 * the vote, such as "Best with 3 and 4 players". Null when nobody voted or no count won.
 */
export function describeBestPlayers({
  bestPlayers,
}: Pick<GameView, "bestPlayers">): string | null {
  if (bestPlayers.summary !== null) {
    return bestPlayers.summary;
  }
  const counts = bestPlayers.counts;
  if (counts === null || counts.length === 0) {
    return null;
  }

  const [onlyCount] = counts;
  const unit =
    counts.length === 1 &&
    onlyCount !== undefined &&
    pluralRules.select(onlyCount) === "one"
      ? "player"
      : "players";

  return `Best with ${listFormat.format(counts.map(String))} ${unit}`;
}

/** How many names of each credit show before the rest collapse behind "and N more". */
const CREDIT_ROWS = [
  { key: "designers", one: "Designer", other: "Designers", visibleCount: 3 },
  { key: "artists", one: "Artist", other: "Artists", visibleCount: 3 },
  { key: "publishers", one: "Publisher", other: "Publishers", visibleCount: 1 },
] as const;

/** The game's designers, artists and publishers in BGG's order, skipping any BGG names none of. */
export function gameCredits(
  game: Pick<GameView, "designers" | "artists" | "publishers">
): CreditRow[] {
  return CREDIT_ROWS.flatMap(({ key, one, other, visibleCount }) => {
    const names = game[key].map((credit) => credit.name);
    if (names.length === 0) {
      return [];
    }

    return [
      {
        label: pluralRules.select(names.length) === "one" ? one : other,
        names,
        visibleCount,
      },
    ];
  });
}

/**
 * The game's tags by name: BGG's categories and mechanics as one list, a term BGG files under both
 * once. One among `filterIds`, those the collection the game is open in can be filtered by, carries
 * its id. The categories are also read by name, since a game not fetched for a while has no ids
 * for them yet.
 */
export function gameTags({
  game,
  filterIds,
}: {
  game: Pick<GameView, "categories" | "tags">;
  filterIds: readonly number[];
}): GameTag[] {
  // The stored tags win, since their spelling is the one the filter shows.
  const tags = new Map<string, GameTag>();
  for (const { id, name } of game.tags) {
    tags.set(name.toLowerCase(), {
      name,
      tagId: filterIds.includes(id) ? id : null,
    });
  }
  for (const name of game.categories) {
    if (!tags.has(name.toLowerCase())) {
      tags.set(name.toLowerCase(), { name, tagId: null });
    }
  }

  return [...tags.values()].toSorted((first, second) =>
    first.name.localeCompare(second.name, "en")
  );
}

/**
 * Where an "Expansion for" link opens a base game: its page within the collection when the page
 * was opened from one and the owner has that game, keeping the collection's state; otherwise undefined, for
 * the default of its own page or BGG.
 */
export function baseGameHref({
  game,
  collection,
}: {
  game: RelatedGame;
  collection: CollectionContext | null;
}): string | undefined {
  if (collection === null || !collection.baseGameIds.includes(game.bggId)) {
    return undefined;
  }

  return routes.collectionGame({
    username: collection.username,
    query: collection.query,
    bggId: game.bggId,
    name: game.name,
  });
}

/** The collection the page was opened from, or null on the game's own page. */
export function collectionContext(
  expansions: GameExpansions
): CollectionContext | null {
  if (expansions.source === "bgg") {
    return null;
  }

  return {
    username: expansions.username,
    query: expansions.query,
    baseGameIds: expansions.baseGameIds,
  };
}
