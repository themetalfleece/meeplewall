# packages/collection-sync

`@meeplewall/collection-sync`: keeps stored collections in step with BGG, in two halves. `requestCollectionSync` queues a sync and touches only the database, so apps/web calls it. `CollectionSyncService` runs the sync's jobs against BGG; only `apps/sync-worker` builds one. `src/sync/jobs.ts` defines the BGG jobs; `src/maintenance/maintenance.ts` retention, cleanup and the job prune.

## What a sync does

`requestCollectionSync` writes a sync and its `collection` job; `runCollectionJob` fetches the collection and queues `thing` batches of 20; `runThingJob` stores games and writes the items of every sync waiting on it, and the last batch finishes the sync. Each step is in the vendor-graphile-worker skill's "A collection sync, job by job".

The last attempt's failure fails the sync (`bgg_unavailable` for BGG and network errors, else `fetch_failed`), keeping what is stored. A blocked name is checked before each BGG call and write.

## Rules

- **Never read `process.env`.** Everything arrives as an argument.
- **A game BGG does not know is dropped**, not stored as a stub. A game whose data fails the schema is logged with a `malformed_bgg_game` warning: it keeps its stored row if it has one, and is dropped if not.
- **`thing`'s type decides what is an expansion**, not the collection request that listed it. An expansion is stored as a collection item only when one of its `expansion_for` links names a base game in the same collection, whatever that game's status; links to other expansions do not count.
- **Freshness lives in `src/requests/freshness.ts`, retention in `src/maintenance/maintenance.ts`.** Change windows there.
- **A game's shape comes from its "Containers:" families (`src/box-size/package-shape.ts`), its size from its editions or, when none has dimensions, the estimate table (`src/box-size/box-estimate.ts`).** `toGameInput` marks them `bgg`, `measured` or `estimated`; `upsertGame` keeps a value whose source is `manual` (`docs/ops/box-corrections.md`).
- **Any change to the estimate table raises `BOX_ESTIMATE_VERSION`.** The sync worker then queues `recompute-box-sizes` (`src/box-size/recompute-box-sizes.ts`) on start. It rewrites every estimated or unsourced size from stored data (once the version is recorded, only unsourced ones), marking each game whose page changed in `box_size_revalidations` in the same transaction, records the version in `box_estimate_runs`, then re-renders the marked games, clearing each. A failed re-render throws, so a retry (8 attempts) re-renders only those; the next start queues it while any stay marked. An attempt re-renders at most 200, for 5 s, or until the worker stops, then queues anew.
- **A revalidate timeout is read by its `reason`, `"timeout"`**, not by class, since this package does not depend on `@meeplewall/worker-runtime`.

## Tests

The suites run the real queue (`runJobsOnce`) on a throwaway compose database (`useTestDatabase`) with the fakes in `src/testing/`; they skip without Postgres, and fail under `CI`.
