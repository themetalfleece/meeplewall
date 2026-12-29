import { createHash } from "node:crypto";
import { notifyGameChanges } from "@meeplewall/db/changes";
import type { DatabaseExecutor } from "@meeplewall/db/database";
import { getGame } from "@meeplewall/db/repositories/games";
import {
  type ImageAssetInput,
  recordCoverGiveUp,
  saveImageAssets,
} from "@meeplewall/db/repositories/image-assets";
import { type ImageKind, imageKind } from "@meeplewall/db/schema/enums";
import { processCover } from "@meeplewall/image-pipeline/process-cover";
import { IMAGE_JOB } from "@meeplewall/jobs/image-job";
import {
  defineTask,
  type JobContext,
  type TaskHandler,
} from "@meeplewall/jobs/runner";
import type { Storage } from "@meeplewall/storage/storage";
import {
  describeError,
  type JsonLogger,
} from "@meeplewall/worker-runtime/logger";
import type { Revalidate } from "@meeplewall/worker-runtime/revalidate";
import type { z } from "zod";
import { downloadSource } from "./download-source.ts";

type ImageJobPayload = z.output<typeof IMAGE_JOB.payload>;

export interface ImageProcessorOptions {
  database: DatabaseExecutor;
  storage: Storage;
  revalidate: Revalidate;
  logger: JsonLogger;
  /** How long downloading a source image may take. */
  sourceTimeoutMilliseconds: number;
  /** The largest source image it will download. */
  maxSourceBytes: number;
}

// Keys are content-addressed, so a year-long immutable cache can never serve an outdated image.
const CACHE_CONTROL = "public, max-age=31536000, immutable";
const KEY_SUFFIX: Record<ImageKind, string> = {
  cover: "",
  thumb: ".thumb",
  medium: ".medium",
};

/** The storage key for one processed image, with a digest of its bytes. */
export function imageStorageKey({
  bggGameId,
  kind,
  data,
}: {
  bggGameId: number;
  kind: ImageKind;
  data: Uint8Array;
}): string {
  const digest = createHash("sha256").update(data).digest("hex").slice(0, 16);

  return `covers/${bggGameId}.${digest}${KEY_SUFFIX[kind]}.webp`;
}

/**
 * Processes one image job: downloads the game's cover once, renders every size, uploads them and
 * records them together, then asks apps/web to re-render the game's pages and tells the pages
 * waiting for the cover. A failure throws, so the queue retries it with growing waits, four attempts
 * in all. The last failure is recorded on the game, so its pages stop waiting. A game that is gone or has no source
 * image is logged and the job finished, since no retry would change it, and so is an image whose
 * source URL changed while it rendered: the sync queued a job for the new one.
 */
export class ImageProcessor {
  readonly #options: ImageProcessorOptions;

  constructor(options: ImageProcessorOptions) {
    this.#options = options;
  }

  /** The image task, as the job runner takes it. */
  task(): TaskHandler {
    return defineTask(IMAGE_JOB, (payload, context) =>
      this.process(payload, context)
    );
  }

  async process(payload: ImageJobPayload, context: JobContext): Promise<void> {
    const { database, logger } = this.#options;
    const fields = jobFields({ payload, context });
    const game = await getGame(database, { bggId: payload.bggGameId });
    const sourceUrl = game?.imageUrlRaw;
    if (sourceUrl === undefined || sourceUrl === null || sourceUrl === "") {
      logger.warn("Image job's game has no source image", fields);
      return;
    }

    try {
      const images = await this.#storeSizes({
        bggGameId: payload.bggGameId,
        sourceUrl,
      });
      const storageKeys = images.map((image) => image.storageKey).join(",");
      const saved = await saveImageAssets(database, {
        bggGameId: payload.bggGameId,
        sourceUrl,
        images,
      });
      if (saved === undefined) {
        // The uploaded objects are left unreferenced; keys are content-addressed, so none is served.
        logger.info(
          "Image job's source changed while it ran; a newer job stores it",
          {
            ...fields,
            storageKeys,
          }
        );
        return;
      }
      logger.info("Image job ready", { ...fields, storageKeys });
    } catch (error) {
      const level = context.isLastAttempt ? "error" : "warn";
      logger[level]("Image job failed", {
        ...fields,
        error: describeError(error),
      });
      if (context.isLastAttempt) {
        await this.#giveUpOnCover({ payload, sourceUrl });
      }
      throw error;
    }

    await this.#announce(payload);
  }

  /**
   * Records that the cover's retries are spent and has its pages re-rendered the first time; the
   * daily sweep's later failures change nothing. A failure to record is logged, not thrown, so the
   * job's own error is the one the queue keeps; the next sweep's attempt records it.
   */
  async #giveUpOnCover({
    payload,
    sourceUrl,
  }: {
    payload: ImageJobPayload;
    sourceUrl: string;
  }): Promise<void> {
    const { database, logger } = this.#options;
    try {
      const recorded = await recordCoverGiveUp(database, {
        bggGameId: payload.bggGameId,
        sourceUrl,
      });
      if (!recorded) {
        return;
      }
    } catch (error) {
      logger.warn("Recording a cover given up on failed", {
        bggGameId: payload.bggGameId,
        error: describeError(error),
      });
      return;
    }

    await this.#announce(payload);
  }

  /** Downloads the cover once, uploads every size of it and returns their rows, not yet stored. */
  async #storeSizes({
    bggGameId,
    sourceUrl,
  }: {
    bggGameId: number;
    sourceUrl: string;
  }): Promise<({ kind: ImageKind } & ImageAssetInput)[]> {
    const input = await downloadSource({
      sourceUrl,
      timeoutMilliseconds: this.#options.sourceTimeoutMilliseconds,
      maxBytes: this.#options.maxSourceBytes,
    });
    const processed = await processCover({ input });

    return Promise.all(
      imageKind.enumValues.map(async (kind) => {
        const { data, contentType, width, height } = processed[kind];
        const storageKey = imageStorageKey({ bggGameId, kind, data });
        await this.#options.storage.putObject({
          key: storageKey,
          body: data,
          contentType,
          cacheControl: CACHE_CONTROL,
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
  }

  /**
   * Has the game's pages re-rendered, then tells the pages waiting for the cover, in that order so
   * none reads the copy from before. The images are already stored, so a failure of either only
   * delays what a page shows, and is logged.
   */
  async #announce(payload: ImageJobPayload): Promise<void> {
    try {
      await this.#options.revalidate({ bggGameId: payload.bggGameId });
    } catch (error) {
      this.#options.logger.warn("Revalidating the game pages failed", {
        bggGameId: payload.bggGameId,
        error: describeError(error),
      });
    }
    try {
      await notifyGameChanges(this.#options.database, {
        bggIds: [payload.bggGameId],
      });
    } catch (error) {
      this.#options.logger.warn("Announcing a game's cover failed", {
        bggGameId: payload.bggGameId,
        error: describeError(error),
      });
    }
  }
}

function jobFields({
  payload,
  context,
}: {
  payload: ImageJobPayload;
  context: JobContext;
}) {
  return {
    bggGameId: payload.bggGameId,
    attempt: context.attempt,
  };
}
