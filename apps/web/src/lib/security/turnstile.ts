import { z } from "zod";
import { isDeployed, siteUrl, turnstileSecretKey } from "@/lib/config/env";
import { logError } from "@/lib/errors/logger";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** How long a start request waits for siteverify before answering "unavailable". */
export const SITEVERIFY_DEADLINE_MILLISECONDS = 5000;

/** Turnstile tokens are at most this long; anything longer is not one. */
export const MAX_TOKEN_LENGTH = 2048;

/**
 * Cloudflare's published test secrets. They accept only the dummy token of a test site key, and
 * their answers carry hostname `example.com` and no action, so neither is checked under them. A
 * deployed site refuses them outright: with the always-pass one it would have no bot check.
 */
const TEST_SECRETS: ReadonlySet<string> = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA",
]);

/** The error codes that mean the fault is ours or Cloudflare's, not the visitor's. */
const UNAVAILABLE_ERROR_CODES: ReadonlySet<string> = new Set([
  "missing-input-secret",
  "invalid-input-secret",
  "internal-error",
]);

const siteverifySchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
  "error-codes": z.array(z.string()).default([]),
});

/** The actions a token may be issued for. */
export type TurnstileAction = "sync" | "refresh" | "game";

/**
 * What checking a token found. `failed` is the visitor's: no token, a bad, used or expired one, or
 * one for another action or site. `unavailable` is Cloudflare's or ours: siteverify timed out,
 * could not be reached, answered an error, or rejected the secret.
 */
export type TurnstileVerdict = "verified" | "failed" | "unavailable";

/**
 * Checks a Turnstile token with siteverify, given every setting as an argument.
 * `deployedHostname` is the site's hostname when it is deployed (`isDeployed`): the token must
 * carry it, and a test secret is refused. Null, for a local or CI site, skips both.
 */
export async function verifyTurnstileTokenWith({
  token,
  action,
  remoteIp,
  secret,
  deployedHostname,
}: {
  token: string;
  action: TurnstileAction;
  remoteIp: string | null;
  secret: string;
  deployedHostname: string | null;
}): Promise<TurnstileVerdict> {
  if (deployedHostname !== null && TEST_SECRETS.has(secret)) {
    logError({
      message:
        "TURNSTILE_SECRET_KEY is a Cloudflare test secret on a deployed site",
      error: "refusing every token until the real secret is set",
    });
    return "unavailable";
  }
  if (token === "" || token.length > MAX_TOKEN_LENGTH) {
    return "failed";
  }

  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp !== null) {
    body.set("remoteip", remoteIp);
  }

  // A timer rather than `AbortSignal.timeout`, so the deadline covers reading the body too.
  const deadline = new AbortController();
  const timer = setTimeout(() => {
    deadline.abort(new Error("siteverify timed out"));
  }, SITEVERIFY_DEADLINE_MILLISECONDS);
  let parsed: z.infer<typeof siteverifySchema>;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body,
      signal: deadline.signal,
    });
    if (!response.ok) {
      throw new Error(`siteverify answered ${response.status}`);
    }
    parsed = siteverifySchema.parse(await response.json());
  } catch (error) {
    logError({ message: "Turnstile siteverify failed", error });
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }

  return judge({ result: parsed, action, secret, deployedHostname });
}

function judge({
  result,
  action,
  secret,
  deployedHostname,
}: {
  result: z.infer<typeof siteverifySchema>;
  action: TurnstileAction;
  secret: string;
  deployedHostname: string | null;
}): TurnstileVerdict {
  if (!result.success) {
    const ours = result["error-codes"].filter((code) =>
      UNAVAILABLE_ERROR_CODES.has(code)
    );
    if (ours.length > 0) {
      logError({
        message: "Turnstile siteverify refused the request",
        error: ours.join(", "),
      });
      return "unavailable";
    }
    return "failed";
  }
  if (TEST_SECRETS.has(secret)) {
    return "verified";
  }
  if (result.action !== action) {
    return "failed";
  }
  if (deployedHostname !== null && result.hostname !== deployedHostname) {
    return "failed";
  }
  return "verified";
}

/**
 * Checks a visitor's Turnstile token for `action` with Cloudflare's siteverify, passing the
 * visitor's IP. Checks the token's hostname against `SITE_URL` on a deployed site (`isDeployed`). Never throws.
 * Server-only: reads `TURNSTILE_SECRET_KEY`.
 */
export function verifyTurnstileToken({
  token,
  action,
  remoteIp,
}: {
  token: string;
  action: TurnstileAction;
  remoteIp: string | null;
}): Promise<TurnstileVerdict> {
  return verifyTurnstileTokenWith({
    token,
    action,
    remoteIp,
    secret: turnstileSecretKey(),
    deployedHostname: siteHostnameWhenDeployed(),
  });
}

function siteHostnameWhenDeployed(): string | null {
  if (!isDeployed()) {
    return null;
  }
  return siteUrl().hostname;
}
