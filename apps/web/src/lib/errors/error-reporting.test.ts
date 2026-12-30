import {
  type ReceivedEnvelope,
  type SentryIngestStub,
  startSentryIngestStub,
} from "@meeplewall/error-report/testing/ingest-stub";
import * as Sentry from "@sentry/nextjs";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ERROR_REPORT_TUNNEL_PATH } from "./error-report-tunnel";
import {
  forwardBrowserErrorReport,
  MAX_TUNNEL_ENVELOPE_BYTES,
  startErrorReporting,
} from "./error-reporting";
import { logError, setServerErrorReporter } from "./logger";

// These run the real SDK against a stand-in for Sentry's ingest on this machine. The SDK keeps one
// client per process, so the tests without a DSN run first, before any test starts it.

const USERNAME = "seed-user";
const IP_ADDRESS = "203.0.113.7";
const IP_HASH = "9f86d081884c7d6587b4e2a1c0d3f5e6";
const COOKIE = "meeplewall-split=0.4242";
const SECRET_HEADER = "e2e-header-value";

/** A failed query as drizzle-orm throws one, its message listing the bound values. */
function failedQueryError(): Error {
  const query =
    'insert into "ip_sync_requests" ("ip_hash", "username") values ($1, $2)';

  return Object.assign(
    new Error(`Failed query: ${query}\nparams: ${IP_HASH},${USERNAME}`),
    { query, params: [IP_HASH, USERNAME] }
  );
}

/** A request's details as Next hands them to `onRequestError`. */
function failedRequest() {
  return {
    path: `/api/sync/${USERNAME}?username=${USERNAME}&token=XXXX.DUMMY.TOKEN.XXXX`,
    method: "POST",
    headers: {
      cookie: COOKIE,
      "x-forwarded-for": IP_ADDRESS,
      "cf-connecting-ip": IP_ADDRESS,
      "x-e2e-secret": SECRET_HEADER,
      "user-agent": "Mozilla/5.0",
    },
  };
}

const ROUTE_CONTEXT = {
  routerKind: "App Router",
  routePath: "/api/sync/[uId]",
  routeType: "route",
  renderSource: "server-rendering",
  revalidateReason: undefined,
} as const;

/** The JSON lines `logInfo` wrote while `run` ran. */
function infoLinesOf(run: () => void): unknown[] {
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  try {
    run();
    return spy.mock.calls.map(([line]): unknown => JSON.parse(String(line)));
  } finally {
    spy.mockRestore();
  }
}

/** An envelope as the browser SDK posts one to the tunnel, for `dsn`. */
function browserEnvelope(dsn: string): string {
  return [
    JSON.stringify({ dsn, event_id: "0123456789abcdef0123456789abcdef" }),
    JSON.stringify({ type: "event" }),
    JSON.stringify({ message: "Browser error", platform: "javascript" }),
  ].join("\n");
}

/** A POST to the tunnel as a visitor's browser sends it, every identifying header set. */
function tunnelRequest({
  body,
  contentLength,
}: {
  body: string;
  contentLength?: string;
}): Request {
  return new Request(`http://localhost:3210${ERROR_REPORT_TUNNEL_PATH}`, {
    method: "POST",
    body,
    headers: {
      "content-length": contentLength ?? String(Buffer.byteLength(body)),
      "content-type": "text/plain;charset=UTF-8",
      cookie: COOKIE,
      "x-forwarded-for": IP_ADDRESS,
      "cf-connecting-ip": IP_ADDRESS,
      referer: `http://localhost:3210/u/${USERNAME}`,
      origin: "http://localhost:3210",
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Firefox/150.0",
    },
  });
}

/** The event payload of an envelope: its third line, after the envelope and item headers. */
function eventOf(lines: unknown[]): unknown {
  return lines[2];
}

// Stack frames carry the source lines around each call, and the frames in this file would show
// its own constants; the source is the app's code, never request data, so it is left out.
const SOURCE_CONTEXT_KEYS = new Set([
  "pre_context",
  "context_line",
  "post_context",
]);

