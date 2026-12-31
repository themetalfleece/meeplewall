---
name: shared-libraries
description: >-
  The catalogue of shared workspace packages and their subpath exports, and the
  rules for adding to them. Read before writing a utility, a hook or a Next.js
  helper, to check whether it already exists, before importing from the core or
  React packages, and before writing or changing an HTTP API client. Explains
  which package owns what, the catalogue format the validator checks, why every
  request is cancellable and bounded, and how boundary data is validated.
---

# Shared libraries

## Check the catalogue before writing a helper

A catalogue is the list of what a shared package exports, one entry per subpath, kept in this skill. It exists because a helper nobody can find gets written a second time: a private mounted flag, a ticking timer, a `try` around `localStorage`, a route-handler JSON response.

- **If an entry already does the job, use it.**
- **Then search the code, not only the catalogue.** Before writing a helper, a constant list, a URL builder, a type name, a version pin or a test utility, grep for one that exists in a sibling file. Export the original and import it. When a value must exist twice, for example a list in a SQL `CHECK` and in the client, each copy names the other in a comment and a test compares them. Copies from a sibling file were the most common duplication found in review.
- **Adding, renaming or removing a subpath, or changing what one does, updates its entry in the same change.**
- **An entry says what the export is for and when to use it**, in a sentence or two. The TSDoc is the full contract; do not copy it here.

## Catalogue format

