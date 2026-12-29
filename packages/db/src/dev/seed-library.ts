import type { Database } from "../database.ts";
import {
  type CollectionItemInput,
  upsertCollection,
} from "../repositories/collections.ts";
import {
  type GameInput,
  type GameLinkInput,
  listGames,
  upsertGame,
} from "../repositories/games.ts";
import type { BggGame } from "../schema/bgg-games.ts";
import type { BggTag } from "../schema/bgg-tags.ts";
import { type SeedSummary, seedDatabase } from "./seed.ts";
import {
  SEED_COLLECTION,
  SEED_EXPANSION,
  SEED_EXPANSION_ITEM,
  SEED_GAMES,
  SEED_USERNAME,
  seedCategoryTags,
} from "./seed-data.ts";
import type { LibraryGame } from "./seed-library.types.ts";
import { LIBRARY_GAMES, LIBRARY_MECHANICS } from "./seed-library-data.ts";
import { seedPoll } from "./seed-poll.ts";

/** What the drawn cover of a seeded game needs of it. */
export interface SeedCover {
  id: number;
  name: string;
  designer: string | null;
  widthMm: number;
  heightMm: number;
}

/** The most player counts a seeded poll lists, for a game that takes any number. */
const POLL_MAX_PLAYERS = 10;

/** Marks a stored image URL as a drawn cover's, so a real one from BGG is told apart from it. */
const SEED_COVER_FOLDER = "seed-covers";

/** The storage key a drawn cover's original is kept under. */
export function seedCoverKey({ id }: { id: number }): string {
  return `${SEED_COVER_FOLDER}/${id}.svg`;
}

/** Whether a sync has stored this game with BGG's own image, so the seed must leave it alone. */
export function isSyncedGame(game: Pick<BggGame, "imageUrlRaw">): boolean {
  return (
    game.imageUrlRaw !== null &&
    !game.imageUrlRaw.includes(`/${SEED_COVER_FOLDER}/`)
  );
}

function bestPlayersSummaryOf(counts: readonly number[]): string | null {
  if (counts.length === 0) {
    return null;
  }

  return `Best with ${counts.join(", ")} players`;
}

function toGameInput(game: LibraryGame): GameInput {
  const [minPlayers, maxPlayers] = game.players;
  const [minPlayTime, maxPlayTime] = game.minutes;
  const [boxWidthMm, boxHeightMm, boxDepthMm] = game.boxMm;

  return {
    id: game.id,
    type: game.expands === undefined ? "base_game" : "expansion",
    name: game.name,
    year: game.year,
    minPlayers,
    maxPlayers,
    minPlayTime,
    maxPlayTime,
    weight: game.weight,
    averageRating: game.rating,
    ratingCount: 10_000,
    rank: game.rank,
    categories: [...game.categories],
    designers: [...game.designers],
    artists: [],
    publishers: [game.publisher],
    families: [],
    bestPlayerCounts: [...game.bestAt],
    bestPlayersSummary: bestPlayersSummaryOf(game.bestAt),
    playerCountPoll: seedPoll({
      maxPlayers: Math.min(maxPlayers, POLL_MAX_PLAYERS),
      bestAt: game.bestAt,
    }),
    boxWidthMm,
    boxHeightMm,
    boxDepthMm,
    boxSizeSource: "measured",
    packageShape: game.shape ?? "box",
    packageShapeSource: "bgg",
  };
}

/** The game's mechanics with their names. Throws for an id `LIBRARY_MECHANICS` does not name. */
function mechanicsOf(game: LibraryGame): BggTag[] {
  return game.mechanics.map((id) => {
    const name = LIBRARY_MECHANICS.get(id);
    if (name === undefined) {
      throw new Error(`Seed game ${game.id} has the unnamed mechanic ${id}`);
    }

    return { id, name };
  });
}

/** Names by id of every game the seed stores, for the links between them. */
const SEEDED_NAMES: ReadonlyMap<number, string> = new Map(
  [...SEED_GAMES, SEED_EXPANSION, ...LIBRARY_GAMES].map(({ id, name }) => [
    id,
    name,
  ])
);

