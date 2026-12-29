import type { Database } from "@meeplewall/db/database";
import {
  isSyncedGame,
  type SeedCover,
  seedCoverKey,
} from "@meeplewall/db/dev/seed-library";
import { listGames } from "@meeplewall/db/repositories/games";
import { saveImageAssets } from "@meeplewall/db/repositories/image-assets";
import { bggGames } from "@meeplewall/db/schema/bgg-games";
import { imageKind } from "@meeplewall/db/schema/enums";
import { processCover } from "@meeplewall/image-pipeline/process-cover";
import type { Storage } from "@meeplewall/storage/storage";
import { eq } from "drizzle-orm";
import { imageStorageKey } from "../src/worker.ts";
import { drawCover } from "./cover-art.ts";

// Encoding is the slow part and already runs on several threads per cover.
const COVERS_AT_ONCE = 4;
const SIZE_CACHE_CONTROL = "public, max-age=31536000, immutable";
// The original's key stays the same when its drawing changes, so it is not kept.
const ORIGINAL_CACHE_CONTROL = "no-cache";

/** Draws one game's cover and stores it as the image job would: original, sizes and rows. */
async function storeCover({
  database,
  storage,
  cover,
}: {
  database: Database;
  storage: Storage;
  cover: SeedCover;
}): Promise<void> {
  const original = Buffer.from(drawCover(cover));
  const originalKey = seedCoverKey({ id: cover.id });
  await storage.putObject({
    key: originalKey,
    body: original,
    contentType: "image/svg+xml",
    cacheControl: ORIGINAL_CACHE_CONTROL,
  });
  // The original is served, so the image processor can render the cover again from it.
  const sourceUrl = storage.getPublicUrl({ key: originalKey });
  await database
    .update(bggGames)
    .set({ imageUrlRaw: sourceUrl, thumbUrlRaw: sourceUrl })
    .where(eq(bggGames.id, cover.id));

  const processed = await processCover({ input: original });
  const images = await Promise.all(
    imageKind.enumValues.map(async (kind) => {
      const { data, contentType, width, height } = processed[kind];
      const storageKey = imageStorageKey({ bggGameId: cover.id, kind, data });
      await storage.putObject({
        key: storageKey,
        body: data,
        contentType,
        cacheControl: SIZE_CACHE_CONTROL,
      });

      return {
        kind,
        storageKey,
        contentType,
        width,
        height,
        byteSize: data.byteLength,
        sideColor: processed.sideColor,
        edgeColor: processed.edgeColor,
      };
    })
  );
  await saveImageAssets(database, { bggGameId: cover.id, sourceUrl, images });
}

/**
 * Draws and stores a cover for every one of `covers` whose game is stored, leaving a game a sync
 * has stored with BGG's own image as it is.
 *
 * @returns The ids of the games given a cover.
 */
export async function storeSeedCovers({
  database,
  storage,
  covers,
}: {
  database: Database;
  storage: Storage;
  covers: readonly SeedCover[];
}): Promise<number[]> {
  const games = await listGames(database, {
    bggIds: covers.map(({ id }) => id),
  });
  const wantedIds = new Set(
    games.filter((game) => !isSyncedGame(game)).map(({ id }) => id)
  );
  const wanted = covers.filter(({ id }) => wantedIds.has(id));
  for (let index = 0; index < wanted.length; index += COVERS_AT_ONCE) {
    await Promise.all(
      wanted
        .slice(index, index + COVERS_AT_ONCE)
        .map((cover) => storeCover({ database, storage, cover }))
    );
  }

  return wanted.map(({ id }) => id);
}
