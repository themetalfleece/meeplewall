---
name: database
description: >-
  How the app's own database is connected, readied at server start, pooled and
  migrated, and how a query stays fast. Read before adding a table, an index or
  a migration, before writing a query or a list, before changing pool or
  timeout options, before touching the database call in instrumentation.ts, and
  before writing a test that needs a real database. Also before
  changing packages/db's schema or running the sync worker's migrate, seed or
  dev-fetch script. Explains why startup awaits the database but never fails
  on it, why a boot migration must be quick and only add, and why the pool
  keeps one connection open.
---

# The app database

This applies when the app owns a database that its server code reads and writes directly. The rules are written for Postgres behind a pooled Node driver, and name Postgres or the driver where a fact belongs to one of them. Project values (the package scope `@scope`, the driver, the liveness window) come from the project's root `AGENTS.md`.

## Three owners

- **The database package (`@scope/database`) is the plumbing and knows no table.** It owns the connection, the pool options, the startup warm-up, the migration runner and the failure reasons. It reads its connection settings and the list of migrations from the config module the app provides (`#app-config/database`, see `.agents/skills/env-config/SKILL.md`), never from `process.env`.
- **The app owns the schema.** One file per migration in the app (`apps/web/database/migrations/`) and an ordered list in its `index.ts`, which the app's database config passes on.
- **A feature owns its tables' code**, as plain queries on the pool the package hands out (`getDatabase().sql`). A feature that adds a table writes its migration and its queries, and nothing else.

A database that is not configured is a supported state. With no connection URL the startup step does nothing, and `getDatabase()` throws an error that names the missing variable where something calls it. So an app, a preview build or a test that needs no database runs without one.

## One pool per process, kept on `globalThis`

`getDatabase()` builds the pool on first use and stores it on `globalThis` under a `Symbol.for` key, not in module scope. Next loads a shared module once per server layer (instrumentation, route handlers, pages), so module state would give each layer its own pool, and the one warmed at startup would not be the one a route uses. The general rule is in `.agents/skills/nextjs/SKILL.md`.

## Ready the database before the server takes traffic

**`instrumentation.ts` awaits the startup step in `register()`.** Next holds every request until it resolves (`nextjs`), so a new replica gets none before its database is usable.

The import sits behind the literal `process.env.NEXT_RUNTIME !== "nodejs"` check that every Node-only import in that file needs:

```ts
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { startDatabase } = await import("@scope/database/server");
  await startDatabase();
}
```

The startup step does two things in order:

1. **Warm the pool with one query** (`SELECT 1`), so the first login is paid at startup and not by a user's request.
2. **Apply the pending migrations**, only once the warm-up has reached the database. A failed warm-up skips them.

**The startup step never rejects.** A failure is logged and the server starts anyway. Rejecting would crash a server whose other routes do not need the database, so an outage would take down every page instead of the one feature.

**A failed startup is retried in the background, warm-up and migrations together**, with a backoff that doubles up to a cap, until both succeed. Each half has its own reason to be in the retry:

- The warm-up, because a pool whose login failed may not refill by itself. postgres.js, for one, tries again only once a query is waiting, so without the warm-up the first request after a boot-time outage pays for the login.
- The migrations, because a release that ships a migration with the code that uses it would otherwise run on the old schema until the process restarts. A database blip during a rollout must not leave a replica there.

`unref()` the retry timer, so it never keeps a stopping server alive.

**Every step is time-bounded**, so a database outage only delays startup. The warm-up retries a query that timed out until a deadline equal to the login bound: a slow login carries on in the pool after the query waiting on it gives up, so a retry finds it done. Any other failure ends the warm-up at once.

`pnpm dev` readies the database the same way when it starts.

## Pool options

**The database sits on request paths, so a request waits a few seconds at most.** Bound both the wait for a free connection and the query itself (`queue_timeout` and `query_timeout` in postgres.js). A slow database then fails the read that needs it instead of holding the request to its own deadline. In node-postgres, `connectionTimeoutMillis` bounds both the wait for a free connection and a new one's login, `query_timeout` is the client's wait for an answer, which alone ends a wait on a server that stopped answering, and `statement_timeout` makes the server cancel the statement as well, with SQLSTATE `57014`. Set the client's bound a little above the server's, so the server stops the work first. The worst wait is the two added: `connectionTimeoutMillis` for a queued or new connection, then the client's query bound.

