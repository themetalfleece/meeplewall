import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  type SQL,
  sql,
} from "drizzle-orm";
import type { DatabaseExecutor } from "../database.ts";
import { bggGames } from "../schema/bgg-games.ts";
import type { ImageKind } from "../schema/enums.ts";
import { type ImageAsset, imageAssets } from "../schema/image-assets.ts";

/** Reads every processed image of the given games, in no particular order. */
export async function listImageAssets(
  database: DatabaseExecutor,
  { bggGameIds }: { bggGameIds: number[] }
): Promise<ImageAsset[]> {
  if (bggGameIds.length === 0) {
    return [];
  }

  return database
    .select()
    .from(imageAssets)
    .where(inArray(imageAssets.bggGameId, bggGameIds));
}

export type ImageAssetInput = Pick<
  ImageAsset,
  | "storageKey"
  | "contentType"
  | "width"
  | "height"
  | "byteSize"
  | "sideColor"
  | "edgeColor"
>;

/**
 * Stores a game's processed images in one transaction, replacing any earlier one of the same kind,
 * but only while the game's `image_url_raw` is still `sourceUrl`, the image they were rendered
 * from. Returns undefined, storing nothing, when the game is gone or its image changed meanwhile: a
 * newer job for the new image is already queued. The game row is locked until the write commits, so a sync
 * cannot change the URL in between. A stored cover clears the record that the image processor gave
 * up on it.
 */
export async function saveImageAssets(
  database: DatabaseExecutor,
  {
    bggGameId,
    sourceUrl,
    images,
  }: {
    bggGameId: number;
    sourceUrl: string;
    /** At least one, each kind once. */
    images: ({ kind: ImageKind } & ImageAssetInput)[];
  }
): Promise<ImageAsset[] | undefined> {
  return database.transaction(async (transaction) => {
    const [current] = await transaction
      .select({ id: bggGames.id })
      .from(bggGames)
      .where(
        and(eq(bggGames.id, bggGameId), eq(bggGames.imageUrlRaw, sourceUrl))
      )
      .for("no key update");
    if (current === undefined) {
      return undefined;
    }
    const saved = await transaction
      .insert(imageAssets)
      .values(images.map((image) => ({ ...image, bggGameId })))
      .onConflictDoUpdate({
        target: [imageAssets.bggGameId, imageAssets.kind],
        set: {
          storageKey: sql`excluded.storage_key`,
          contentType: sql`excluded.content_type`,
          width: sql`excluded.width`,
          height: sql`excluded.height`,
          byteSize: sql`excluded.byte_size`,
          sideColor: sql`excluded.side_color`,
          edgeColor: sql`excluded.edge_color`,
        },
      })
      .returning();

    if (images.some((image) => image.kind === "cover")) {
      await transaction
        .update(bggGames)
        .set({ coverGaveUpAt: null })
        .where(
          and(eq(bggGames.id, bggGameId), isNotNull(bggGames.coverGaveUpAt))
        );
    }

    return saved;
  });
}

/**
 * Records that the image processor spent its retries on the cover at `sourceUrl`, but only while
 * that is still the game's `image_url_raw`: a job for a newer image is already queued. The time of
 * the first give-up is kept.
 *
 * @returns Whether it was recorded now, so the caller re-renders the game's pages once.
 */
export async function recordCoverGiveUp(
  database: DatabaseExecutor,
  { bggGameId, sourceUrl }: { bggGameId: number; sourceUrl: string }
): Promise<boolean> {
  const recorded = await database
    .update(bggGames)
    .set({ coverGaveUpAt: sql`now()` })
    .where(
      and(
        eq(bggGames.id, bggGameId),
        eq(bggGames.imageUrlRaw, sourceUrl),
        isNull(bggGames.coverGaveUpAt)
      )
    )
    .returning({ id: bggGames.id });

  return recorded.length > 0;
}

/**
 * The games with a stored cover and a source image but no stored image of `kind`, in id order: the
 * covers processed before that size was made.
 */
export async function listCoveredGamesWithout(
  database: DatabaseExecutor,
  { kind }: { kind: Exclude<ImageKind, "cover"> }
): Promise<number[]> {
  const imageOfKind = (wanted: ImageKind) =>
    database
      .select({ one: sql`1` })
      .from(imageAssets)
      .where(
        and(
          eq(imageAssets.bggGameId, bggGames.id),
          eq(imageAssets.kind, wanted)
        )
      );
  const rows = await database
    .select({ id: bggGames.id })
    .from(bggGames)
    .where(
      and(
        isNotNull(bggGames.imageUrlRaw),
        ne(bggGames.imageUrlRaw, ""),
        exists(imageOfKind("cover")),
        notExists(imageOfKind(kind))
      )
    )
    .orderBy(asc(bggGames.id));

  return rows.map((row) => row.id);
}

/**
 * Whether a `bgg_games` row still waits for its cover: BGG has an image, no cover is stored and none
 * was given up on. A pouch never waits, since it shows its cutout.
 */
export function coverIsPending(database: DatabaseExecutor): SQL | undefined {
  return and(
    isNotNull(bggGames.imageUrlRaw),
    isNull(bggGames.coverGaveUpAt),
    sql`(${bggGames.packageShape} is distinct from 'pouch' or ${bggGames.packageShapeParams} -> 'cutout' is null or ${bggGames.packageShapeParams} -> 'outline' is null)`,
    notExists(
      database
        .select({ one: sql`1` })
        .from(imageAssets)
        .where(
          and(
            eq(imageAssets.bggGameId, bggGames.id),
            eq(imageAssets.kind, "cover")
          )
        )
    )
  );
}

/** Whether a stored game still waits for its cover (`coverIsPending`). False for a game not stored. */
export async function isCoverPending(
  database: DatabaseExecutor,
  { bggGameId }: { bggGameId: number }
): Promise<boolean> {
  const rows = await database
    .select({ id: bggGames.id })
    .from(bggGames)
    .where(and(eq(bggGames.id, bggGameId), coverIsPending(database)));

  return rows.length > 0;
}
