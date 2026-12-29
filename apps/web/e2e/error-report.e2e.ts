import { expect, test } from "@playwright/test";
import { z } from "zod";
import {
  PASSING_TURNSTILE_TOKEN,
  REPORTING_ORIGIN,
  SEED_USERNAME,
  SENTRY_INGEST_ORIGIN,
  STUB_SENTRY_DSN,
  UNREACHABLE_ORIGIN,
} from "./fixtures";

// Error reporting against the standalone build. The reporting server's DSN names the stub Sentry
// ingest the server script runs, and its database drops every connection, so a sync's start fails
// as in an outage. Everything that leaves the server is read back from the stub and searched for
// the visitor: their IP, cookie, query, headers, body and username. Nothing calls Sentry.

const IP_ADDRESS = "203.0.113.7";
const COOKIE_VALUE = "e2e-cookie-value";
const HEADER_VALUE = "e2e-header-value";

/** The headers of a visitor's request, each one something the report must not carry. */
const VISITOR_HEADERS = {
  cookie: `meeplewall-split=${COOKIE_VALUE}`,
  "x-forwarded-for": IP_ADDRESS,
  "cf-connecting-ip": IP_ADDRESS,
  "x-e2e-header": HEADER_VALUE,
  referer: `${REPORTING_ORIGIN}/u/${SEED_USERNAME}`,
};

const receivedSchema = z.array(
  z.object({
    path: z.string(),
    headers: z.record(z.string(), z.unknown()),
    text: z.string(),
  })
);

type Received = z.infer<typeof receivedSchema>;

async function receivedEnvelopes(): Promise<Received> {
  const response = await fetch(`${SENTRY_INGEST_ORIGIN}/received`);

  return receivedSchema.parse(await response.json());
}

/** The envelopes that arrive after the first `count`, once at least `atLeast` of them have. */
async function envelopesAfter({
  count,
  atLeast,
}: {
  count: number;
  atLeast: number;
}): Promise<Received> {
  await expect
    .poll(async () => (await receivedEnvelopes()).length - count, {
      timeout: 10_000,
    })
    .toBeGreaterThanOrEqual(atLeast);

  return (await receivedEnvelopes()).slice(count);
}

// Stack frames carry the source lines around each call, the server's built code; never request
// data, and long minified lines could hold any word, so they are left out of the search.
const SOURCE_CONTEXT_KEYS = new Set([
  "pre_context",
  "context_line",
  "post_context",
]);

/** An envelope's text, line by line, with the source lines of stack frames left out. */
function searchableTextOf(envelope: Received[number]): string {
  return envelope.text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) =>
      JSON.stringify(JSON.parse(line), (key, value: unknown) =>
        SOURCE_CONTEXT_KEYS.has(key) ? undefined : value
      )
    )
    .join("\n");
}

function expectNothingOfTheVisitor(text: string): void {
  expect(text).not.toContain(SEED_USERNAME);
  expect(text).not.toContain(IP_ADDRESS);
  expect(text).not.toContain(COOKIE_VALUE);
  expect(text).not.toContain(HEADER_VALUE);
  expect(text).not.toContain(PASSING_TURNSTILE_TOKEN);
  expect(text).not.toContain("ip_address");
  expect(text).not.toMatch(/params: (?!\[Filtered\])/);
}

test.describe("the server reporting to the stub Sentry ingest", () => {
  test("reports a route that throws, scrubbed of the visitor", async ({
    request,
  }) => {
    const count = (await receivedEnvelopes()).length;

    const response = await request.post(
      `${REPORTING_ORIGIN}/api/sync/${SEED_USERNAME}?username=${SEED_USERNAME}`,
      {
        headers: VISITOR_HEADERS,
        data: { token: PASSING_TURNSTILE_TOKEN },
      }
    );
    expect(response.status()).toBe(500);

    // One from the route's logError, one from onRequestError for what it threw.
    const envelopes = await envelopesAfter({ count, atLeast: 2 });
    const texts = envelopes.map(searchableTextOf);
    expect(texts.some((text) => text.includes('"logMessage"'))).toBe(true);
    expect(
      texts.some((text) =>
        text.includes('"transaction":"POST /api/sync/[uId]"')
      )
    ).toBe(true);
    for (const envelope of envelopes) {
      expect(envelope.path).toMatch(/^\/api\/1\/envelope\//);
      expectNothingOfTheVisitor(searchableTextOf(envelope));
      expect(searchableTextOf(envelope)).not.toContain("x-e2e-header");
    }
  });

  test("forwards a browser envelope through the tunnel with none of the visitor's headers", async ({
    request,
  }) => {
    const count = (await receivedEnvelopes()).length;
    const body = [
      JSON.stringify({ dsn: STUB_SENTRY_DSN, event_id: "e2e0".repeat(8) }),
      JSON.stringify({ type: "event" }),
      JSON.stringify({ message: "Browser error", platform: "javascript" }),
    ].join("\n");

    const response = await request.post(`${REPORTING_ORIGIN}/monitoring`, {
      headers: { ...VISITOR_HEADERS, "content-type": "text/plain" },
      data: body,
    });
    expect(response.status()).toBe(200);

    const [envelope] = await envelopesAfter({ count, atLeast: 1 });
    expect(envelope?.text).toBe(body);
    const sentHeaders = JSON.stringify(envelope?.headers);
    expect(sentHeaders).not.toContain(IP_ADDRESS);
    expect(sentHeaders).not.toContain(SEED_USERNAME);
    expect(sentHeaders).not.toContain(COOKIE_VALUE);
    expect(sentHeaders).not.toContain(HEADER_VALUE);
  });
});

test.describe("a server built and started with no DSN", () => {
  test("serves no tunnel, Sentry never started", async ({ request }) => {
    const response = await request.post(`${UNREACHABLE_ORIGIN}/monitoring`, {
      headers: { "content-type": "text/plain" },
      data: JSON.stringify({ dsn: STUB_SENTRY_DSN }),
    });

    expect(response.status()).toBe(404);
  });
});
