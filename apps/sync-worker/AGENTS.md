# apps/sync-worker

`@meeplewall/sync-worker`: the only process that calls BGG. It runs the `collection` and `thing` jobs apps/web queues through `requestCollectionSync`, with `CollectionSyncService` from `packages/collection-sync`, on the graphile-worker runner from `packages/jobs`. After each `thing` batch it has apps/web re-render those games' pages (`createRevalidate`).

## Running it locally

1. Start Postgres (`.agents/skills/local-infra/`). Copy `apps/sync-worker/.env.example` to `.env.local` beside it, set `BGG_API_TOKEN`, and set `INTERNAL_REVALIDATE_SECRET` to the value in `apps/web/.env.local`. A missing variable stops the worker at startup.
2. `pnpm --filter @meeplewall/sync-worker... build` once, so the workspace packages have a `dist/`.
3. `pnpm --filter @meeplewall/sync-worker dev` runs `src/main.ts`: it applies pending migrations (the job queue's included), waits for the sync worker lock, then takes jobs.
4. Visit `/u/<bgg username>` on apps/web, or `POST /api/refresh/<bgg username>`, to queue a sync.

Container: `docker build -f apps/sync-worker/Dockerfile .` from the root, run on `meeplewall-dev_default` with `postgres` as the host.

## Dev scripts

`migrate`, `seed` and `dev-fetch <bggId>`: the database skill's "packages/db".

## Sync lifecycle

1. **Lock.** It takes a session advisory lock (`acquireSessionLock`, key in `src/main.ts`), frees the BGG jobs a dead worker left locked (`gone-workers.ts`; the vendor-graphile-worker skill's "Failure"), and runs. A second one waits. Losing it stops the runner, waits up to 30 s for the job in hand, and exits 1 (`LockHoldingWorker`).
2. **Run.** One job at a time, by priority (the vendor-graphile-worker skill). Schedules, in `src/main.ts`: retention and prune daily, cleanup hourly. It also queues `recompute-box-sizes`, due a minute after the lock (same skill) and `refresh-outdated-games`, due daily too.
3. **Fail.** A `collection` or `thing` job gets 3 attempts; the last fails the sync. `recompute-box-sizes` gets 8 and fails no sync. Sentry gets the last.

SIGTERM or SIGINT stops the runner after the job in hand (re-renders and the recompute stop early on `stopping`), then the health server, the lock and the pool close (`runWorkerProcess`).

## Rules

- **One runs at a time, by the lock.** Its BGG throttle (the boardgamegeek skill's "Rate limit") lives in the process, so a second one running would double the load.
- **`src/env.ts` is the worker's only `process.env` reader.** No defaults. Scripts read through `scripts/read-variable.ts`.
- **`/healthz` is 200 only while the runner runs and Postgres answers in 2 seconds.** So is a worker waiting for the lock (`onStandby`), so a deploy may start the new one first.

## Tests

`bgg-collection.e2e.test.ts` and `bgg-thing.e2e.test.ts` call XMLAPI2 live and run only through `pnpm test:live`, never in `pnpm test` (the testing skill's "Live suites"). `handover.test.ts` has a second real worker take over from the first. The lock is tested in `packages/db`, the jobs in `packages/collection-sync`.