**Give login a longer timeout than queries** (for example 10 seconds against 3). A login is TCP, TLS and authentication, and with short-lived token authentication also the signing of the token, which on a new replica waits for its first credentials call. A login that is given up starts again from scratch, so a bound that is too tight never succeeds.

**Keep one connection open (`min: 1`).** postgres.js starts `query_timeout` when the query is issued, not when it reaches a connection. A query that finds the pool empty pays a whole login inside its own timeout, so a slow login fails as a query timeout although the database is healthy. With a minimum of one, the idle timeout closes only the connections above it, and a connection that closes is replaced in the background.

That holds while the replacement login succeeds. When it fails (a failover, the database unreachable at that moment), postgres.js 4.1 tries again only once a query is waiting, so the next request pays the login. The startup warm-up and its retry cover the boot-time case; nothing covers this one, so do not treat `min: 1` as a guarantee.

**With token authentication, sign a token per connection and share one signer.** Pass the password as a function, so each new connection gets a fresh token: a token expires in minutes and only has to be valid at login. Build one signer for the process, because it caches the credentials it signs with. With a CA bundle configured, TLS verifies the server's certificate and hostname.

## Migrations run at boot, so they are quick and bounded

**A boot migration must finish well inside the liveness window.** Nothing is answered until startup finishes, the liveness probe included. A migration that outlasts the window gets the process killed partway, the transaction rolls back, and the next start runs it again, on every replica, forever.

- **Run migrations on a dedicated one-connection client**, opened for the run and closed after it, without the request pool's short queue and query timeouts. It logs in with the pool's login options, so it shares the pool's signer and cached credentials.
- **Bound each statement on the server**, with Postgres `statement_timeout` and `lock_timeout` set on that client's connection. The lock timeout also covers the wait for another replica's migration lock. A client-side query timeout is not a substitute: it only stops the client waiting, and leaves the server running the statement and holding the lock.
- **A large index build or a backfill is a one-off job**, never a boot migration.

Add up the worst case before changing a bound: the warm-up deadline, the migration client's own login, then each statement's timeout. The total has to stay under the liveness window with room to spare.

## Migration rules

**A migration works with the code still running.** In a rolling deploy the new replica migrates first, and the old replicas keep serving on the new schema until they are replaced. A rollback to an older image keeps the new schema too, because there are no down migrations.

