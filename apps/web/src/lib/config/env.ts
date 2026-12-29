import { isSentryDsn } from "@meeplewall/error-report/dsn";
import { z } from "zod";
import { isProductionBuild, isUndeployableHostname } from "./env.client";

// Server code's env module. With `./env.client`, which holds the values client code may read, it
// is the only reader of process.env. Each accessor resolves its variable on first use, so a
// missing one fails where it is needed, naming it. Every variable is documented in
// apps/web/.env.example. None has a default except the public Turnstile site key in
// `./env.client`, whose default is Cloudflare's published test key for a build that is not
// deployed (`isDeployed`), so a dev or CI build needs no Cloudflare account; a deployed build
// without it fails (`checkBuildEnvironment`). The Sentry variables are optional: without them
// error reporting is off and no source map is uploaded. So are Umami's two, given both or neither:
// without them no tracker loads and no page view is counted.

const httpUrlSchema = z.url({ protocol: /^https?$/ });

const variableSchemas = {
  SITE_URL: httpUrlSchema,
  DATABASE_URL: z.string().min(1),
  STORAGE_PUBLIC_BASE_URL: httpUrlSchema,
  INTERNAL_REVALIDATE_SECRET: z
    .string()
    .min(32, "must be at least 32 characters"),
  LOG_LEVEL: z.enum(["info", "warn", "error"]),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  IP_HASH_SECRET: z.string().min(32, "must be at least 32 characters"),
};

type VariableName = keyof typeof variableSchemas;

type Environment = Record<string, string | undefined>;

/**
 * Parses one variable out of `environment`.
 *
 * @throws Error naming the variable and the problem, never its value.
 */
