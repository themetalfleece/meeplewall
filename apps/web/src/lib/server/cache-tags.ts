/** Tags every cached read of one game, so the revalidate route can expire them together. */
export function gameCacheTag(bggId: number): string {
  return `game:${bggId}`;
}

/** Tags every cached read of the sitemap, which the revalidate route expires whenever a game is stored. */
export const SITEMAP_CACHE_TAG = "sitemap";