- **A migration only adds**: a table, a nullable column, a column with a constant default. It never renames or drops something the previous release reads. A `CHECK` is the exception that needs care: the previous release still writes, so add one only over values that release cannot write, or accept that its writes of them fail until it is replaced (the box-side checks of `0007`, whose 0 mm sides the previous release's sync could write, were added before the first deploy).
- **A volatile default rewrites the whole table** and its indexes under an `ACCESS EXCLUSIVE` lock, because Postgres evaluates it per row (`gen_random_uuid()`, `clock_timestamp()`). So do a stored generated column and an identity column. On a large table add the column nullable, backfill it in a job, then set `NOT NULL`.
- **A rename or a drop ships in steps across releases.** Add the new shape, release the code that uses it, then remove the old shape in a later release.
- **Three exceptions, before the first deploy:** migration `0005_sync_on_graphile_worker` drops the hand-built queue (`image_jobs`, `refresh_log`, their enums, the claim and lease columns of `collection_syncs`) in one step, and `0012_mechanics` drops `bgg_games.mechanics`, whose names `bgg_mechanics` and `bgg_game_mechanics` replace, and `0013_tags` renames those two to `bgg_tags` and `bgg_game_tags`, which hold BGG's categories too, because nothing had been deployed and no release reads them. `drizzle-kit generate` asks in the terminal whether such a table is new or renamed; answer renamed, or the rows are dropped. Once the app is deployed, the steps above hold without exception.
- **A change is a new file appended to the list with the next id.** A shipped migration is never edited: replicas that already applied it would not run it again.
- **Ids are unique, ascending positive integers, and the runner rejects a list that is not before it touches the database.** Two branches that both took the next id then fail at once, not on one replica in production.
- **All pending migrations run in one transaction under an advisory lock** (Postgres `pg_advisory_xact_lock` on a fixed name). Replicas that start together apply each migration once, and a failure leaves nothing half-applied. The same transaction creates the table that records applied ids if it is missing.

A column a person corrects by hand in SQL gets a `CHECK` for its valid range as well as its spelling, so a typo fails the update instead of being stored as `manual` for good.

**With a migration generator, prove the generator ran.** drizzle-kit loads every file its config matches, so point it at the schema files and never at their tests, whose imports fail the load. It has been seen to exit 0 after such a failure with nothing written, so a drift check that only looks for changed files passes on a broken config. The check also requires the generator's own report that it compared the schema.

## Queries

**Read `query-performance` before writing a query, a list, a sweep or an index.**

- `query-performance` - fewer statements, less data, which index and in what order, proving it with the plan, repeated work, finding slow queries

**Compare timestamps in SQL, never against a value read back.** Postgres keeps microseconds and a JavaScript `Date` keeps milliseconds, so a row's time read into the app and sent back is earlier than itself. Use a row comparison or a subquery.

**A statement over a list with no fixed bound never binds a value per entry.** Postgres takes 65,535 bound values a statement, and an insert binds one per column of each row. Insert in chunks inside one transaction, and pass ids as one array (`<> all($1::int[])`), as `writeCollectionItems` does.

**A large write that repeats leaves unchanged rows out before the statement is built.** For 5,000 items most of the time went on building the statement in JavaScript, so a `setWhere` on the upsert saved the disk log and hardly any time. Read the stored rows with their parent row locked, compare, and write the difference, as `writeCollectionItems` does. A column worked out from the whole list, such as a position, changes on nearly every row with each batch: compare it on the last write only.

**After `ON CONFLICT DO NOTHING` inserts no row, a read may find none either.** Under read committed the other row can change or go between the two statements, so try the insert once more. A test holds that gap open with a statement-level `AFTER INSERT` trigger that waits on an advisory lock: it fires even when no row went in.

## Failures

**No query is wrapped in a `try` to translate its error.** The package registers one error translator with the shared error module when it builds the pool, so every catch site (a failure description, a `log.failure`, a read cache) sees whatever the driver rejects with as the package's own typed error. See `.agents/skills/logging/SKILL.md` for reasons and faults.

- **A timeout or a lost connection is an `upstream` fault**, logged as a warning: the database is a dependency like any other. Anything else is `internal`.
- **A server-side cancellation counts as a timeout.** In Postgres that is SQLSTATE `57014` for `statement_timeout` and `55P03` for `lock_timeout`.
- **The translator recognises the driver's errors strictly.** postgres.js marks every query rejection with non-enumerable `query` and `parameters` properties, and the error is a `PostgresError` or carries a `code`. Require all of that, so another library's error that happens to have a `query` field is not mistaken for a database failure.
- **Name the host as the upstream.** The client does not time its calls, so a database failure carries no duration.

A connection string is a server-only secret: it goes in the log redaction policy like any other (`.agents/skills/env-config/SKILL.md`).

## packages/db

This project's database package is `@meeplewall/db`: Drizzle over Postgres, on node-postgres. `createDatabase` takes optional `bounds`; `apps/web` passes `WEB_DATABASE_BOUNDS` (`src/lib/server/services.ts`), and the workers pass none, since a job is not a request. Its `transaction` checks out its own client and destroys it after any failure, since Drizzle's pool transaction sends `begin` outside its `try` and leaks the client when `begin` fails or times out. It destroys the client before Drizzle's `rollback` when the work fails or the client gives up on any statement, `commit` included, so a `rollback` never waits a second query bound behind a statement still running, and it throws the first failure; keep that override. Each transaction reuses the relational config `drizzle()` built and a session with no options, so a casing, logger or cache given to `drizzle()` must be given to the transaction's dialect and session too. No mark in `not_found_games` is kept for a stored game: `upsertGame` deletes the id's mark in its transaction, `recordGameMarks` skips a stored id, both take the id's two-key advisory lock (`lockGameMark`) first so a mark and a game written at once never both stay, and every mark read answers a stored game over it. `isDatabaseTimeout` tells a bound running out (a connection, a server cancel, a client query timeout) from other failures, through Drizzle's wrapping. Its rules are in `packages/db/AGENTS.md`. This is how its schema changes, and what the sync worker's dev scripts do. Paths are relative to `packages/db`.

1. Edit `src/schema/<table>.ts`, one file per table. Add a new file to the `schema` object in `src/database.ts`, or queries cannot see it. Describe it in `docs/system-map/descriptions/tables.ts` (`system-map`).
2. `pnpm --filter @meeplewall/db generate --name <what_changed>` writes `src/migrations/<n>_<name>.sql` and its `meta/` snapshot. Commit both, unedited. `drizzle.config.ts` matches only `src/schema/!(*.test).ts`, since drizzle-kit loads every file it matches and a test's Vitest import fails the load; drizzle-kit still exits 0 after such a failure, having written nothing, so `db:check` (`scripts/check-drift.ts`, run in CI) fails unless the generator reports that it compared the schema, and then fails if any file under `src/migrations/` changed, a migration not yet committed counting as written. Adding and dropping columns together makes it ask, per new column, whether it renames a dropped one; that needs a terminal (`script -qfec`), and Enter picks "create column". A `CHECK` over a column that already holds data comes after a migration that clears the rows breaking it: write that one first with `generate --custom --name <what>`, then generate the schema change. Otherwise one stored row fails `migrateDatabase` and both workers stop at start (`0006_clear_zero_box_sides` before `0007`).
3. `pnpm --filter @meeplewall/sync-worker migrate` applies pending migrations. Workers run `migrateDatabase` (`./migrate`: ours, then the queue's) on start, under a lock. Waiting for that lock has no limit, but a statement of our own migrations (not the queue's, which run on the pool) gives up after 10 seconds waiting for a table (`lock_timeout`), because every read that comes later queues behind it; the worker exits and its next start tries again. `apps/web` never migrates: after pulling a migration, run `migrate` before `pnpm dev`, or queries fail.

`pnpm --filter @meeplewall/sync-worker seed` loads `seed-user` with a library of over a hundred games on every shelf through `seedLibrary` (`src/dev/seed-library.ts`), idempotently, leaving a library game a sync has stored with BGG's own image as it is; the image processor's `seed-covers` then draws covers for them. The tests load only `seedDatabase`'s four games and an expansion (`src/dev/seed.ts`), so a change of the library breaks none. No seed holds a publisher's cover: the art is theirs and the repository is public. And `pnpm --filter @meeplewall/sync-worker dev-fetch <bggId>` fetches one game over XMLAPI2 `thing` and prints it and its box. The three scripts read `DATABASE_URL` and the rest from `apps/sync-worker/.env.local` or the shell, need the workspace packages built (`pnpm --filter @meeplewall/sync-worker... build`), and name any missing variable. A package has no env file (`env-config`).

## Tests

**Integration tests run against a real database only when the compose Postgres answers, and skip when it does not.** They read no env var: `resolveTestServerUrl` (`@meeplewall/db/testing/vitest`) tries `COMPOSE_DATABASE_URL`, the compose address, and returns undefined when nothing answers there. `pnpm test` then runs on a machine with no database, while CI's unit-test job starts the compose Postgres, and under `CI` an unreachable server fails instead of skipping. Skip with `describe.skipIf(serverUrl === undefined)` so the run reports them as skipped; see `.agents/skills/testing/SKILL.md` on tests that pass by doing nothing. Each run works in a schema of its own, so parallel test files and repeated runs do not see each other's tables. In this project that is a throwaway database per test file, which needs a user with `CREATEDB`, as the compose user has.

**A test that waits until a query is blocked ignores the notify lock.** A commit that runs `NOTIFY` (a job queue's insert does) takes a lock shared by the whole cluster, so under load any such commit looks blocked for a moment. Count only the test database's own waiters in `pg_stat_activity`, leave out those waiting on an `object` lock, and do not cover a notifying commit with a short `lock_timeout`.

Everything that needs no connection is a plain unit test: the pool options, the id ordering check, the error translator, and the startup step with the pool and the migration runner mocked.

**Two transactions meet by waiting for the lock, never by a sleep.** `waitForBlockedQueries` (`@meeplewall/db/testing/vitest`) polls until that many queries wait, by the rule above, and the first transaction commits after it. A statement that takes `skip locked` never waits: run it to its end while the other transaction still holds the row, so one that starts waiting times out.

## A new field of BGG's data

A migration adds the column, but rows stored before it stay empty until BGG is asked again. In the same change:

1. Fill the column where the answer is stored (`game-input.ts`, or the items `collection-sync-service.ts` writes).
2. Raise `GAME_DATA_VERSION` for a game's field, `COLLECTION_DATA_VERSION` for a collection item's (`packages/collection-sync/src/games/data-version.ts`). The sync worker then refetches older games in the background, last in the queue (about 20 games every 2 seconds when it is idle), and an older collection syncs at its next visit.
3. Read the column as nullable until every row has it.

A migration that only reshapes stored data needs no raise. Deploy the sync worker first, as always, since it applies the migration.
