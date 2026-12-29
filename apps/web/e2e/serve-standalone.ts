// Serves the standalone build as apps/web/Dockerfile does: public/ and .next/static copied beside
// server.js, which then serves them itself, with the environment this script was given. Usage:
//
//   node e2e/serve-standalone.ts seeded <database url> <removed username> <marked game id> <unsynced username>
//   node e2e/serve-standalone.ts unreachable <port>
//   node e2e/serve-standalone.ts reporting <port> <ingest port>
//
// `seeded` creates the server's database on the compose Postgres, migrated and seeded, with one
// username on the removal list, one game id marked as one BGG does not know, and one user stored
// with no collection, and drops it when the server stops. `unreachable` listens on the
// port of the server's database address and drops every connection, so each read fails as in an
// outage. `reporting` does the same and also runs the stub Sentry ingest on the ingest port, which
// the server's DSN names. Each refuses to start a build that carries any other Sentry DSN, or that
// inlined the Sentry DSN or Umami's tracker, even as an empty value.
// `playwright.config.ts` passes the arguments and the matching environment. Every server runs
// with `outside-fetch-stub.ts` loaded first, which answers siteverify locally and sends nothing
// off this machine.
import { type ChildProcess, spawn } from "node:child_process";
import { cpSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GAME_MARK_MAX_AGE_SECONDS } from "@meeplewall/collection-sync/freshness";
import {
  closeDatabase,
  createDatabase,
  type Database,
} from "@meeplewall/db/database";
import { seedDatabase } from "@meeplewall/db/dev/seed";
import { migrateDatabase } from "@meeplewall/db/migrate";
import { blockUsername } from "@meeplewall/db/repositories/blocked-usernames";
import { recordGameMarks } from "@meeplewall/db/repositories/not-found-games";
import { ensureUser } from "@meeplewall/db/repositories/users";
import { COMPOSE_DATABASE_URL } from "@meeplewall/db/testing";
import { startSentryIngestStub } from "@meeplewall/error-report/testing/ingest-stub";

const appDirectory = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outsideFetchStub = pathToFileURL(
  path.join(appDirectory, "e2e", "outside-fetch-stub.ts")
).href;
const standaloneDirectory = path.join(
  appDirectory,
  ".next",
  "standalone",
  "apps",
  "web"
);

const builtServerDirectory = path.join(standaloneDirectory, ".next", "server");
const builtStaticDirectory = path.join(standaloneDirectory, ".next", "static");

/** Undoes something the server was started against, once it stops. */
type Release = () => Promise<void>;

// Filled as each thing is made, so a stop at any point undoes what exists, in reverse order.
const releases: Release[] = [];

function openDatabase(connectionString: string): Database {
  const database = createDatabase({ connectionString });
  // A dropped idle connection would otherwise crash this script.
  database.$client.on("error", (error) => {
    console.error(`Idle e2e database connection failed: ${error.message}`);
  });

  return database;
}

async function runOnServer(statement: string): Promise<void> {
  const server = openDatabase(COMPOSE_DATABASE_URL);
  try {
    await server.$client.query(statement);
  } finally {
    await closeDatabase(server);
  }
}

async function seedDatabaseAt({
  databaseUrl,
  removedUsername,
  markedGameId,
  unsyncedUsername,
}: {
  databaseUrl: string;
  removedUsername: string;
  markedGameId: number;
  unsyncedUsername: string;
}): Promise<void> {
  const name = new URL(databaseUrl).pathname.slice(1);
  try {
    await runOnServer(`create database "${name}"`);
  } catch (error) {
    throw new Error(
      "The e2e suite needs the compose Postgres on localhost:5433: docker compose up -d --wait postgres",
      { cause: error }
    );
  }
  releases.push(() =>
    runOnServer(`drop database if exists "${name}" with (force)`)
  );

  const database = openDatabase(databaseUrl);
  try {
    await migrateDatabase(database);
    await seedDatabase(database);
    await blockUsername(database, { username: removedUsername });
    await recordGameMarks(database, {
      lifetimes: GAME_MARK_MAX_AGE_SECONDS,
      marks: [{ bggId: markedGameId, kind: "unknown" }],
    });
    await ensureUser(database, { username: unsyncedUsername });
  } finally {
    await closeDatabase(database);
  }
}

/** Listens on `port` and closes each connection as it arrives, as a database that is down. */
async function dropConnectionsOn(port: number): Promise<void> {
  const server = createServer((socket) => {
    socket.destroy();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "localhost", resolve);
  });
  releases.push(async () => {
    server.close();
  });
}

function requireArgument(index: number): string {
  const value = process.argv[index];
  if (value === undefined || value === "") {
    throw new Error(`Missing argument ${index - 1}; see the usage above`);
  }

  return value;
}

/**
 * Makes what the server of `mode` runs against, and returns the Sentry DSNs it may carry: the stub
 * ingest's for `reporting`, none for the others.
 */
async function prepare(mode: string): Promise<string[]> {
  if (mode === "seeded") {
    await seedDatabaseAt({
      databaseUrl: requireArgument(3),
      removedUsername: requireArgument(4),
      markedGameId: Number(requireArgument(5)),
      unsyncedUsername: requireArgument(6),
    });
    return [];
  }
  if (mode === "unreachable") {
    await dropConnectionsOn(Number(requireArgument(3)));
    return [];
  }
  if (mode === "reporting") {
    await dropConnectionsOn(Number(requireArgument(3)));
    const ingest = await startSentryIngestStub({
      port: Number(requireArgument(4)),
    });
    releases.push(ingest.close);
    return [ingest.dsn];
  }

  throw new Error(
    `Expected "seeded", "unreachable" or "reporting", got ${JSON.stringify(mode)}`
  );
}

