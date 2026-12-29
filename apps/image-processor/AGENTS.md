# apps/image-processor

`@meeplewall/image-processor`: the worker that runs the `image` jobs (`IMAGE_JOB` from `@meeplewall/jobs/image-job`) the sync worker queues. It downloads a cover, renders it with `image-pipeline`, uploads it with `storage`, records the asset with `db`, then asks apps/web to re-render the game's pages.

## Running it locally

1. Start Postgres and minio (`.agents/skills/local-infra/`). Copy `apps/image-processor/.env.example` to `.env.local` beside it and set `INTERNAL_REVALIDATE_SECRET` to the value in `apps/web/.env.local`. A missing variable stops the worker.
2. `pnpm --filter @meeplewall/image-processor... build` once, so the workspace packages have a `dist/`.
3. `pnpm --filter @meeplewall/image-processor dev` runs `src/main.ts`, applying pending migrations first.
4. Queue work: set a game's `image_url_raw` to a BGG `original` image URL and call `enqueueImageJob`, or let a sync queue them. The `seed-covers` script draws the seed games' covers.

Container: `docker build -f apps/image-processor/Dockerfile .` from the root, then run it on `meeplewall-dev_default` with `postgres` and `minio` as hostnames.

## Job lifecycle

1. **Render.** The source is `bgg_games.image_url_raw`. A job is one cover: one download, rendered as `cover`, `medium` and `thumb`. A game gone or without a source is logged; the job completes.
2. **Upload.** Key `covers/<bggGameId>.<digest>.webp` (or `.medium.webp`, `.thumb.webp`), the digest hashing the bytes, because objects are cached `immutable` for a year. Read keys from `image_assets.storage_key`; never rebuild them.
3. **Record.** `saveImageAssets` stores every size in one transaction, replacing the earlier ones, only while the source is unchanged; else a newer job has it.
4. **Revalidate.** `createRevalidate` (`@meeplewall/worker-runtime/revalidate`) posts `{ "bggGameId": n }` to `{WEB_INTERNAL_URL}/api/internal/revalidate` with the bearer `INTERNAL_REVALIDATE_SECRET`. A failure is logged, not fatal. `notifyGameChanges` tells waiting pages.
5. **Failure.** An earlier error is thrown; the queue retries, 4 attempts in all, the last reported, and sets `cover_gave_up_at` on the game until a cover is stored or its image URL changes. A daily `runDailySweep` retries spent jobs once, prunes its own and queues a job for each cover without a `medium`.

SIGTERM or SIGINT stops the runner (`JobWorker`, one job at a time) after the job in hand, then closes the health server and pool (`runWorkerProcess`).

## Rules

- **`src/env.ts` is the only `process.env` reader.** No defaults.
- **A download is capped** at 30 seconds and 32 MB.
- **`/healthz` is 200 only while the runner runs and Postgres answers in 2 seconds.**

## Tests

`worker.e2e.test.ts` runs the image task through the queue (`runJobsOnce`) against the compose Postgres and minio in a throwaway database, with `src/testing/stub-server.ts` serving the cover and playing the revalidate route. Setup: the testing skill's "Shared test setup". What needs only HTTP, like `download-source.test.ts`, stays in a plain suite.