The docs validator (the project's `validate` command, named in the root `AGENTS.md`) checks each catalogue against its package's `exports` map in both directions: a subpath with no entry fails, and an entry naming a subpath that is gone fails. The first catches an addition or the new name of a rename. The second catches a removal, which would otherwise send the next agent looking for something that does not exist.

With `catalogueRoots` set in `agents.config.json` (off by default; usually `["packages"]`), it also fails on a package under those roots that exports a subpath but is registered with no catalogue, so a new package cannot skip the check by never being registered. Register it under `packageCatalogues`, in this skill or in the one that owns it, such as `ui-primitives` for the UI package.

The format it reads:

- A heading whose text is exactly the `heading` the package is registered with (`Catalogue` by default). A skill that catalogues more than one package gives each its own heading; here each section is headed by its package name, such as `@meeplewall/db`.
- One bullet per subpath, opening with the subpath in backticks and a colon: ``- `lazy/`: ...``. A trailing slash is ignored. Several subpaths may share a bullet: ``- `hex`, `base64`: ...``.
- The section runs to the next heading at its own level or above, so nested headings stay inside it.
- The root export (`.`) needs no entry.

Other skills that own a package (`.agents/skills/ui-primitives/SKILL.md`, for one) carry their own catalogue in the same format.

## Which package owns what

**`@scope/core` is framework-free.** Shared utilities, value objects, config getters and anything server code, scripts and non-React packages need. It never imports `react`, `react-dom` or `next`, and it imports no other workspace package except a data-only config package, because every other package depends on core and the reverse edge would be a cycle. The core override in the root Biome config bans the framework imports and the packages it lists; add each new package that depends on core to that list.

**`@scope/react` holds generic React hooks and components with no domain of their own, plus the Next.js helpers under `next/`.** It depends on core only, with `react` and `next` as `peerDependencies`. A hook that needs the UI package or a feature belongs in that package.

- **A helper tied to Next goes under `next/` even when it imports nothing from `next`.** A function that only types the shape Next hands a page is framework code. See `.agents/skills/nextjs/SKILL.md`.
- **A hook over a core store lives in the React package and reads the store from core.** Its subpath mirrors the core module it wraps: `@scope/core/consent` pairs with `@scope/react/consent`.
- **One directory and one subpath per concern.** Directories are named for the concern in lowercase, never for the hook. A lone hook gets its own (`mount/` holds `useMounted`); hooks that do a similar thing share one (`clock/` holds `useNowMs` and `useDeadlinePassed`). No catch-all `hooks/` directory.

**Dev-only tooling lives in its own package (`@scope/dev`), lazy-loaded behind a `NODE_ENV === "development"` check.** The check is inlined at build, so the dynamic import and the tool behind it drop out of production bundles. Keep the check a literal `process.env.NODE_ENV` read beside the import (`.agents/skills/env-config/SKILL.md` says what goes wrong otherwise).

**Feature-owned code stays in the feature.** A URL builder for a feature's routes, or a helper only one feature calls, is not shared code. Move it to a package when a second consumer needs it.

**A helper goes in the module it is about.** A `format/` module holds text helpers; a helper that is not about text goes elsewhere. Durations and dates are formatted by their value objects (`.agents/skills/data-modeling/SKILL.md`), not by a formatter module.

## Every export has a subpath

Add each module to the package's `exports` map and import it by that path: `@scope/core/lazy`, never a root barrel. The explicit surface keeps the package tree-shakeable and keeps a consumer from pulling in modules it does not use.

A module with side effects at load (a singleton bound to config) gets its own subpath, apart from the types and pure helpers, so importing the surface never triggers the read.

## Catalogues

One section per package under `packages/`, each registered under `packageCatalogues` in `agents.config.json`. Every package but `@meeplewall/ui` builds to `dist/`, and none has a root export: import each module by its subpath, such as `@meeplewall/db/repositories/users`.

### @meeplewall/boardgamegeek

- `box-dimensions`: `crossCheckBoxSize`, which turns a game's editions into one box size in centimetres and says where it came from, `normaliseToCentimetres` for one edition's dimensions, and the `BoxCheckVersion` and `VersionDimensions` it reads.
- `collection`: `createBggCollectionClient`, the XMLAPI2 client for a user's collection, base games then expansions, and `BggCollectionItem`.
- `http`: `createPoliteHttpClient`, the one throttled HTTP client a process shares across its BGG clients, `BggHttpError` and `BggResponseError`, what every client rejects with, `BggStillBuildingError`, the collection client's 202, `BggTimeoutError`, every attempt past the 30-second deadline, and the throttle and retry delay.
- `thing`: `createBggThingClient`, the XMLAPI2 `thing` client that fetches games 20 ids a request, `BggThing` with its editions, families, credits, rank, best player count, poll and relations, `OtherThing`, an id BGG answered as another type, `bestPlayerCounts`, and `THING_BATCH_SIZE`.
- `user`: `createBggUserClient`, the XMLAPI2 `user` client whose `fetchSpelling` answers how BGG spells a username, or null, and reads nothing else of the answer.

### @meeplewall/collection-sync

- `box-estimate`: `estimateBoxSize`, a box size from a game's BGG categories and weight, its table's `BOX_ESTIMATE_VERSION`, and `FAMILY_BOX_SIZE_MM`, the family row's typical box, which the collection views draw an unsized game at. Pure, so apps/web may import it.
- `collection-provider`: `CollectionProvider`, the interface `CollectionSyncService` reads a collection through, and `CollectedGame`.
- `collection-sync-service`: `CollectionSyncService`, which runs a sync's `collection` and `thing` jobs against BGG and stores the result, `marksOfAnswer`, the mark each id of a `thing` answer gets, and `SyncLogger`, where it reports what happened. Only `apps/sync-worker` builds one.
- `data-version`: `GAME_DATA_VERSION` and `COLLECTION_DATA_VERSION`, raised when stored data gains a field (`database` skill, "A new field of BGG's data").
- `freshness`: the age limits for a stored collection and a game, the throttle window, the username mark's hour, the game marks' lifetimes by kind (`GAME_MARK_MAX_AGE_SECONDS`), and the still-building limit and retry, with `isOlderThan` and `secondsUntilNextSync`.
- `jobs`: `COLLECTION_JOB` and `THING_JOB`, their payload types, and their keys: `collectionJobKey`, `thingJobKey`, `thingJobIds`, `sortedBatchIds` and `THING_KEY_PREFIX`, and its own `THING_BATCH_SIZE` (a test keeps it equal to the BGG client's), so apps/web never bundles that client.
- `maintenance`: the sync worker's schedules: `RETENTION_JOB`, `CLEANUP_JOB` and `PRUNE_JOB`, `runRetention` (fails running syncs with no job left, then deletes users unviewed for 180 days and sync log rows over 30 days, in batches of `RETENTION_BATCH_SIZE`, each under the sync request lock), `runCleanup` (username marks and IP rows over their hour, game marks past their kind's lifetime), `pruneSpentSyncJobs`, `SYNC_WORKER_JOB_NAMES`, and the retention windows.
- `recompute-box-sizes`: `RECOMPUTE_BOX_SIZES_JOB`, `enqueueBoxSizeRecomputeIfDue`, which the sync worker calls on start to queue the job while the estimate table's version is unrecorded or a game still waits in `box_size_revalidations`, and `runBoxSizeRecompute`, which fills every missing size source and, while the table's version is unrecorded, rewrites every estimated size from stored data, never calling BGG, marks each game whose page changed in the same transaction, records the version, then re-renders and clears the marked games; when any re-render fails it throws, so the retry re-renders only those, and what the attempt left out it queues again.
- `refresh-outdated-games`: `REFRESH_OUTDATED_GAMES_JOB`, `nextOutdatedGames` and `enqueueOutdatedGamesRefresh`, the refetch of games an earlier data version stored, a batch per job.
- `request-game`: `requestGameFetch`, which queues one game's `thing:<id>` fetch for a game page under the sync request lock, or answers `stored`, `queued` (a batch holding the game, joined, and raised while it waits, even over a mark), a fresh mark or `busy` at the game fetch caps of `src/requests/caps.ts` (`checkGameFetchCaps`), writing the requester's `ip_game_requests` row with each enqueue, and `readGameFetchStatus`, where the fetch stands (`stored` with the name, `running`, `queued`, a mark or `idle`, in that order). Touches only the database, so apps/web calls it.
- `request-sync`: `requestCollectionSync`, which writes a sync row and its collection job in one transaction and touches only the database, so apps/web calls it, taking a `requester` (`SyncRequester`: the verified flag and the IP hash) and refusing a never-synced name as `busy` at the caps of `src/requests/caps.ts` and the throttle, both on the database clock, `hasQueuedWork`, `failSyncWithoutWork`, which fails a running sync with no job left, and `isUsernameUnavailable`, true for a name BGG did not know within the hour or one removed on request.

### @meeplewall/config

- `tsconfig.base.json`: the TypeScript config every workspace's `tsconfig.json` extends.

### @meeplewall/db

- `database`: `createDatabase` and `closeDatabase`, `readDatabaseClock` (the database's `clock_timestamp()`, for an age compared with stored timestamps), and the `Database` and `DatabaseExecutor` types every repository helper takes.
- `dev/seed`: `seedDatabase`, which loads the development fixtures (four games, one expansion with its links, and the collection of `seed-user`). The tests' fixtures.
- `dev/seed-library`: `seedLibrary`, those fixtures inside a whole varied collection, for `apps/sync-worker`'s `seed` script; `listSeedCovers`, `seedCoverKey` and `isSyncedGame`, for the image processor's `seed-covers`.
- `locks`: `acquireSessionLock`, a session advisory lock held on its own connection, and `SessionLock`, whose `lost` rejects when that connection drops; `lockForTransaction`, a transaction advisory lock freed at commit or rollback.
- `changes`: `notifyCollectionChange`, `notifyUserCollectionChange` and `notifyGameChanges`, which announce a change over Postgres `NOTIFY` on the caller's transaction, and `listenForChanges`, which hears them on a connection of its own; the `Change` type.
- `migrate`: `migrateDatabase`, our migrations then the job queue's, under an advisory lock. Workers and scripts only, so apps/web never loads graphile-worker.
- `repositories/blocked-usernames`: `blockUsername` and `isUsernameBlocked`, the usernames removed on request.
- `repositories/box-estimate-runs`: `hasBoxEstimateRun` and `recordBoxEstimateRun`, which versions of the box size estimate table the recompute wrote every size under; `addBoxSizeRevalidations`, `listBoxSizeRevalidations`, `hasBoxSizeRevalidations` and `removeBoxSizeRevalidation`, the games whose recomputed size still needs its pages re-rendered.
- `repositories/collection-syncs`: start, read (`getLatestCollectionSync` without the fetched collection, as `CollectionSyncState`), reprioritise and finish a collection sync, record its fetched collection and progress, take one batch off its awaited list (`removeAwaitedBatch`), lock one row `for update` (`lockCollectionSync`), list the running syncs (`listRunningCollectionSyncs`) and those waiting on a `thing` batch, and delete old finished rows, a batch at a time (`deleteOldCollectionSyncs`).
- `repositories/collections`: read a user's collection and one entry with its neighbours, base games only, list its stored items, read one shelf's names and thumbnails for the social image (`getCollectionShelf`), write items as batches land, leaving unchanged rows alone (`writeCollectionItems`), store a whole fetched collection, read only when it was last fully stored and by which data version (`getCollectionCopy`), digest every row it is built from (`getCollectionFingerprint`, the key of the web's cache), list the games still waiting for a cover (`listPendingCoverIds`), and where a game stands in a collection, for the proxy's redirects (`readCollectionGamePlace`: no stored user, not stored to the end, lacks the game or holds it).
- `repositories/ip-game-requests`: record one row per game fetch queued from a hashed IP (`recordIpGameRequest`), summarize them for the caps in one query on the database clock (`summarizeIpGameRequests`: the games whose own job still waits or runs, matched by its payload so a running job whose key was taken over still counts, site-wide and for the IP, and the rows in a window with the seconds until the oldest leaves it), and prune rows past an age whose own job is gone (`deleteExpiredIpGameRequests`).
- `repositories/ip-sync-requests`: record the usernames one hashed IP asked to sync, count them in a window with the seconds until the oldest leaves it, on the database clock, leaving out the name being asked for (`summarizeIpSyncRequests`), and prune old rows.
- `repositories/games`: read, list and upsert games with their links (an upsert deleting the game's mark), `listGameLinks`, `getGameName` for the game fetch request's and status read's stored check (`request-game.ts`), `listOutdatedGameIds`, the games an earlier data version stored, and `listGamesForSizeRecompute` with `applyRecomputedSizes` (`GameSizeBasis`, `RecomputedSize`) for the box-size recompute.
- `repositories/image-assets`: `listImageAssets`, a game's stored covers, `saveImageAssets`, which stores every size of a cover in one transaction, only while the game's source URL is the one rendered, `coverIsPending` and `isCoverPending`, whether a game still waits for its cover, `recordCoverGiveUp`, which sets `cover_gave_up_at` on the game under the same condition, and `listCoveredGamesWithout`, the games whose cover was stored before a size was made.
- `repositories/tags`: `listGameTags`, a game's tags (BGG's categories, then its mechanics), `mergedTags`, every tag with the one id its name goes by, since BGG files a few names under both kinds, and `replaceGameTags`, which `upsertGame` calls on its transaction with what BGG gives.
- `repositories/not-found-games`: the marks of game ids BGG could not give: `recordGameMarks`, which skips a stored game and keeps a fresh longer mark against `unavailable`, `getFreshGameMark` with its seconds left, `getGameNameOrMark`, a stored name or a fresh mark in one query, a stored game winning, `deleteGameMark` and `deleteExpiredGameMarks` by `GameMarkLifetimes`, and `lockGameMark`, the per-id lock `upsertGame` shares.
- `repositories/not-found-usernames`: `recordUnknownUsername`, which deletes a stored user BGG no longer knows and marks the name, `isUsernameUnknown` and `deleteExpiredUnknownUsernames`.
- `repositories/users`: `findUser`, `ensureUser`, `confirmUsername`, which stores BGG's spelling of a name and that it is BGG's, `recordCollectionView`, which moves an existing user's `last_viewed_at` at most once per interval and never creates one, and `deleteUnviewedUsers`, the retention delete, a batch at a time.
- `schema/bgg-game-links`, `schema/bgg-games`, `schema/bgg-tags`, `schema/bgg-users`, `schema/blocked-usernames`, `schema/box-estimate-runs`, `schema/collection-items`, `schema/collection-syncs`, `schema/image-assets`, `schema/ip-game-requests`, `schema/ip-sync-requests`, `schema/not-found-games`, `schema/not-found-usernames`, `schema/user-collections`: one Drizzle table each, with its row and insert types. `schema/collection-syncs` also exports `fetchedItemSchema`, a fetched collection entry kept on the row.
- `schema/player-count-poll`: `playerCountPollSchema`, `PlayerCountPoll`, and the jsonb column type that checks a stored poll on every write and read.
- `schema/package-shape`: `PACKAGE_SHAPES`, `PACKAGE_SHAPE_SOURCES` and `BOX_SIZE_SOURCES` with their types, `packageShapeParamsSchema` and `PackageShapeParams`, and the jsonb column type that reads a hand-edited value failing the schema as null.
- `schema/enums`: the Postgres enums and their value types (`ImageKind`, `CollectionSource`, `BggGameType`, `BggGameLinkKind`, `CollectionSyncStatus`, `NotFoundGameKind` and the rest).
- `shelves`: `COLLECTION_SHELVES`, the BGG status flags that each make a shelf, with `isOnShelf` and `firstShelfOf`.
- `testing`: `TestDatabase` and `ScratchDatabase`, a throwaway migrated database per test file, `canReachPostgres`, and `COMPOSE_DATABASE_URL`, the compose Postgres every database suite uses. Tests only.
- `testing/vitest`: `resolveTestServerUrl`, the compose Postgres, or undefined when it does not answer so a suite skips (CI never skips), and `useTestDatabase`, which gives a `describe` block its own migrated database with the job queue, emptied before each test, and `waitForBlockedQueries`, which waits until a number of queries on the database wait for a lock. Tests only.

### @meeplewall/error-report

- `dsn`: `isSentryDsn`, whether a value has the shape of a Sentry DSN, for the web build check and both workers' env modules.
- `options`: `errorReportOptions`, the Sentry options every app starts its SDK with (errors only, `dataCollection` all off, the scrubber as `beforeSend` and `beforeBreadcrumb`), its `ErrorReportConfig` and `ErrorReportOptions` types, and `withoutExtraIntegrations`, the default integrations less sessions, replay, feedback and tracing. Imports no SDK.
- `scrub`: `scrubEvent` and `scrubBreadcrumb`, which redact usernames from URLs, transactions and breadcrumbs, mask `username=` values and a failed query's bound values, and drop the `username` and `ipHash` fields and console breadcrumbs; `scrubText`, `redactUsernamePaths` and `FILTERED`.
- `testing/ingest-stub`: `startSentryIngestStub`, a stand-in for Sentry's ingest on localhost that keeps each envelope it receives, with its `SentryIngestStub` and `ReceivedEnvelope` types and `STUB_PUBLIC_KEY`. Tests only.

### @meeplewall/image-pipeline

- `cover-colors`: `sampleCoverColors`, the colours a box's untextured faces take from its cover.
- `process-cover`: `processCover`, which renders a downloaded cover into the stored images and their colours.

### @meeplewall/jobs

- `image-job`: `IMAGE_JOB`, `imageJobKey` and `enqueueImageJob`, the job for one cover in every size the sync queues and the image processor runs, and `COVER_SWEEP_JOB` with its daily sweep, `runCoverSweep` (`retryFailedImageJobs`, then the sweep's own spent jobs pruned).
- `migrate`: `migrateJobQueue`, the queue's own migrations. Called only by `@meeplewall/db/migrate`.
- `queue`: `JOB_PRIORITY`, `defineJob`, `enqueueJob` on the caller's transaction, `listQueuedJobs` (by key, or by a value the key lists, `KeyListing`), `isJobRunningFor` (whether a running job's payload lists an id, its key taken over or not), `raiseJobPriority`, `releaseJobsOfGoneWorkers`, `pruneSpentJobs` with `SPENT_JOB_RETENTION_SECONDS`, `retrySpentJobs`, and the `SqlExecutor`, `JobDefinition` and `QueuedJob` types.
- `runner`: `defineTask`, `JobWorker` for a worker process, with cron `schedules` (`JobSchedule`, `toCronItems`) and the `reportError` (`ReportJobError`) a job's last failed attempt goes to (not one the cover sweep granted), `runJobsOnce` for tests, `describeJobError`, `JOB_FAILED_MESSAGE`, `forwardConnectionErrors`, and `JobContext`.

### @meeplewall/live-updates

- `change-hub`: `ChangeHub`, which shares one source of changes among every subscriber and reopens it when it is lost, with its `ListenForChanges` and `ChangeSource` types. Server only.
- `connection`: `openLiveConnection`, the browser's end of a stream: reconnects with growing waits, lets go while the tab is hidden, and says whether it delivers. A page uses it through `useLiveUpdates` or `useStatusPoll` in apps/web.
- `streams`: `LiveStreams`, which answers a request with a stream of a status, within limits per client and in all. Server only; a route uses it through `liveResponse` in apps/web.

### @meeplewall/renderer

- `color`: `parseHexColor`, a `#rrggbb` string as bytes; `cssColorBytes`, any CSS colour three.js reads as bytes, or null; `shadeHexColor`, a colour darkened, or returned as is when unreadable.
- `dimensions`: box orientation and UV fitting: `orientBox`, `coverFit` and `MILLIMETRES_PER_UNIT`.
- `mountBoxWall`: `mountBoxWall`, the framework-free entry that draws a collection view's boxes on one shared canvas, each over its slot element. Load it with a dynamic `import()`.
- `mountGameBox`: `mountGameBox`, the framework-free entry that draws one game's package into an element.
- `types`: the input and handle types: `GameBoxInput`, each `PackageShape`, `TitleCard`, `GameBoxOptions`, `GameBoxKeyboard`, `GameBoxFailure`, `GameBoxHandle`, `ViewKey` and `GameBoxStepper`, and the wall's `WallView`, `WallBoxInput`, `WallBoxStatus`, `BoxWallOptions`, `WallBoxPlacement` and `BoxWallHandle`.
- `GameBox`: `<GameBox>`, the React wrapper over `mountGameBox`. Load it with a dynamic `import()` so three.js stays out of the first bundle.
- `GameBox/types`: `GameBoxProps`.

### @meeplewall/storage

- `public-url`: `publicObjectUrl`, the public URL of a stored object.
- `storage`: `createStorage`, the S3-compatible client for one bucket, and its `Storage`, `StorageOptions` and `ObjectHead` types.
- `testing/compose`: `COMPOSE_STORAGE_OPTIONS`, the compose minio and its bucket, which the storage suites use. Tests only.

### @meeplewall/ui

- `Icon`: the library icons in use, one export each, such as `ArrowDownWideNarrowIcon`.
- `atoms/LinkExternal`: a link in text to another site: a new tab with `rel="noopener noreferrer"`, the external icon at its end, named "(opens in a new tab)". `hasIcon={false}` for a logo.
- `atoms/LinkExternal/constants`: `NEW_TAB_ATTRIBUTES` and `NEW_TAB_NOTE`, for a link that is only sometimes external and must stay one element.
- `atoms/NewTabMark`: that link's icon alone, for the same case; `isInText` keeps it beside the last word.
- `atoms/Surface`: a card on the surface colour inside the strong edge, the surface radius and the light scheme's shadow, as a `div`, `section` or `article`; its look is under `:where()`, so a caller's class may change its padding or layout.
- `molecules/Button`: every button, `primary` or `secondary`, `md` or `sm`. With an `href` it is a link drawn as a button, for an action that also has an address, which `aria-current="true"` marks and draws as pressed when it leads to the state already shown; with `isExternal` it opens in a new tab and ends in the external icon; otherwise a `<button>`, `type="button"` unless told otherwise.
- `molecules/CloseButton`: the one X that closes a dialog, a sheet or a pane, round, outlined and 44 px; `className` places it.
- `molecules/Checkbox`: a labelled native checkbox, its tick in `--checkbox-accent` (a shelf's colour) when a parent sets it.
- `molecules/ChoiceGroup`: one pick from a few short choices, native radios drawn as a grid of small buttons in a fieldset named by its legend; `isSet` marks a pick off its default, the first, and fills it with one of the shelves' colours, by its place.
- `molecules/RangeSlider`: two native range thumbs on one track in a fieldset named by its legend, with a summary beside it and an optional hint. Each thumb has its own name and `valueText`; a thumb stops at the other (`moveThumb`), where the two meet a pointer drag toward the other's side goes to the other thumb until released (`handedThumb`), while a key moves only the focused thumb, a tap on the track moves the nearer thumb there, and arrows, Home and End come from the browser. Thumbs are `--ds-slider-thumb-size`, at least 24 px. `isSet` marks a range that filters.
- `molecules/Select`: a labelled native select over a list of `{ value, label }` options; `isSet` marks one that is off its default.
- `molecules/TextInput`: a labelled one-line field, `text` or `search`; `ref` reaches the input, and `aria-invalid` draws the refused state. `icon` and `onClear` make a search field with its own clear button.
- `Theme/fonts`: `fontVariables`, the class names that load Comfortaa and Ubuntu through `next/font/local`, for the root `<html>` element.
- `Theme/social-image-fonts`: `loadSocialImageFonts`, the Comfortaa and Ubuntu WOFF faces for `next/og`'s `ImageResponse`, which reads no WOFF2. Server only.
- `Theme/registry.css`: the C1 Meeple Soft tokens (`--ds-*`) in light and dark, Meeplewall's shelf and box-scene tokens, and the reset, imported once in the root layout.

### @meeplewall/worker-runtime

- `error-reporting`: `startErrorReporting`, which starts a `@sentry/core` client for a worker when its DSN is set, and its `ErrorReporter`, `ReportError` and `ErrorReportingConfig` types; `errorReportingEnvironmentShape` and `toErrorReportingConfig`, the optional `SENTRY_DSN`, `SENTRY_RELEASE` and `NODE_ENV` each worker's env module reads; and `REPORT_FLUSH_MILLISECONDS`.
- `health-server`: `HealthServer`, which serves `GET /healthz` from a `HealthCheck`.
- `logger`: `JsonLogger`, one JSON object per line, with `LOG_LEVELS` and `describeError`.
- `revalidate`: `createRevalidate`, the client both workers use for apps/web's `POST /api/internal/revalidate`, its `Revalidate` type, and `RevalidateTimeoutError` (reason `timeout`), its rejection when the web gives no answer in 10 seconds, or when undici's connect timeout (`UND_ERR_CONNECT_TIMEOUT`) fires first.
- `worker-process`: `runWorkerProcess`, each worker's `main`, which starts error reporting and hands `start` its `reportError`, plus `logIdleConnectionErrors`, which logs and reports, `createWorkerId` and `writeStdout`.

## HTTP API clients

A client for an upstream HTTP API lives in its own workspace package, not in core. It depends on core; core never imports it, since the reverse edge is a cycle that also blocks Turborepo's `^` task edges.

**A generated client stays raw.** When the package is generated from an OpenAPI document, the root is the generated, server-only surface. Domain conveniences go in subpath wrappers that consume the generated endpoints, never in hand-defined routes. Pin the spec to an upstream commit, write it with sorted keys so a regeneration diffs cleanly, and run the workspace typecheck after one, because it can change existing routes too.

**A package's own errors live in `src/error/` and are exported only from its `./error` subpath.** That subpath carries no client and no `server-only` marker, so a test or a sibling module can name an error without loading the package's surface. Callers still read a failure by its `reason`; the classes are for the code that throws them and for tests.

**Every call goes through the shared upstream fetch** with a deadline, so a failure rejects with a classified `AppError` and never a raw `TypeError` or `DOMException`.

### Mocks run at the network boundary

Keep mock fixtures and a standalone mock server inside the API client's package, and point the app's server-only API URL at that process. The app then runs the same code path against the mock as against the real upstream.

Do not install API interceptors or mock bootstrapping in the app.

Mock modules may import a `server-only` package barrel only with `import type`. Vitest shims `server-only`, but a plain Node process running the mock server throws on it.

Give the mock switches for the answers that are hard to produce locally (a refusal, a stale-data error), so the failure paths can be exercised by hand.

### Domain wrappers expose one entry per subpath

Organise non-trivial wrapper internals by responsibility (`orders/http`, `orders/status`, `orders/mock`, with the shared wire vocabulary in `orders/wire.types.ts` and `orders/wire.constants.ts`) and expose consumers only through the documented subpaths.

One import path per symbol. When a wrapper's entry has to re-export (a generated client's types beside its helpers), it does so by name, never `export *`, with a `biome-ignore` for `noBarrelFile` that says why, and no internal module re-exports its own `.types` sibling.

### Browser-safe boundaries

Split a wrapper in two. `@scope/api/orders` is the browser-safe half: types, pure models and helpers. `@scope/api/orders/server` holds transport, runtime validation and configuration.

- **The wrapper never imports a consuming app's registry or policy.** When it needs app knowledge (which ids exist, what is available), the consumer passes a resolver in. The feature owns the filtering and the policy.
- **The package reads no config.** A server handler takes its base URL and keys from the caller, so the app's one server-only variable serves every consumer.
- **The browser reaches a server-only upstream through a route handler the package exports and the app mounts**, never directly.
- **Opaque payloads stay opaque.** A blob one module interprets crosses the others untouched, so only that module changes when its format does.

## Every request is cancellable and bounded

Any code that sends a network request, in the browser or on the server, does three things:

- **Accepts a `signal`** (`options?: { signal?: AbortSignal }`) and forwards it to `fetch` or the client underneath. A caller that will stop caring (an unmount, a superseded input, a closed modal) must be able to free the connection, since Chrome allows six per origin over HTTP/1.1.
- **Handles the abort.** A caller's abort is not a failure: resolve or return a distinct outcome (`cancelled`), and report nothing. Tell it apart from a timeout by checking the caller's own `signal.aborted`, not the error name.
- **Sets its own timeout**, combined with the caller's signal through one shared helper (`upstreamSignal({ timeoutMs, signal })`), on the server and in the browser alike, so a timeout and a caller's abort reject with two distinct typed errors instead of a `DOMException`. Do not build it from `AbortSignal.any` and `AbortSignal.timeout` at each call site. Nothing upstream may hang a request forever, and a timeout is a failure the caller's policy handles. Keep a browser timeout above the server hop it calls, so the server's classified answer arrives before the browser gives up.

Where the caller is React, the signal comes from React Query's `queryFn` or from a superseding-abort hook for imperative background requests. Do not hand-roll a map of `AbortController`s.

## Boundary validation

Use TypeBox for runtime JSON-boundary validation. Define declarative schemas and validate with `Value.Check` / `Value.Errors`. Never build a parallel field-by-field validator tree by hand, and never use the JIT `Compile()`. `Compile` builds a `new Function` fast path at import time whose compiled regexes bind through a mutable module-level singleton. Under the production Turbopack server bundle that can bind an undefined slot, and the first check throws `Cannot read properties of undefined (reading 'test')`. The interpreter path is bundler-safe. The root Biome config bans the `typebox/compile` import with a `noRestrictedImports` path.

Validate only at genuinely untrusted boundaries: HTTP responses, request bodies, remote config. Keep cross-field or domain assertions that a structural schema cannot express as small named helpers.

Keep wire-format patterns (an id, a numeric string, an ISO date) in a package-level `*.schemas.ts` or validation module, composed into TypeBox object schemas. Never embed a validation regex in execution or rendering code.

## A store over `localStorage`

A module that backs `useSyncExternalStore` with `localStorage` usually exposes a version stamp, which readers compare to decide whether a memoized derivation is stale.

**Derive the stamp by comparing the stored raw string on every read, not only from the store's own writes and `storage` events.** Keep the last raw string the stamp accounted for, and bump the stamp whenever a read finds a different one. A `storage` event reaches a tab only while a listener is attached, so a write another tab made while nothing here was subscribed is never announced, and a reader that remounts keeps its stale derivation. Comparing on read means no write can slip past the stamp. On the server, return the stamp without reading.

Read through the `storage/` helpers above, so blocked storage reads as nothing stored.

## Build URLs from segments

Build any link or URL with a value in its path through one helper that percent-encodes each segment. Never interpolate the value into a template string.

Encode, do not refuse: a real id can hold `/`, `?`, `#` or `%`, and a refused one silently loses its link. The upstream fetch refuses a URL with a `.` or `..` path segment before sending it, so a request value interpolated into a path cannot move the call to another path.