export function readVariable({
  name,
  environment,
}: {
  name: VariableName;
  environment: Environment;
}): string {
  const value = environment[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is not set. See apps/web/.env.example.`);
  }

  const result = variableSchemas[name].safeParse(value);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => issue.message)
      .join("; ");
    throw new Error(`${name} is invalid: ${problems}`);
  }

  return result.data;
}

function fromProcess(name: VariableName): string {
  return readVariable({ name, environment: process.env });
}

/** The public origin of the site, for `metadataBase` and absolute links. */
export function siteUrl(): URL {
  return new URL(fromProcess("SITE_URL"));
}

export function databaseUrl(): string {
  return fromProcess("DATABASE_URL");
}

/** Where processed images are served from, without a trailing key. */
export function storagePublicBaseUrl(): string {
  return fromProcess("STORAGE_PUBLIC_BASE_URL");
}

/** Server-only: the secret the sync worker and the image processor send to the revalidate route. */
export function internalRevalidateSecret(): string {
  return fromProcess("INTERNAL_REVALIDATE_SECRET");
}

/** The least severe log level written: info, warn or error. */
export function logLevel(): string {
  return fromProcess("LOG_LEVEL");
}

/** Server-only: the Turnstile secret that `POST /siteverify` checks tokens with. */
export function turnstileSecretKey(): string {
  return fromProcess("TURNSTILE_SECRET_KEY");
}

/** Server-only: the HMAC key client IPs are hashed with before anything stores them. */
export function ipHashSecret(): string {
  return fromProcess("IP_HASH_SECRET");
}

/**
 * Server-only: whether this is a production build serving a public site, not one run on this
 * machine or in CI. A local or CI site has no Cloudflare in front, so the checks that rely on
 * Cloudflare (the client IP from `CF-Connecting-IP`, the token's hostname, a real Turnstile secret)
 * relax there.
 */
export function isDeployed(): boolean {
  return isProductionBuild() && !isUndeployableHostname(siteUrl().hostname);
}

/**
 * Checks, when `next build` loads its config, what the build inlines: a production build of a
 * deployed site (`SITE_URL` neither loopback nor under `.invalid`) must be given
 * `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, since the test-key fallback is only for local and CI builds,
 * a `NEXT_PUBLIC_SENTRY_DSN`, which is optional, must be a DSN when it is set, and Umami's
 * `NEXT_PUBLIC_UMAMI_SCRIPT_URL` and `NEXT_PUBLIC_UMAMI_WEBSITE_ID` are given both or neither
 * (`checkUmamiEnvironment`).
 *
 * @throws Error naming the missing or malformed variable, never its value.
 */
export function checkBuildEnvironment(environment: Environment): void {
  const dsn = environment.NEXT_PUBLIC_SENTRY_DSN;
  if (dsn !== undefined && dsn !== "" && !isSentryDsn(dsn)) {
    throw new Error(
      "NEXT_PUBLIC_SENTRY_DSN is invalid: expected https://<public key>@<host>/<project id>. See apps/web/.env.example."
    );
  }
  checkUmamiEnvironment(environment);
  if (environment.NODE_ENV !== "production") {
    return;
  }
  const site = new URL(readVariable({ name: "SITE_URL", environment }));
  if (isUndeployableHostname(site.hostname)) {
    return;
  }
  const siteKey = environment.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (siteKey === undefined || siteKey === "") {
    throw new Error(
      `NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set, and SITE_URL ${site.origin} is a deployed site: only a local or .invalid build falls back to the test key. See apps/web/.env.example.`
    );
  }
}

// Umami names each website by a UUID.
const umamiWebsiteIdSchema = z.uuid();

function isSet(value: string | undefined): value is string {
  return value !== undefined && value !== "";
}

/**
 * Checks Umami's two build variables: both or neither, the tracker's address an http or https
 * URL and the website id a UUID. Neither leaves page views off.
 *
 * @throws Error naming the missing or malformed variable, never its value.
 */
function checkUmamiEnvironment(environment: Environment): void {
  const scriptUrl = environment.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const websiteId = environment.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  if (!isSet(scriptUrl) && !isSet(websiteId)) {
    return;
  }
  if (!isSet(scriptUrl)) {
    throw new Error(
      "NEXT_PUBLIC_UMAMI_SCRIPT_URL is not set, and the build was given NEXT_PUBLIC_UMAMI_WEBSITE_ID: give both or neither. See apps/web/.env.example."
    );
  }
  if (!isSet(websiteId)) {
    throw new Error(
      "NEXT_PUBLIC_UMAMI_WEBSITE_ID is not set, and the build was given NEXT_PUBLIC_UMAMI_SCRIPT_URL: give both or neither. See apps/web/.env.example."
    );
  }
  if (!httpUrlSchema.safeParse(scriptUrl).success) {
    throw new Error(
      "NEXT_PUBLIC_UMAMI_SCRIPT_URL is invalid: expected the http or https address of Umami's script.js. See apps/web/.env.example."
    );
  }
  if (!umamiWebsiteIdSchema.safeParse(websiteId).success) {
    throw new Error(
      "NEXT_PUBLIC_UMAMI_WEBSITE_ID is invalid: expected the website's UUID from Umami's settings. See apps/web/.env.example."
    );
  }
}

// Next allows only these characters in a deployment id.
const DEPLOYMENT_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * The build's deployment id, the optional `GIT_COMMIT_SHA` build arg, for `next.config.ts`'s
 * `deploymentId`: Next then adds `?dpl=<id>` to every static asset URL and reloads a page whose
 * build no longer matches the server's. Undefined when the build was given none.
 *
 * @throws Error naming the variable when it holds a character Next refuses in an id.
 */
export function deploymentIdFrom(environment: Environment): string | undefined {
  const value = environment.GIT_COMMIT_SHA;
  if (value === undefined || value === "") {
    return undefined;
  }
  if (!DEPLOYMENT_ID_PATTERN.test(value)) {
    throw new Error(
      "GIT_COMMIT_SHA is invalid: only letters, digits, hyphens and underscores are allowed. See apps/web/.env.example."
    );
  }

  return value;
}

/** What `withSentryConfig` needs to upload a build's source maps to Sentry. */
export interface SentryUpload {
  authToken: string;
  org: string;
  project: string;
}

/**
 * The source map upload for `next.config.ts`: undefined when the build was given no
 * `SENTRY_AUTH_TOKEN`, so nothing is uploaded and Sentry's build steps stay quiet; otherwise the
 * token with `SENTRY_ORG` and `SENTRY_PROJECT`, which a build with the token must also be given.
 *
 * @throws Error naming the missing variable, never the token.
 */
export function sentryUploadFrom(
  environment: Environment
): SentryUpload | undefined {
  const authToken = environment.SENTRY_AUTH_TOKEN;
  if (authToken === undefined || authToken === "") {
    return undefined;
  }
  const org = environment.SENTRY_ORG;
  if (org === undefined || org === "") {
    throw new Error(
      "SENTRY_ORG is not set, and the build was given SENTRY_AUTH_TOKEN to upload source maps. See apps/web/.env.example."
    );
  }
  const project = environment.SENTRY_PROJECT;
  if (project === undefined || project === "") {
    throw new Error(
      "SENTRY_PROJECT is not set, and the build was given SENTRY_AUTH_TOKEN to upload source maps. See apps/web/.env.example."
    );
  }

  return { authToken, org, project };
}