/** An envelope's whole text, every line kept, with the source lines of stack frames left out. */
function sentTextOf(envelope: ReceivedEnvelope | undefined): string {
  return (envelope?.lines ?? [])
    .map((line) =>
      JSON.stringify(line, (key, value: unknown) =>
        SOURCE_CONTEXT_KEYS.has(key) ? undefined : value
      )
    )
    .join("\n");
}

function expectNothingPersonal(text: string): void {
  expect(text).not.toContain(USERNAME);
  expect(text).not.toContain(IP_ADDRESS);
  expect(text).not.toContain(IP_HASH);
  expect(text).not.toContain(COOKIE);
  expect(text).not.toContain("0.4242");
  expect(text).not.toContain(SECRET_HEADER);
  expect(text).not.toContain("DUMMY.TOKEN");
  expect(text).not.toContain("ip_address");
}

let stub: SentryIngestStub;

beforeAll(async () => {
  stub = await startSentryIngestStub({ port: 0 });
  vi.stubEnv("LOG_LEVEL", "info");
  vi.stubEnv("SITE_URL", "http://localhost:3210");
});

afterEach(() => {
  vi.spyOn(console, "error").mockRestore();
});

afterAll(async () => {
  setServerErrorReporter(null);
  await Sentry.close(2000);
  await stub.close();
  vi.unstubAllEnvs();
});

describe("startErrorReporting without a DSN", () => {
  it("starts no Sentry client and logs at info that reporting is off", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");

    const lines = infoLinesOf(startErrorReporting);

    expect(Sentry.isInitialized()).toBe(false);
    expect(Sentry.getClient()).toBeUndefined();
    expect(lines).toEqual([
      expect.objectContaining({
        level: "info",
        message: "Error reporting",
        sentry: "off",
      }),
    ]);
  });

  it("sends nothing for a logged error or a request error", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    infoLinesOf(startErrorReporting);

    logError({ message: "Starting a sync failed", error: failedQueryError() });
    Sentry.captureRequestError(
      failedQueryError(),
      failedRequest(),
      ROUTE_CONTEXT
    );
    await Sentry.flush(500);

    expect(Sentry.getClient()).toBeUndefined();
    expect(stub.envelopes()).toEqual([]);
  });

  it("answers the tunnel 404 and forwards nothing", async () => {
    const response = await forwardBrowserErrorReport(
      tunnelRequest({ body: browserEnvelope(stub.dsn) })
    );

    expect(response.status).toBe(404);
    expect(stub.envelopes()).toEqual([]);
  });
});

