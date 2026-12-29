// Loaded into the e2e suite's standalone servers with `node --import`, before Next: answers the
// server's Turnstile siteverify calls here, as Cloudflare's always-pass test secret would, and
// refuses every other request off this machine that goes through the global `fetch`, so the
// suite never calls an outside service. It covers `fetch` only: a request through `node:http` or
// `node:https` would get past it. Sentry's transport sends that way, so each server's DSN is set
// by `serverEnvironment`: empty, or the stub ingest on this machine.
// The tokens are the ones `fixtures.ts` names for the tests; this file stands alone, since Node
// loads it before anything else and resolves no extensionless import.

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare's dummy token, which a test site key hands out and the test secret accepts. */
const PASSING_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

/** A token siteverify is made to fail to answer for, as when Cloudflare cannot be reached. */
const UNREACHABLE_TOKEN = "e2e-siteverify-unreachable";

const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
]);

const realFetch = globalThis.fetch;

function urlOf(input: string | URL | Request): URL {
  if (input instanceof URL) {
    return input;
  }
  if (typeof input === "string") {
    return new URL(input);
  }

  return new URL(input.url);
}

/**
 * What siteverify answers under the always-pass test secret: success for the dummy token, a
 * refusal for any other, and no answer at all for `UNREACHABLE_TOKEN`.
 */
async function answerSiteverify(
  init: RequestInit | undefined
): Promise<Response> {
  const form = new URLSearchParams(await new Response(init?.body).text());
  const token = form.get("response");
  if (token === UNREACHABLE_TOKEN) {
    throw new TypeError("fetch failed: siteverify is unreachable in this test");
  }
  if (token === PASSING_TOKEN) {
    return Response.json({
      success: true,
      hostname: "example.com",
      "error-codes": [],
    });
  }

  return Response.json({
    success: false,
    "error-codes": ["invalid-input-response"],
  });
}

globalThis.fetch = async (input, init) => {
  const url = urlOf(input);
  if (LOCAL_HOSTNAMES.has(url.hostname)) {
    return realFetch(input, init);
  }
  if (url.href === SITEVERIFY_URL) {
    return answerSiteverify(init);
  }

  throw new TypeError(
    `fetch failed: the e2e server sends nothing off this machine (${url.origin})`
  );
};
