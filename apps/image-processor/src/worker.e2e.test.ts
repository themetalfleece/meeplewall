import { type Change, listenForChanges } from "@meeplewall/db/changes";
import { getGame, upsertGame } from "@meeplewall/db/repositories/games";
import type { ImageKind } from "@meeplewall/db/schema/enums";
import { imageAssets } from "@meeplewall/db/schema/image-assets";
import {
  COVER_SWEEP_JOB,
  enqueueImageJob,
  IMAGE_JOB,
  imageJobKey,
  retryFailedImageJobs,
  runCoverSweep,
} from "@meeplewall/jobs/image-job";
import {
  enqueueJob,
  JOB_PRIORITY,
  listQueuedJobs,
} from "@meeplewall/jobs/queue";
import { runJobsOnce } from "@meeplewall/jobs/runner";
import { JsonLogger } from "@meeplewall/worker-runtime/logger";
import { createRevalidate } from "@meeplewall/worker-runtime/revalidate";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { runDailySweep } from "./cover-sweep.ts";
import { holdResponse, StubServer } from "./testing/stub-server.ts";
import { resolveTestServices, TestServices } from "./testing/test-services.ts";
import { ImageProcessor } from "./worker.ts";

// Runs the image task through the job queue against the compose Postgres and minio, with a local stub serving the source
// cover and standing in for apps/web's revalidate route.

const config = await resolveTestServices();

const BGG_GAME_ID = 362976;
const SOURCE_PATH = "/images/source-cover.jpg";
const REVALIDATE_PATH = "/api/internal/revalidate";
const SECRET = "test-secret-that-is-at-least-32-characters";

// Noise in a portrait taller than the largest size, encoded as BGG serves covers.
const sourceCover = await sharp({
  create: {
    width: 650,
    height: 1220,
    channels: 3,
    background: "#808080",
    noise: { type: "gaussian", mean: 128, sigma: 30 },
  },
})
  .jpeg({ progressive: true, chromaSubsampling: "4:2:0" })
  .toBuffer();

