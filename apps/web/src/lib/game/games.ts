import { cacheLife, cacheTag } from "next/cache";
import { getGame, listGameRelations } from "@meeplewall/db/repositories/games";
import { listImageAssets } from "@meeplewall/db/repositories/image-assets";
import { listGameTags } from "@meeplewall/db/repositories/tags";
import type { GameCredit } from "@meeplewall/db/schema/bgg-games";
import type { CollectionTag } from "@/lib/collection/collection-search";
import { storagePublicBaseUrl } from "@/lib/config/env";
import { gameCacheTag } from "@/lib/server/cache-tags";
import { getDatabase } from "@/lib/server/services";
import { type GameRelations, groupRelations } from "./game-relations";
import {
  type GameBoxView,
  type GameImages,
  resolveGameImages,
  toGameBoxView,
} from "./game-view";

/** A stored game with its images, as the game pages render it. */
export interface GameView {
  bggId: number;
  name: string;
  year: number | null;
  description: string | null;
  players: { min: number | null; max: number | null };
  playTime: { min: number | null; max: number | null };
  weight: number | null;
  averageRating: number | null;
  ratingCount: number | null;
  /** The overall BGG rank, or null when BGG ranks it nowhere. */
  rank: number | null;
  bestPlayers: {
    /** BGG's own wording, such as "Best with 3–4 players". */
    summary: string | null;
    /** The counts where Best won its vote, or null when nobody voted. */
    counts: number[] | null;
  };
  categories: string[];
  tags: CollectionTag[];
  /** In BGG's order, as are the artists and publishers; empty when BGG names none. */
  designers: GameCredit[];
  artists: GameCredit[];
  publishers: GameCredit[];
  images: GameImages;
  box: GameBoxView;
}

/**
 * Reads a stored game, cached for a day and expired early by the revalidate route once a sync
 * stores the game, once the size recompute changes it, and once its images are processed. A miss
 * is cached for seconds only, so a game fetched later appears at once. The game page reads it only
 * when the proxy found the game stored or could not tell; the social image reads it for any id.
 */
export async function loadGame({
  bggId,
}: {
  bggId: number;
}): Promise<GameView | null> {
  "use cache";
  cacheTag(gameCacheTag(bggId));

  const database = getDatabase();
  const game = await getGame(database, { bggId });
  if (game === undefined) {
    cacheLife("seconds");
    return null;
  }
  cacheLife("days");

  const [assets, tags] = await Promise.all([
    listImageAssets(database, { bggGameIds: [bggId] }),
    listGameTags(database, { gameId: bggId }),
  ]);
  const publicBaseUrl = storagePublicBaseUrl();
  const images = resolveGameImages({ game, assets, publicBaseUrl });

  return {
    bggId: game.id,
    name: game.name,
    year: game.year,
    description: game.description,
    players: { min: game.minPlayers, max: game.maxPlayers },
    playTime: { min: game.minPlayTime, max: game.maxPlayTime },
    weight: game.weight,
    averageRating: game.averageRating,
    ratingCount: game.ratingCount,
    rank: game.rank,
    bestPlayers: {
      summary: game.bestPlayersSummary,
      counts: game.bestPlayerCounts,
    },
    categories: game.categories,
    tags: tags.map(({ id, name }) => ({ id, name })),
    designers: game.designers,
    artists: game.artists,
    publishers: game.publishers,
    images,
    box: toGameBoxView({ game, assets, images, publicBaseUrl }),
  };
}

/** How many tags one `cacheTag` call keeps; Next drops the rest of that call. */
const CACHE_TAGS_PER_CALL = 128;

/** Tags the current cached read with every game in `bggIds`, in calls Next accepts whole. */
function tagGames(bggIds: number[]): void {
  const tags = [...new Set(bggIds)].map(gameCacheTag);
  for (let start = 0; start < tags.length; start += CACHE_TAGS_PER_CALL) {
    cacheTag(...tags.slice(start, start + CACHE_TAGS_PER_CALL));
  }
}

/**
 * Reads a stored game's links to other games, grouped for its page, cached for a day. Tagged
 * with the game and with every linked game, so a linked game the image processor has just
 * stored expires this read too and its link moves from BGG to its page here.
 */
export async function loadGameRelations({
  bggId,
}: {
  bggId: number;
}): Promise<GameRelations> {
  "use cache";
  cacheLife("days");

  const relations = await listGameRelations(getDatabase(), { gameId: bggId });
  tagGames([bggId, ...relations.map(({ link }) => link.linkedId)]);

  return groupRelations(relations);
}
