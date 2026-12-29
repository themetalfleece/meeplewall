// The values client code may read: each is inlined by Next at build time, so reading one in the
// browser bundles nothing of `./env`, which holds the server's variables (`client-boundary.test.ts`
// holds that). `./env` documents every variable.

/**
 * Cloudflare's published Turnstile site key that always passes without showing anything, the
 * fallback for a local or CI build. It yields a dummy token only a test secret accepts.
 */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";

/**
 * The public Turnstile site key, inlined at build time, or `TURNSTILE_TEST_SITE_KEY` when the
 * build was given none, which `checkBuildEnvironment` in `./env` allows only for a build that is
 * not deployed.
 */
export function turnstileSiteKey(): string {
  const value = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (value === undefined || value === "") {
    return TURNSTILE_TEST_SITE_KEY;
  }
  return value;
}

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
]);

/**
 * Whether a site at `hostname` can only be a local or CI one: a loopback host, or one under the
 * reserved `.invalid` top-level domain (RFC 2606), as the gate's `SITE_URL=https://ci.invalid`.
 */
export function isUndeployableHostname(hostname: string): boolean {
  return (
    LOOPBACK_HOSTNAMES.has(hostname) ||
    hostname === "invalid" ||
    hostname.endsWith(".invalid")
  );
}

/**
 * The release Sentry's build step names the build after, inlined into the browser bundle as
 * `_sentryRelease` (`withSentryConfig` adds it to Next's `env`): the commit a build given
 * `GIT_COMMIT_SHA` was made from. Undefined when the build named none.
 */
export function sentryRelease(): string | undefined {
  const value = process.env._sentryRelease;
  if (value === undefined || value === "") {
    return undefined;
  }
  return value;
}

/** Whether this is a production build. Next inlines `NODE_ENV`. */
export function isProductionBuild(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * The web app's Sentry DSN, inlined at build time, or undefined when the build was given none, which
 * leaves error reporting off. `checkBuildEnvironment` in `./env` fails a build given a malformed one.
 */
export function sentryDsn(): string | undefined {
  const value = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (value === undefined || value === "") {
    return undefined;
  }
  return value;
}

/** Where the browser loads Umami's tracker from, and the website it counts views for. */
export interface UmamiConfig {
  scriptUrl: string;
  websiteId: string;
}

/**
 * The Umami tracker the build was given, inlined at build time, or undefined when it was given
 * neither variable, which leaves page views off. Both are needed: `checkBuildEnvironment` in
 * `./env` fails a build given one alone or a malformed one, and a value seen here alone counts
 * as none.
 */
export function umamiConfig(): UmamiConfig | undefined {
  const scriptUrl = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const websiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  if (scriptUrl === undefined || scriptUrl === "") {
    return undefined;
  }
  if (websiteId === undefined || websiteId === "") {
    return undefined;
  }
  return { scriptUrl, websiteId };
}