describe.skipIf(config === undefined)(
  "ImageProcessor against Postgres and minio",
  () => {
    let services: TestServices;
    let stub: StubServer;
    const logLines: string[] = [];
    const uploadedKeys: string[] = [];

    function createProcessor({
      revalidate = createRevalidate({
        webInternalUrl: stub.baseUrl,
        secret: SECRET,
      }),
    }: {
      revalidate?: ReturnType<typeof createRevalidate>;
    } = {}) {
      return new ImageProcessor({
        database: services.database,
        storage: services.storage,
        revalidate,
        logger: new JsonLogger({
          write: (line) => logLines.push(line),
          level: "info",
        }),
        sourceTimeoutMilliseconds: 5_000,
        maxSourceBytes: 32 * 1024 * 1024,
      });
    }

    /** Runs every due image job once, as the image processor would. */
    async function runQueue() {
      await runJobsOnce({
        pgPool: services.database.$client,
        tasks: [createProcessor().task()],
      });
    }

    async function addGame({ imageUrlRaw }: { imageUrlRaw: string | null }) {
      await upsertGame(services.database, {
        game: { id: BGG_GAME_ID, name: "Beacon Patrol", imageUrlRaw },
      });
    }

    async function enqueue() {
      await enqueueImageJob(services.database, { bggGameId: BGG_GAME_ID });
    }

    /** Drops the medium size, as if the cover was stored before that size was made. */
    async function dropMedium() {
      await services.database
        .delete(imageAssets)
        .where(eq(imageAssets.kind, "medium"));
    }

    /** The queued job's attempts and last error, or undefined once it completed. */
    async function readJob() {
      const result = await services.database.execute(sql`
        select attempts, max_attempts as "maxAttempts", last_error as "lastError"
        from graphile_worker.jobs
        where key = ${imageJobKey({ bggGameId: BGG_GAME_ID })}
      `);
      return result.rows[0];
    }

    async function readAsset(kind: ImageKind) {
      const assets = await services.database
        .select()
        .from(imageAssets)
        .where(eq(imageAssets.bggGameId, BGG_GAME_ID));
      const asset = assets.find((candidate) => candidate.kind === kind);
      if (asset !== undefined) {
        uploadedKeys.push(asset.storageKey);
      }
      return asset;
    }

    function serveSourceCover() {
      stub.route({
        path: SOURCE_PATH,
        response: {
          status: 200,
          body: sourceCover,
          contentType: "image/jpeg",
        },
      });
    }

    beforeAll(async () => {
      if (config === undefined) {
        throw new Error(
          "The suite ran without services; it should have been skipped"
        );
      }
      services = await TestServices.create(config);
      stub = await StubServer.start();
    });

    beforeEach(async () => {
      await services.reset();
      stub.reset();
      stub.route({ path: REVALIDATE_PATH, response: { status: 204 } });
      logLines.length = 0;
    });

    afterEach(async () => {
      await Promise.all(
        uploadedKeys.map((key) => services.storage.deleteObject({ key }))
      );
      uploadedKeys.length = 0;
    });

    afterAll(async () => {
      await stub.close();
      await services.destroy();
    });

    it("uploads every size from one download, completes the job and revalidates the game once", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      serveSourceCover();
      await enqueue();

      await runQueue();

      expect(await readJob()).toBeUndefined();
      expect(stub.requestsTo(SOURCE_PATH)).toHaveLength(1);
      for (const [kind, longSide] of [
        ["cover", 1024],
        ["thumb", 320],
        ["medium", 640],
      ] satisfies [ImageKind, number][]) {
        const asset = await readAsset(kind);
        expect(asset).toMatchObject({
          contentType: "image/webp",
          height: longSide,
        });
        expect(asset?.sideColor).toMatch(/^#[0-9a-f]{6}$/);
        expect(asset?.storageKey).toMatch(
          new RegExp(`^covers/${BGG_GAME_ID}\\.[0-9a-f]{16}`)
        );

        const response = await fetch(
          services.storage.getPublicUrl({ key: asset?.storageKey ?? "" })
        );
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("image/webp");
        expect(response.headers.get("cache-control")).toBe(
          "public, max-age=31536000, immutable"
        );
        const body = Buffer.from(await response.arrayBuffer());
        expect(body.byteLength).toBe(asset?.byteSize);
        expect(await sharp(body).metadata()).toMatchObject({
          format: "webp",
          width: asset?.width,
          height: longSide,
        });
      }

      const revalidations = stub.requestsTo(REVALIDATE_PATH);
      expect(revalidations).toHaveLength(1);
      for (const request of revalidations) {
        expect(request.method).toBe("POST");
        expect(request.headers.authorization).toBe(`Bearer ${SECRET}`);
        expect(JSON.parse(request.body)).toEqual({ bggGameId: BGG_GAME_ID });
      }
    });

    it("announces a cover stored or given up on, only after its pages re-rendered", async () => {
      const { connectionString } = services.database.$client.options;
      if (connectionString === undefined) {
        throw new Error("The test pool has no connection string");
      }
      const heard: Change[] = [];
      const listener = await listenForChanges({
        connectionString,
        connectMilliseconds: 5_000,
        onChange: (change) => heard.push(change),
        onLost: () => undefined,
      });
      const heardAtRender: number[] = [];
      const processor = createProcessor({
        revalidate: async () => {
          // Long enough for an announcement sent too early to arrive.
          await new Promise((resolve) => setTimeout(resolve, 200));
          heardAtRender.push(heard.length);
        },
      });
      const announced = { kind: "game", bggId: BGG_GAME_ID };

      await addGame({ imageUrlRaw: stub.url("/images/missing.jpg") });
      await expect(
        processor.process(
          { bggGameId: BGG_GAME_ID },
          { attempt: 4, maxAttempts: 4, isLastAttempt: true }
        )
      ).rejects.toThrow();
      expect(heardAtRender).toEqual([0]);
      await expect.poll(() => heard).toEqual([announced]);

      serveSourceCover();
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      await processor.process(
        { bggGameId: BGG_GAME_ID },
        { attempt: 1, maxAttempts: 4, isLastAttempt: false }
      );
      expect(heardAtRender).toEqual([0, 1]);
      await expect.poll(() => heard).toEqual([announced, announced]);
      await listener.close();
    });

    it("leaves a job whose source 404s to be retried, four attempts in all, with the status as its error", async () => {
      await addGame({ imageUrlRaw: stub.url("/images/missing.jpg") });
      await enqueue();

      await runQueue();

      expect(await readJob()).toEqual({
        attempts: 1,
        maxAttempts: 4,
        lastError: "Source fetch failed with 404",
      });
      expect(await readAsset("cover")).toBeUndefined();
      expect(stub.requestsTo(REVALIDATE_PATH)).toHaveLength(0);
    });

    it("gives a cover whose retries are spent one attempt more at the daily sweep, and stores it once the source answers", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      await enqueue();
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await runQueue();
        await services.database.execute(
          sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), run_at := now())`
        );
      }
      expect(await readJob()).toMatchObject({ attempts: 4 });

      expect(await retryFailedImageJobs(services.database)).toBe(1);
      await runQueue();
      expect(await readJob()).toMatchObject({
        attempts: 5,
        maxAttempts: 5,
        lastError: "Source fetch failed with 404",
      });

      serveSourceCover();
      expect(await retryFailedImageJobs(services.database)).toBe(1);
      await runQueue();

      expect(await readJob()).toBeUndefined();
      expect(await readAsset("cover")).toBeDefined();
    });

    /** Makes every job due now, a retry after a failure included. */
    async function makeDue() {
      await services.database.execute(
        sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), run_at := now())`
      );
    }

    /** Runs the queue until the job has used all four of its attempts. */
    async function spendAttempts() {
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await runQueue();
        await makeDue();
      }
      expect(await readJob()).toMatchObject({ attempts: 4 });
    }

    async function coverGaveUpAt() {
      return (await getGame(services.database, { bggId: BGG_GAME_ID }))
        ?.coverGaveUpAt;
    }

    it("records a cover given up on at its last attempt only, re-rendering the game once, and clears it when a sweep stores the cover", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      await enqueue();

      await runQueue();
      expect(await readJob()).toMatchObject({ attempts: 1 });
      expect(await coverGaveUpAt()).toBeNull();
      await makeDue();

      await spendAttempts();
      const first = await coverGaveUpAt();
      expect(first).toBeInstanceOf(Date);
      expect(stub.requestsTo(REVALIDATE_PATH)).toHaveLength(1);

      await runDailySweep(services.database);
      await runQueue();
      expect(await readJob()).toMatchObject({ attempts: 5 });
      expect(await coverGaveUpAt()).toEqual(first);
      expect(stub.requestsTo(REVALIDATE_PATH)).toHaveLength(1);

      serveSourceCover();
      await runDailySweep(services.database);
      await runQueue();
      expect(await readAsset("cover")).toBeDefined();
      expect(await coverGaveUpAt()).toBeNull();
    });

    it("fills in the medium cover of a game stored without one at the daily sweep, behind new covers, and queues none twice", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      serveSourceCover();
      await enqueue();
      await runQueue();
      await dropMedium();

      expect(await runDailySweep(services.database)).toMatchObject({
        queuedMedium: 1,
      });
      expect(await runDailySweep(services.database)).toMatchObject({
        queuedMedium: 0,
      });
      expect(
        await listQueuedJobs(services.database, { task: IMAGE_JOB.name })
      ).toEqual([
        {
          key: imageJobKey({ bggGameId: BGG_GAME_ID }),
          priority: JOB_PRIORITY.imageBackfill,
          running: false,
        },
      ]);

      await runQueue();
      expect(await readAsset("medium")).toMatchObject({ height: 640 });
      expect(await runDailySweep(services.database)).toMatchObject({
        queuedMedium: 0,
      });
    });

    it("gives a spent cover missing its medium size the sweep's one attempt, not a new job with four", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      serveSourceCover();
      await enqueue();
      await runQueue();
      await dropMedium();
      stub.route({ path: SOURCE_PATH, response: { status: 404 } });
      await enqueue();
      await spendAttempts();

      expect(await runDailySweep(services.database)).toMatchObject({
        retried: 1,
        queuedMedium: 0,
      });
      expect(await readJob()).toMatchObject({
        attempts: 4,
        maxAttempts: 5,
      });
    });

    it("prunes the sweep's own spent jobs after a week, and keeps a newer one and a spent cover", async () => {
      await addGame({ imageUrlRaw: stub.url("/images/missing.jpg") });
      await enqueue();
      for (const [key, days] of [
        ["sweep-old", 8],
        ["sweep-new", 6],
      ] as const) {
        await enqueueJob(services.database, {
          job: COVER_SWEEP_JOB,
          payload: {},
          jobKey: key,
          priority: 0,
          jobKeyMode: "replace",
        });
        await services.database.execute(sql`
          update graphile_worker._private_jobs
          set attempts = max_attempts, updated_at = now() - make_interval(days => ${days})
          where key = ${key}
        `);
      }
      await services.database.execute(sql`
        update graphile_worker._private_jobs
        set attempts = max_attempts, updated_at = now() - interval '30 days'
        where key = ${imageJobKey({ bggGameId: BGG_GAME_ID })}
      `);

      expect(await runCoverSweep(services.database)).toEqual({
        retried: 1,
        prunedSweeps: 1,
      });
      const keys = await services.database.execute(
        sql`select key from graphile_worker.jobs order by key`
      );
      expect(keys.rows).toEqual([
        { key: imageJobKey({ bggGameId: BGG_GAME_ID }) },
        { key: "sweep-new" },
      ]);
    });

    it("fails a job whose source is not an image", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      stub.route({
        path: SOURCE_PATH,
        response: {
          status: 200,
          body: "<html>Blocked</html>",
          contentType: "text/html",
        },
      });
      await enqueue();

      await runQueue();

      const failed = await readJob();
      expect(failed?.attempts).toBe(1);
      expect(String(failed?.lastError)).toMatch(/unsupported image format/i);
    });

    it("completes a job whose game has no source image, and logs it", async () => {
      await addGame({ imageUrlRaw: null });
      await enqueue();

      await runQueue();

      expect(await readJob()).toBeUndefined();
      expect(await readAsset("thumb")).toBeUndefined();
      expect(
        logLines.some((line) =>
          line.includes("Image job's game has no source image")
        )
      ).toBe(true);
    });

    it("stores nothing when the game's image changes while the job renders the old one", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      const source = holdResponse();
      stub.route({
        path: SOURCE_PATH,
        response: {
          status: 200,
          body: sourceCover,
          contentType: "image/jpeg",
          waitFor: source.waitFor,
        },
      });
      await enqueue();

      const running = runQueue();
      await expect.poll(() => stub.requestsTo(SOURCE_PATH).length).toBe(1);
      await addGame({ imageUrlRaw: stub.url("/images/newer.jpg") });
      source.release();
      await running;

      expect(await readJob()).toBeUndefined();
      expect(await readAsset("cover")).toBeUndefined();
      expect(stub.requestsTo(REVALIDATE_PATH)).toHaveLength(0);
    });

    it("completes the job when revalidating fails", async () => {
      await addGame({ imageUrlRaw: stub.url(SOURCE_PATH) });
      serveSourceCover();
      stub.route({ path: REVALIDATE_PATH, response: { status: 500 } });
      await enqueue();

      await runQueue();

      expect(await readJob()).toBeUndefined();
      expect(await readAsset("thumb")).toBeDefined();
      expect(
        logLines.some((line) => line.includes("Revalidate failed with 500"))
      ).toBe(true);
    });
  }
);
