// @vitest-environment jsdom
// @vitest-environment-options { "url": "http://localhost:3213/u/seed-user/g/13-catan?username=seed-user#top" }

import { getClient } from "@sentry/browser";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BrowserErrorSdk } from "./browser-error-reporting";
import { browserSdkOptions, startBrowserErrorSdk } from "./browser-error-sdk";
import { ERROR_REPORT_TUNNEL_PATH } from "./error-report-tunnel";

// The real browser SDK, started as the page starts it, sending through a stand-in for `fetch`:
// each envelope is kept as the SDK would POST it to the tunnel. The SDK keeps one client per
// page, so every test here shares the one started first.

const USERNAME = "seed-user";
const DSN = "http://e2epublickey@localhost:3215/1";

interface SentRequest {
  url: string;
  body: unknown;
  lines: Record<string, unknown>[];
}

const sent: SentRequest[] = [];

function linesOf(body: unknown): Record<string, unknown>[] {
  return String(body)
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed !== "object" || parsed === null) {
        throw new Error(`An envelope line that is not an object: ${line}`);
      }
      return { ...parsed };
    });
}

const fetchStandIn = vi.fn(
  async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(url),
      body: init?.body,
      lines: linesOf(init?.body),
    });
    return new Response("{}", { status: 200 });
  }
);

/** The event payload of each envelope sent after the first `count`. */
async function eventsAfter(count: number): Promise<Record<string, unknown>[]> {
  await getClient()?.flush(2000);

  return sent.slice(count).flatMap((request) => {
    const event = request.lines[2];
    return event === undefined ? [] : [event];
  });
}

/** An error whose stack places it in `filename`, as the SDK parses a Chrome stack. */
function errorThrownIn({
  message,
  filename,
}: {
  message: string;
  filename: string;
}): Error {
  const error = new Error(message);
  error.stack = `Error: ${message}\n    at paint (${filename}:1:200)\n    at run (${filename}:1:300)`;

  return error;
}

// The transport takes `fetch` when the client is made, so the stand-in is in place first.
beforeAll(() => {
  vi.stubGlobal("fetch", fetchStandIn);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("browserSdkOptions", () => {
  it("sends through the tunnel with only the integrations an error needs, and no client reports", () => {
    const options = browserSdkOptions({ dsn: DSN, hostname: "localhost" });

    expect(options.tunnel).toBe(ERROR_REPORT_TUNNEL_PATH);
    expect(options.sendClientReports).toBe(false);
    expect(options.integrations.map((integration) => integration.name)).toEqual(
      ["EventFilters", "LinkedErrors", "Dedupe", "HttpContext"]
    );
    expect(options.environment).toBe("local");
  });

  it("names the release the build inlined, and none when the build named none", () => {
    vi.stubEnv("_sentryRelease", "4f1c2e9");
    try {
      expect(
        browserSdkOptions({ dsn: DSN, hostname: "localhost" }).release
      ).toBe("4f1c2e9");
      vi.stubEnv("_sentryRelease", "");
      expect(
        "release" in browserSdkOptions({ dsn: DSN, hostname: "localhost" })
      ).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("names a production build on a public host production", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(
        browserSdkOptions({ dsn: DSN, hostname: "meeplewall.com" }).environment
      ).toBe("production");
      expect(
        browserSdkOptions({ dsn: DSN, hostname: "localhost" }).environment
      ).toBe("local");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("startBrowserErrorSdk", () => {
  let sdk: BrowserErrorSdk;

  beforeAll(() => {
    sdk = startBrowserErrorSdk({ dsn: DSN });
  });

  it("posts a logged error to the tunnel as a string, scrubbed of the username and the query", async () => {
    const count = sent.length;

    sdk.captureError({
      level: "error",
      message: "Game box scene failed",
      error: new Error(`No box for /u/${USERNAME}/g/13?username=${USERNAME}`),
      fields: { gameId: 13, reason: "scene_failed", username: USERNAME },
    });

    const [event] = await eventsAfter(count);
    const request = sent.at(-1);
    expect(request?.url).toBe(ERROR_REPORT_TUNNEL_PATH);
    // A string body is sent with its length, which the tunnel requires.
    expect(typeof request?.body).toBe("string");
    expect(event?.request).toEqual({
      url: "http://localhost:3213/u/:uId/g/13-catan",
    });
    expect(event?.extra).toEqual({
      gameId: 13,
      reason: "scene_failed",
      logMessage: "Game box scene failed",
    });
    expect(JSON.stringify(event?.exception)).toContain(
      "/u/:uId/g/13?username=[Filtered]"
    );
    expect(JSON.stringify(sent.slice(count))).not.toContain(USERNAME);
  });

  it("keeps a warning as a breadcrumb on the next error and sends nothing for it alone", async () => {
    const count = sent.length;

    sdk.addWarning({
      level: "warn",
      message: "Browser storage write refused",
      error: undefined,
      fields: { key: "meeplewall-box-view" },
    });
    await getClient()?.flush(2000);
    expect(sent.length).toBe(count);

    sdk.captureError({
      level: "error",
      message: "Page failed to render",
      error: new Error("Render failed"),
      fields: {},
    });

    const [event] = await eventsAfter(count);
    expect(event?.breadcrumbs).toEqual([
      expect.objectContaining({
        category: "log",
        level: "warning",
        message: "Browser storage write refused",
        data: { key: "meeplewall-box-view" },
      }),
    ]);
  });

  it("drops an error thrown in a browser extension's code", async () => {
    const count = sent.length;

    sdk.captureError({
      level: "error",
      message: "Game box scene failed",
      error: errorThrownIn({
        message: "Extension failure",
        filename: "chrome-extension://abcdefghijklmnop/content.js",
      }),
      fields: {},
    });
    sdk.captureError({
      level: "error",
      message: "Game box scene failed",
      error: errorThrownIn({
        message: "Page failure",
        filename: "http://localhost:3213/_next/static/chunks/page.js",
      }),
      fields: {},
    });

    const events = await eventsAfter(count);
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0]?.exception)).toContain("Page failure");
  });

  it("drops the browser's ResizeObserver loop warning", async () => {
    const count = sent.length;

    sdk.captureError({
      level: "error",
      message: "Collection wall box failed",
      error: new Error(
        "ResizeObserver loop completed with undelivered notifications."
      ),
      fields: {},
    });

    expect(await eventsAfter(count)).toEqual([]);
  });
});
