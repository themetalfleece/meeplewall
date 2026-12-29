import type { BrowserContext } from "@playwright/test";

// What the standalone servers of the e2e suite are given, shared by `playwright.config.ts` and the
// tests. Every value is a local test value: no secret, and no key that a deployed site accepts.

/** The server with a seeded scratch database. Kept clear of the dev server's 3000. */
export const SEEDED_PORT = 3210;

/** The server whose database drops every connection, for the outage answers. */
export const UNREACHABLE_PORT = 3211;

/** Where the server script listens as that dropping database. */
export const UNREACHABLE_DATABASE_PORT = 3212;

/** The server that reports errors to the stub Sentry ingest, its database dropping every connection. */
export const REPORTING_PORT = 3213;

/** Where the server script listens as the reporting server's dropping database. */
export const REPORTING_DATABASE_PORT = 3214;

/** Where the server script runs the stub Sentry ingest (`@meeplewall/error-report/testing/ingest-stub`). */
export const SENTRY_INGEST_PORT = 3215;

export const SEEDED_ORIGIN = `http://localhost:${SEEDED_PORT}`;

export const UNREACHABLE_ORIGIN = `http://localhost:${UNREACHABLE_PORT}`;

export const REPORTING_ORIGIN = `http://localhost:${REPORTING_PORT}`;

export const SENTRY_INGEST_ORIGIN = `http://localhost:${SENTRY_INGEST_PORT}`;

/** The reporting server's DSN: the stub ingest, project 1, under the stub's key. */
export const STUB_SENTRY_DSN = `http://e2epublickey@localhost:${SENTRY_INGEST_PORT}/1`;

/** The collection the development seed stores in full (`@meeplewall/db/dev/seed`). */
export const SEED_USERNAME = "seed-user";

/** A game the seed stores and the seeded collection holds, by id and by its canonical slug. */
export const SEED_GAME = { bggId: 13, slug: "catan" };

/** A username the server script puts on the removal list, which nothing else records without BGG. */
export const REMOVED_USERNAME = "removed-user";

/** A username BGG could never hold, typed as an email address, which the proxy reads no further. */
export const MALFORMED_USERNAME = "someone@example.com";

/** A well-formed game id the seed does not store, which the server script marks as unknown to BGG. */
export const MARKED_GAME_ID = 99_999_999;

/** A well-formed game id the seed neither stores nor marks, whose page waits for its fetch. */
export const WAITING_GAME_ID = 99_999_998;

/** A user the server script stores with no collection, as before a first sync stores one. */
export const UNSYNCED_USERNAME = "unsynced-user";

/**
 * Cloudflare's dummy Turnstile token, which a test site key hands out and the always-pass test
 * secret accepts. `outside-fetch-stub.ts` answers the server's siteverify for it as Cloudflare
 * would, and names the same token.
 */
export const PASSING_TURNSTILE_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

/** A token siteverify refuses, as for a visitor who failed the check. */
export const REFUSED_TURNSTILE_TOKEN = "e2e-siteverify-refused";

/** A token siteverify never answers for, as when Cloudflare cannot be reached; the stub names it too. */
export const UNREACHABLE_TURNSTILE_TOKEN = "e2e-siteverify-unreachable";

/** Where the servers say processed images are served from: the compose minio's bucket. */
export const STORAGE_PUBLIC_BASE_URL = "http://localhost:9000/meeplewall";

/** The bearer secret the workers send the revalidate route, a local test value. */
export const INTERNAL_REVALIDATE_SECRET =
  "e2e-revalidate-secret-of-at-least-32-chars";

/** Cloudflare's published Turnstile secret that accepts every test token, as in `.env.example`. */
const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

/**
 * Every variable `src/lib/config/env.ts` reads, for one standalone server. Playwright merges these over
 * the shell's environment, so a variable set there cannot point the suite at another database or
 * service.
 */
export function serverEnvironment({
  port,
  databaseUrl,
  sentryDsn,
}: {
  port: number;
  databaseUrl: string;
  /** The stub ingest's DSN for the reporting server; every other server reports nothing. */
  sentryDsn?: string;
}): Record<string, string> {
  return {
    PORT: String(port),
    HOSTNAME: "localhost",
    NEXT_TELEMETRY_DISABLED: "1",
    SITE_URL: `http://localhost:${port}`,
    DATABASE_URL: databaseUrl,
    STORAGE_PUBLIC_BASE_URL,
    INTERNAL_REVALIDATE_SECRET,
    LOG_LEVEL: "warn",
    TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET_KEY,
    IP_HASH_SECRET: "e2e-ip-hash-secret-of-at-least-32-chars",
    // Read at runtime, since the build was given none: `serve-standalone.ts` refuses a build that
    // inlined the DSN, even an empty one, which Next would put over this value. Empty turns
    // reporting off, so a DSN in the shell never reaches Sentry from a test.
    NEXT_PUBLIC_SENTRY_DSN: sentryDsn ?? "",
    // Empty, so the server renders no tracker on a page it renders per request, and logs page
    // views as off, whatever the shell holds. A value inlined at build would win over these, in
    // the prerendered pages and the browser alike, so `serve-standalone.ts` refuses such a build.
    // The page views suite hands a page the stub's tracker in the browser (`page-views.e2e.ts`).
    NEXT_PUBLIC_UMAMI_SCRIPT_URL: "",
    NEXT_PUBLIC_UMAMI_WEBSITE_ID: "",
  };
}

/**
 * Aborts every request `context` makes off this machine, such as the Turnstile script a page
 * loads when it asks for a token, so the suite never calls an outside service.
 */
export async function blockOutsideRequests(
  context: BrowserContext
): Promise<void> {
  await context.route(
    (url) => url.hostname !== "localhost",
    (route) => route.abort()
  );
}