/** A DSN as the SDK reads one: `<scheme>://<key>@<host>/<project id>`, maybe a path before the id. */
const DSN_PATTERN =
  /\b[a-z][a-z0-9+.-]*:\/\/\w+(?::\w*)?@[\w.:[\]-]+\/(?:[\w.-]+\/)*\d+\b/gi;

/**
 * Refuses to serve a build that carries a Sentry DSN other than `allowed`. Next inlines
 * `NEXT_PUBLIC_SENTRY_DSN` into the server and the browser bundles when the build was given one,
 * and a value inlined wins over the empty one `serverEnvironment` sets, so a build made with a real
 * DSN in the shell would send the suite's errors to Sentry.
 */
function refuseForeignDsns(allowed: readonly string[]): void {
  for (const directory of [builtServerDirectory, builtStaticDirectory]) {
    for (const entry of readdirSync(directory, { recursive: true })) {
      const file = path.join(directory, String(entry));
      if (!file.endsWith(".js")) {
        continue;
      }
      for (const match of readFileSync(file, "utf8").matchAll(DSN_PATTERN)) {
        if (!allowed.includes(match[0])) {
          throw new Error(
            `The build carries a Sentry DSN the e2e suite does not use, in ${path.relative(appDirectory, file)}. Build again without NEXT_PUBLIC_SENTRY_DSN.`
          );
        }
      }
    }
  }
}

/** Whether some `.js` file under `directory` holds `text`. */
function anyBuiltFileHolds({
  directory,
  text,
}: {
  directory: string;
  text: string;
}): boolean {
  for (const entry of readdirSync(directory, { recursive: true })) {
    const file = path.join(directory, String(entry));
    if (file.endsWith(".js") && readFileSync(file, "utf8").includes(text)) {
      return true;
    }
  }

  return false;
}

/**
 * Refuses to serve a build that inlined `variable` into the files under `directories`. Next
 * replaces a `NEXT_PUBLIC_*` read the build was given a value for, even an empty one, with that
 * value, which wins over what `serverEnvironment` sets and what a test hands a page through
 * `globalThis.process`. A build given none keeps the variable's name in each place it is read,
 * read at runtime, which is how the suites hand a server or a page its stub.
 */
function refuseInlined({
  variable,
  directories,
  consequence,
}: {
  variable: string;
  directories: readonly string[];
  /** What an inlined value would do to the suite, for the error. */
  consequence: string;
}): void {
  for (const directory of directories) {
    if (!anyBuiltFileHolds({ directory, text: variable })) {
      throw new Error(
        `The build inlined ${variable} into ${path.relative(appDirectory, directory)}: ${consequence} Build again with it unset, not empty: Next inlines an empty value too, as from a .env.local copied from .env.example with it uncommented.`
      );
    }
  }
}

/**
 * Refuses a build that inlined Umami's or Sentry's public variables. With Umami's, every page
 * would load that tracker and count the suite's views; with Sentry's DSN, even an empty one, the
 * reporting server and the browser suites could not be handed the stub ingest's.
 */
function refuseInlinedMeasurement(): void {
  refuseInlined({
    variable: "NEXT_PUBLIC_UMAMI_SCRIPT_URL",
    directories: [builtStaticDirectory],
    consequence:
      "the page views suite could not hand a page its stub tracker, and a real one would count the suite's views.",
  });
  refuseInlined({
    variable: "NEXT_PUBLIC_SENTRY_DSN",
    directories: [builtServerDirectory, builtStaticDirectory],
    consequence:
      "the error report suites could not point the server or the browser at the stub ingest.",
  });
}

/** The running server, and its exit code once it exits (1 when a signal ended it). */
let server: { child: ChildProcess; exitCode: Promise<number> } | undefined;
let isStopping = false;

/**
 * On a stop signal, a failed start or the server's own exit: stops the server if it runs, undoes
 * what was made for it, and exits with the server's code, or `fallbackCode` when none ran.
 */
async function stop(fallbackCode: number): Promise<void> {
  if (isStopping) {
    return;
  }
  isStopping = true;
  let code = fallbackCode;
  if (server !== undefined) {
    server.child.kill("SIGTERM");
    code = await server.exitCode;
  }
  for (const release of releases.reverse()) {
    try {
      await release();
    } catch (error) {
      console.error("Undoing what the e2e server ran against failed", error);
      code = 1;
    }
  }
  process.exit(code);
}

function handleSignal(): void {
  void stop(0);
}

process.on("SIGTERM", handleSignal);
process.on("SIGINT", handleSignal);

cpSync(
  path.join(appDirectory, "public"),
  path.join(standaloneDirectory, "public"),
  { recursive: true }
);
cpSync(
  path.join(appDirectory, ".next", "static"),
  path.join(standaloneDirectory, ".next", "static"),
  { recursive: true }
);

try {
  refuseForeignDsns(await prepare(requireArgument(2)));
  refuseInlinedMeasurement();
} catch (error) {
  console.error(error);
  await stop(1);
}

if (!isStopping) {
  const child = spawn(
    process.execPath,
    ["--import", outsideFetchStub, path.join(standaloneDirectory, "server.js")],
    { stdio: "inherit" }
  );
  const exitCode = new Promise<number>((resolve) => {
    child.once("exit", (code) => {
      resolve(code ?? 1);
    });
  });
  server = { child, exitCode };
  void exitCode.then(stop);
}