/** An expansion's link to its base game. */
function linksOf(game: LibraryGame): GameLinkInput[] {
  if (game.expands === undefined) {
    return [];
  }
  const linkedName = SEEDED_NAMES.get(game.expands);
  if (linkedName === undefined) {
    throw new Error(`Seed game ${game.id} expands a game the seed leaves out`);
  }

  return [{ linkedId: game.expands, linkedName, kind: "expansion_for" }];
}

function toItem(game: LibraryGame): Omit<CollectionItemInput, "sortIndex"> {
  return {
    bggGameId: game.id,
    owned: game.shelves.includes("owned"),
    previouslyOwned: game.shelves.includes("previouslyOwned"),
    forTrade: game.shelves.includes("forTrade"),
    wantInTrade: game.shelves.includes("wantInTrade"),
    wantToPlay: game.shelves.includes("wantToPlay"),
    wantToBuy: game.shelves.includes("wantToBuy"),
    preordered: game.shelves.includes("preordered"),
    wishlist: game.wishlistPriority !== undefined,
    wishlistPriority: game.wishlistPriority ?? null,
    userRating: game.vote ?? null,
  };
}

const EXPANSION_IDS: ReadonlySet<number> = new Set([
  SEED_EXPANSION.id,
  ...LIBRARY_GAMES.filter(({ expands }) => expands !== undefined).map(
    ({ id }) => id
  ),
]);

/** Every item of the library, base games then expansions, each by name, as a sync orders them. */
function libraryItems(): CollectionItemInput[] {
  const nameOf = (id: number) => SEEDED_NAMES.get(id) ?? "";

  return [
    ...SEED_COLLECTION,
    SEED_EXPANSION_ITEM,
    ...LIBRARY_GAMES.map((game) => toItem(game)),
  ]
    .sort(
      (first, second) =>
        Number(EXPANSION_IDS.has(first.bggGameId)) -
          Number(EXPANSION_IDS.has(second.bggGameId)) ||
        nameOf(first.bggGameId).localeCompare(nameOf(second.bggGameId), "en")
    )
    .map((item, sortIndex) => ({ ...item, sortIndex }));
}

/**
 * Loads the development fixtures with a whole library around them: over a hundred games and
 * expansions in the collection of `seed-user`, on every shelf and across every filter, sort and
 * package shape. Idempotent. A library game a sync has stored since keeps BGG's own data.
 * For local development only; the tests load `seedDatabase`'s few games.
 */
export async function seedLibrary(database: Database): Promise<SeedSummary> {
  await seedDatabase(database);
  const stored = await listGames(database, {
    bggIds: LIBRARY_GAMES.map(({ id }) => id),
  });
  const syncedIds = new Set(
    stored.filter((game) => isSyncedGame(game)).map(({ id }) => id)
  );
  for (const game of LIBRARY_GAMES) {
    if (!syncedIds.has(game.id)) {
      await upsertGame(database, {
        game: toGameInput(game),
        links: linksOf(game),
        tags: [...seedCategoryTags(game.categories), ...mechanicsOf(game)],
      });
    }
  }
  const items = libraryItems();
  await upsertCollection(database, {
    username: SEED_USERNAME,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items,
  });

  return {
    gameCount: items.length - EXPANSION_IDS.size,
    expansionCount: EXPANSION_IDS.size,
    username: SEED_USERNAME,
  };
}

/** The covers to draw for the seeded games, without the few left on their title cards. */
export function listSeedCovers(): SeedCover[] {
  const fixtures = [...SEED_GAMES, SEED_EXPANSION].map((game) => ({
    id: game.id,
    name: game.name,
    designer: game.designers?.[0]?.name ?? null,
    widthMm: game.boxWidthMm ?? 1,
    heightMm: game.boxHeightMm ?? 1,
  }));
  const library = LIBRARY_GAMES.filter(({ cover }) => cover !== "none").map(
    ({ id, name, designers, boxMm: [shorter, longer], cover }) => ({
      id,
      name,
      designer: designers[0]?.name ?? null,
      widthMm: cover === "landscape" ? longer : shorter,
      heightMm: cover === "landscape" ? shorter : longer,
    })
  );

  return [...fixtures, ...library];
}
