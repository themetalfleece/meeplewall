import { describe, expect, it } from "vitest";
import {
  DROPPED_INTEGRATION_NAMES,
  errorReportOptions,
  withoutExtraIntegrations,
} from "./options.ts";
import { scrubBreadcrumb, scrubEvent } from "./scrub.ts";

const config = {
  dsn: "https://public@o0.ingest.de.sentry.io/1",
  environment: "production",
  release: "4f2a9c1",
};

describe("errorReportOptions", () => {
  it("passes the app's DSN, environment and release through", () => {
    expect(errorReportOptions(config)).toMatchObject(config);
  });

  it("leaves the release out when the app gives none, so it overrides no release the SDK has", () => {
    expect(
      Object.keys(
        errorReportOptions({ dsn: config.dsn, environment: config.environment })
      )
    ).not.toContain("release");
  });

  it("sends every error and sets no tracing or profiling rate", () => {
    const options = errorReportOptions(config);

    expect(options.sampleRate).toBe(1);
    expect(options.enableLogs).toBe(false);
    expect(Object.keys(options)).not.toContain("tracesSampleRate");
    expect(Object.keys(options)).not.toContain("profilesSampleRate");
  });

  it("collects nothing beyond the error", () => {
    expect(errorReportOptions(config).dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 5,
    });
  });

  it("scrubs every event and breadcrumb", () => {
    const options = errorReportOptions(config);

    expect(options.beforeSend).toBe(scrubEvent);
    expect(options.beforeBreadcrumb).toBe(scrubBreadcrumb);
    expect(options.integrations).toBe(withoutExtraIntegrations);
  });

  it("ignores the ResizeObserver warning and cross-origin script errors", () => {
    expect(errorReportOptions(config).ignoreErrors).toEqual([
      "ResizeObserver loop",
      "Script error.",
    ]);
  });

  it.each([
    "chrome-extension://abcdefghijklmnop/content.js",
    "moz-extension://2a3b4c5d/script.js",
    "safari-extension://com.example.ext/content.js",
    "safari-web-extension://8d1c2e3f/content.js",
    "ms-browser-extension://ext/content.js",
  ])("denies errors from the extension script %s", (url) => {
    const [pattern] = errorReportOptions(config).denyUrls;

    expect(pattern?.test(url)).toBe(true);
  });

  it("keeps errors from the site's own scripts", () => {
    const [pattern] = errorReportOptions(config).denyUrls;

    expect(
      pattern?.test("https://meeplewall.com/_next/static/chunks/app.js")
    ).toBe(false);
  });

  it("returns a fresh object each call, so one app's changes reach no other", () => {
    const first = errorReportOptions(config);
    first.dataCollection.cookies = true;

    expect(errorReportOptions(config).dataCollection.cookies).toBe(false);
  });
});

describe("withoutExtraIntegrations", () => {
  it("drops sessions, replay, feedback and tracing, and keeps error integrations in order", () => {
    const names = [
      "InboundFilters",
      "ProcessSession",
      "LinkedErrors",
      "BrowserSession",
      "Replay",
      "ReplayCanvas",
      "Feedback",
      "BrowserTracing",
      "OnUncaughtException",
    ];

    expect(
      withoutExtraIntegrations(names.map((name) => ({ name }))).map(
        (integration) => integration.name
      )
    ).toEqual(["InboundFilters", "LinkedErrors", "OnUncaughtException"]);
  });

  it("drops exactly the names it lists", () => {
    expect([...DROPPED_INTEGRATION_NAMES]).toEqual([
      "ProcessSession",
      "BrowserSession",
      "Replay",
      "ReplayCanvas",
      "Feedback",
      "BrowserTracing",
    ]);
  });

  it("keeps an empty list empty", () => {
    expect(withoutExtraIntegrations([])).toEqual([]);
  });
});
