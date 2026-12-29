// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BrowserErrorSdk,
  createBrowserErrorReporter,
  MAX_BUFFERED_WARNINGS,
  MAX_REPORTED_ERRORS,
  startBrowserErrorReporting,
} from "./browser-error-reporting";
import { startBrowserErrorSdk } from "./browser-error-sdk";
import {
  type ClientLogEntry,
  logError,
  logWarn,
  setClientLogSink,
} from "./logger.client";

vi.mock("./browser-error-sdk", () => ({
  startBrowserErrorSdk: vi.fn(),
}));

const STUB_DSN = "http://e2epublickey@localhost:3215/1";

afterEach(() => {
  setClientLogSink(null);
  vi.unstubAllEnvs();
  vi.mocked(startBrowserErrorSdk).mockReset();
  vi.restoreAllMocks();
});

/** An SDK stand-in that records what it was handed, in order. */
function recordingSdk(): BrowserErrorSdk & {
  handed: { kind: "error" | "warning"; message: string }[];
} {
  const handed: { kind: "error" | "warning"; message: string }[] = [];

  return {
    handed,
    captureError: (entry) => {
      handed.push({ kind: "error", message: entry.message });
    },
    addWarning: (entry) => {
      handed.push({ kind: "warning", message: entry.message });
    },
  };
}

function errorEntry(message: string, error: unknown = new Error(message)) {
  const entry: ClientLogEntry = { level: "error", message, error, fields: {} };
  return entry;
}

function warnEntry(message: string) {
  const entry: ClientLogEntry = {
    level: "warn",
    message,
    error: undefined,
    fields: {},
  };
  return entry;
}

/** A server error as it reaches the browser's error boundary: a digest in place of its message. */
function serverError(): Error {
  return Object.assign(
    new Error("An error occurred in the Server Components render."),
    {
      digest: "2401563371",
    }
  );
}

