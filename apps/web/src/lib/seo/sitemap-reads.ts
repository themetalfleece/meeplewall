import { cacheLife, cacheTag, io } from "next/cache";
import { getCollectionList } from "@meeplewall/db/repositories/collections";
import {
  countGames,
  type GameAddress,
  listGameAddressPage,
} from "@meeplewall/db/repositories/games";
import { hasShelvedBaseGame } from "@/lib/collection/collection-state";
import { CURATED_COLLECTIONS } from "@/lib/collection/curated-collections";
import { logError } from "@/lib/errors/logger";
import { SITEMAP_CACHE_TAG } from "@/lib/server/cache-tags";
import { getDatabase } from "@/lib/server/services";
import { GAMES_PER_SITEMAP } from "./sitemap";

/**
 * A sitemap read's outcome. A failure crosses the cache boundary as this value, never as a throw,
 * which Next would redact and log a second time.
 */
export type SitemapRead<Value> = { ok: true; value: Value } | { ok: false };

/** A failed read is not stored, so the next request reads the database again. */
const NOT_CACHED = { stale: 0, revalidate: 0, expire: 0 };

/**
 * Runs `read` inside the calling cached function: its value, or a logged failure that is never
 * stored, so the next request reads the database again. Within the hour after a good read,
 * including after a stored game marks it stale, that copy keeps serving while it refreshes; past
 * the hour there is no copy, and an outage answers 503 with `Retry-After`.
 */
async function readForSitemap<Value>({
  message,
  read,
}: {
  message: string;
  read: () => Promise<Value>;
}): Promise<SitemapRead<Value>> {
  try {
    return { ok: true, value: await read() };
  } catch (error) {
    cacheLife(NOT_CACHED);
    await io();
    logError({ message, error });
    return { ok: false };
  }
}

/** How many games are stored, cached for an hour and expired early whenever a game is stored. */
export async function loadSitemapGameCount(): Promise<SitemapRead<number>> {
  "use cache";
  cacheLife("hours");
  cacheTag(SITEMAP_CACHE_TAG);

  return readForSitemap({
    message: "Counting the games for the sitemap failed",
    read: () => countGames(getDatabase()),
  });
}

/**
 * The stored games of one game sitemap file, `page` counted from 1, in id order; empty past the
 * last. Cached like the count.
 */
export async function loadSitemapGames(
  page: number
): Promise<SitemapRead<GameAddress[]>> {
  "use cache";
  cacheLife("hours");
  cacheTag(SITEMAP_CACHE_TAG);

  return readForSitemap({
    message: "Reading the games for the sitemap failed",
    read: () =>
      listGameAddressPage(getDatabase(), {
        pageIndex: page - 1,
        pageSize: GAMES_PER_SITEMAP,
      }),
  });
}

/**
 * The stored spelling of `username`, the one its canonical address uses, when its collection has
 * a base game on a shelf; null when it does not or is not stored.
 */
async function listedUsername(username: string): Promise<string | null> {
  const list = await getCollectionList(getDatabase(), { username });
  if (list === undefined) {
    return null;
  }
  const listable = hasShelvedBaseGame(
    list.items.map(({ item, game }) => ({
      isExpansion: game.type === "expansion",
      flags: item,
    }))
  );

  return listable ? list.user.bggUsername : null;
}

/**
 * The stored usernames of the curated collections with a base game on a shelf, in the order the
 * home page lists them, so the sitemap names no collection that is `noindex` or not stored, and
 * each under the spelling its collection page does not redirect. Cached like the count.
 */
export async function loadSitemapCollections(): Promise<SitemapRead<string[]>> {
  "use cache";
  cacheLife("hours");
  cacheTag(SITEMAP_CACHE_TAG);

  return readForSitemap({
    message: "Reading the curated collections for the sitemap failed",
    read: async () => {
      const listed = await Promise.all(
        CURATED_COLLECTIONS.map(({ username }) => listedUsername(username))
      );

      return listed.filter((username) => username !== null);
    },
  });
}