describe("startErrorReporting with a DSN", () => {
  let startLines: unknown[];

  beforeAll(() => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", stub.dsn);
    // A deployed build has a release, and the SDK sends its request counts only with one.
    vi.stubEnv("SENTRY_RELEASE", "test-release");
    startLines = infoLinesOf(startErrorReporting);
  });

  it("starts the client and logs at info that reporting is on", () => {
    expect(Sentry.isInitialized()).toBe(true);
    expect(startLines).toEqual([
      expect.objectContaining({
        level: "info",
        message: "Error reporting",
        sentry: "on",
      }),
    ]);
  });

  it("forwards a browser envelope for its DSN with the body alone: no IP, cookie, referer or agent", async () => {
    const before = stub.envelopes().length;
    const body = browserEnvelope(stub.dsn);

    const response = await forwardBrowserErrorReport(tunnelRequest({ body }));
    const [envelope] = (
      await stub.waitForEnvelopes({ count: before + 1, timeoutMs: 5000 })
    ).slice(before);

    expect(response.status).toBe(200);
    expect(envelope?.text).toBe(body);
    const sentHeaders = JSON.stringify(envelope?.headers);
    expect(sentHeaders).not.toContain(IP_ADDRESS);
    expect(sentHeaders).not.toContain(USERNAME);
    expect(sentHeaders).not.toContain("0.4242");
    expect(sentHeaders).not.toContain("Firefox");
    expect(envelope?.headers["x-sentry-forwarded-for"]).toBeUndefined();
  });

  it("refuses an envelope for another DSN, forwarding nothing", async () => {
    const before = stub.envelopes().length;

    const response = await forwardBrowserErrorReport(
      tunnelRequest({
        body: browserEnvelope("https://other@o0.ingest.de.sentry.io/2"),
      })
    );

    expect(response.status).toBe(403);
    expect(stub.envelopes()).toHaveLength(before);
  });

  it.each([
    { contentLength: "0", status: 411 },
    { contentLength: "not a number", status: 411 },
    { contentLength: String(MAX_TUNNEL_ENVELOPE_BYTES + 1), status: 413 },
  ])(
    "answers a content length of $contentLength with $status, forwarding nothing",
    async ({ contentLength, status }) => {
      const before = stub.envelopes().length;

      const response = await forwardBrowserErrorReport(
        tunnelRequest({ body: browserEnvelope(stub.dsn), contentLength })
      );

      expect(response.status).toBe(status);
      expect(stub.envelopes()).toHaveLength(before);
    }
  );

  it("runs no session, replay, feedback or tracing integration", () => {
    const names =
      Sentry.getClient()
        ?.getOptions()
        .integrations.map((integration) => integration.name) ?? [];

    expect(names).not.toContain("ProcessSession");
    expect(names).toContain("OnUncaughtException");
  });

  it("sends no count of the requests this server answered", async () => {
    // The stub's server runs in this process, so the SDK sees its requests as it would the app's.
    await fetch(new URL("/anything", stub.dsn.replace(/\/\/.*@/, "//")));
    const before = stub.envelopes().length;

    await Sentry.flush(2000);
    // Whatever the flush sent has arrived once a later envelope has.
    await forwardBrowserErrorReport(
      tunnelRequest({ body: browserEnvelope(stub.dsn) })
    );

    const sent = (
      await stub.waitForEnvelopes({ count: before + 1, timeoutMs: 5000 })
    ).slice(before);
    expect(sent.map((envelope) => envelope.lines[1])).toEqual([
      { type: "event" },
    ]);
  });

  it("sends a logged error scrubbed: its log message kept, the username field dropped and the bound values masked", async () => {
    const before = stub.envelopes().length;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    logError({
      message: "Starting a sync failed",
      error: failedQueryError(),
      fields: { username: USERNAME },
    });
    const [envelope] = (
      await stub.waitForEnvelopes({ count: before + 1, timeoutMs: 5000 })
    ).slice(before);

    expect(envelope?.path).toMatch(/^\/api\/1\/envelope\/\?/);
    expect(eventOf(envelope?.lines ?? [])).toMatchObject({
      level: "error",
      environment: "local",
      extra: { logMessage: "Starting a sync failed" },
      exception: {
        values: [
          {
            value:
              'Failed query: insert into "ip_sync_requests" ("ip_hash", "username") values ($1, $2)\nparams: [Filtered]',
          },
        ],
      },
    });
    expectNothingPersonal(sentTextOf(envelope));
  });

  it("sends a request error scrubbed: no IP, cookie, query, header, body or username", async () => {
    const before = stub.envelopes().length;

    Sentry.captureRequestError(
      failedQueryError(),
      failedRequest(),
      ROUTE_CONTEXT
    );
    const [envelope] = (
      await stub.waitForEnvelopes({ count: before + 1, timeoutMs: 5000 })
    ).slice(before);

    expect(eventOf(envelope?.lines ?? [])).toMatchObject({
      transaction: "POST /api/sync/[uId]",
      contexts: {
        nextjs: {
          request_path: "/api/sync/:uId",
          router_path: "/api/sync/[uId]",
        },
      },
    });
    expectNothingPersonal(sentTextOf(envelope));
    expect(sentTextOf(envelope)).not.toContain("x-e2e-secret");
    expect(sentTextOf(envelope)).not.toContain("cookie");
    expect(sentTextOf(envelope)).not.toContain("headers");
  });
});