describe("createBrowserErrorReporter", () => {
  it("holds what is logged before the SDK loads and hands it over once, in order", async () => {
    const sdk = recordingSdk();
    const loadSdk = vi.fn(async () => sdk);
    const reporter = createBrowserErrorReporter({ loadSdk });

    reporter.sink(warnEntry("Storage write refused"));
    reporter.sink(errorEntry("Game box scene failed"));
    expect(sdk.handed).toEqual([]);

    await reporter.load();
    await reporter.load();
    reporter.sink(errorEntry("Page failed to render"));

    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(sdk.handed).toEqual([
      { kind: "warning", message: "Storage write refused" },
      { kind: "error", message: "Game box scene failed" },
      { kind: "error", message: "Page failed to render" },
    ]);
  });

  it(`reports at most ${MAX_REPORTED_ERRORS} errors a page load, held or not`, async () => {
    const sdk = recordingSdk();
    const reporter = createBrowserErrorReporter({ loadSdk: async () => sdk });

    for (let index = 0; index < MAX_REPORTED_ERRORS - 2; index += 1) {
      reporter.sink(errorEntry(`held ${index}`));
    }
    await reporter.load();
    for (let index = 0; index < 5; index += 1) {
      reporter.sink(errorEntry(`after ${index}`));
    }

    const errors = sdk.handed.filter((item) => item.kind === "error");
    expect(errors).toHaveLength(MAX_REPORTED_ERRORS);
    expect(errors.at(-1)).toEqual({ kind: "error", message: "after 1" });
  });

  it("does not count or report an error carrying a server digest, which the server reported", async () => {
    const sdk = recordingSdk();
    const reporter = createBrowserErrorReporter({ loadSdk: async () => sdk });

    reporter.sink(errorEntry("Page failed to render", serverError()));
    await reporter.load();
    reporter.sink(errorEntry("Page failed to render", serverError()));
    for (let index = 0; index < MAX_REPORTED_ERRORS; index += 1) {
      reporter.sink(errorEntry(`client ${index}`));
    }

    expect(sdk.handed).toHaveLength(MAX_REPORTED_ERRORS);
    expect(sdk.handed.map((item) => item.message)).not.toContain(
      "Page failed to render"
    );
  });

  it("reports an error that is not an Error, or none, as logged", async () => {
    const sdk = recordingSdk();
    const reporter = createBrowserErrorReporter({ loadSdk: async () => sdk });
    await reporter.load();

    reporter.sink(errorEntry("Collection wall card token unset", null));
    reporter.sink(errorEntry("Thrown string", "digest"));

    expect(sdk.handed).toEqual([
      { kind: "error", message: "Collection wall card token unset" },
      { kind: "error", message: "Thrown string" },
    ]);
  });

  it("turns a warning into a breadcrumb only, never a report", async () => {
    const sdk = recordingSdk();
    const captureError = vi.spyOn(sdk, "captureError");
    const reporter = createBrowserErrorReporter({ loadSdk: async () => sdk });

    reporter.sink(warnEntry("held"));
    await reporter.load();
    reporter.sink(warnEntry("after"));

    expect(captureError).not.toHaveBeenCalled();
    expect(sdk.handed).toEqual([
      { kind: "warning", message: "held" },
      { kind: "warning", message: "after" },
    ]);
  });

  it(`holds at most ${MAX_BUFFERED_WARNINGS} warnings before the SDK loads, and every error`, async () => {
    const sdk = recordingSdk();
    const reporter = createBrowserErrorReporter({ loadSdk: async () => sdk });

    for (let index = 0; index < MAX_BUFFERED_WARNINGS + 5; index += 1) {
      reporter.sink(warnEntry(`warning ${index}`));
    }
    reporter.sink(errorEntry("after the warnings"));
    await reporter.load();

    expect(sdk.handed.filter((item) => item.kind === "warning")).toHaveLength(
      MAX_BUFFERED_WARNINGS
    );
    expect(sdk.handed.at(-1)).toEqual({
      kind: "error",
      message: "after the warnings",
    });
  });

  it("drops what it held and reports nothing more when the SDK fails to load, and does not try again", async () => {
    const sdk = recordingSdk();
    const loadSdk = vi.fn<() => Promise<BrowserErrorSdk>>(async () => {
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const reporter = createBrowserErrorReporter({ loadSdk });

    reporter.sink(errorEntry("held"));
    await reporter.load();
    loadSdk.mockResolvedValue(sdk);
    await reporter.load();
    reporter.sink(errorEntry("after"));

    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(sdk.handed).toEqual([]);
  });
});

describe("startBrowserErrorReporting", () => {
  it.each([undefined, ""])(
    "with the DSN %j sets no sink and never loads the SDK",
    async (dsn) => {
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);
      vi.spyOn(console, "error").mockImplementation(() => undefined);

      startBrowserErrorReporting();
      logError({ message: "Game box scene failed", error: new Error("x") });
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(startBrowserErrorSdk).not.toHaveBeenCalled();
    }
  );

  it("with a DSN loads the SDK after the page has loaded and hands it what was logged before", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", STUB_DSN);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const sdk = recordingSdk();
    vi.mocked(startBrowserErrorSdk).mockReturnValue(sdk);

    startBrowserErrorReporting();
    logWarn({ message: "Storage write refused" });
    logError({ message: "Game box scene failed", error: new Error("x") });

    await vi.waitFor(() => {
      expect(sdk.handed).toHaveLength(2);
    });
    expect(startBrowserErrorSdk).toHaveBeenCalledTimes(1);
    expect(startBrowserErrorSdk).toHaveBeenCalledWith({ dsn: STUB_DSN });
    expect(sdk.handed).toEqual([
      { kind: "warning", message: "Storage write refused" },
      { kind: "error", message: "Game box scene failed" },
    ]);
  });

  it("waits for the page's load event when the page is still loading", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", STUB_DSN);
    vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    vi.mocked(startBrowserErrorSdk).mockReturnValue(recordingSdk());

    startBrowserErrorReporting();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(startBrowserErrorSdk).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));

    await vi.waitFor(() => {
      expect(startBrowserErrorSdk).toHaveBeenCalledTimes(1);
    });
  });
});
