import type { Database } from "../database.ts";
import { upsertCollection } from "../repositories/collections.ts";
import { upsertGame } from "../repositories/games.ts";
import {
  SEED_COLLECTION,
  SEED_EXPANSION,
  SEED_EXPANSION_ITEM,
  SEED_GAMES,
  SEED_LINKS,
  SEED_MECHANICS,
  SEED_USERNAME,
  seedCategoryTags,
} from "./seed-data.ts";

/** What `seedDatabase` wrote. */
export interface SeedSummary {
  gameCount: number;
  expansionCount: number;
  username: string;
}

/**
 * Loads the development fixtures: four games, one expansion of the first with
 * the links between them, and the collection of `seed-user`. The seed games
 * have no image URL, so nothing is queued for the image processor. Idempotent: rerunning updates
 * the same rows instead of duplicating them. The tests' fixtures; `seedLibrary` stores a whole
 * collection around them for development.
 */
export async function seedDatabase(database: Database): Promise<SeedSummary> {
  for (const game of [...SEED_GAMES, SEED_EXPANSION]) {
    await upsertGame(database, {
      game,
      links: SEED_LINKS.get(game.id) ?? [],
      tags: [
        ...seedCategoryTags(game.categories ?? []),
        ...(SEED_MECHANICS.get(game.id) ?? []),
      ],
    });
  }
  await upsertCollection(database, {
    username: SEED_USERNAME,
    source: "xmlapi2",
    fetchedAt: new Date(),
    items: [...SEED_COLLECTION, SEED_EXPANSION_ITEM],
  });

  return {
    gameCount: SEED_GAMES.length,
    expansionCount: 1,
    username: SEED_USERNAME,
  };
}
