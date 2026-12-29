import { sentryDsn } from "@/lib/config/env.client";
import {
  type ClientLogEntry,
  type ClientLogSink,
  setClientLogSink,
} from "./logger.client";

// The browser half of error reporting. `instrumentation-client.ts` starts it before the page
// hydrates, so it sees every entry the browser logger writes, and the Sentry SDK itself, in its
// own chunk, loads only once the page has loaded and the browser is idle. Without a DSN nothing
// here runs and the SDK's chunk is never fetched.

/** The most errors one page load reports, so a failure that repeats cannot flood the quota. */
export const MAX_REPORTED_ERRORS = 10;

/** The most warnings held while the SDK loads, each later one dropped, so the buffer stays small. */
export const MAX_BUFFERED_WARNINGS = 20;

/** How long the SDK's load waits for an idle moment after the page has loaded, at most. */
const IDLE_TIMEOUT_MS = 5000;

/** What the loaded SDK does with an entry: an error is sent, a warning kept as a breadcrumb. */
export interface BrowserErrorSdk {
  captureError: (entry: ClientLogEntry) => void;
  addWarning: (entry: ClientLogEntry) => void;
}

/** The sink the browser logger hands entries to, and the call that loads the SDK behind it. */
export interface BrowserErrorReporter {
  sink: ClientLogSink;
  /** Loads the SDK once and replays what was held; a later call does nothing. */
  load: () => Promise<void>;
}

/**
 * Whether the error came from the server, which reported it there: Next gives a server error a
 * `digest` in place of its message when it reaches the browser's error boundary.
 */
function carriesDigest(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string"
  );
}

/**
 * The browser's log sink in front of the SDK `loadSdk` brings. `error` entries are reported, up to
 * `MAX_REPORTED_ERRORS` a page load, except one carrying a server digest; `warn` entries only ever
 * become breadcrumbs, which ride along with a later error. Entries logged before the SDK loads
 * are held, the warnings up to `MAX_BUFFERED_WARNINGS`, and handed over once it has, in the order
 * they were logged. An SDK that fails to load is not tried again, and what was held is dropped.
 */
export function createBrowserErrorReporter({
  loadSdk,
}: {
  loadSdk: () => Promise<BrowserErrorSdk>;
}): BrowserErrorReporter {
  let state: "waiting" | "loading" | "ready" | "failed" = "waiting";
  let sdk: BrowserErrorSdk | null = null;
  let held: ClientLogEntry[] = [];
  let heldWarnings = 0;
  let reportedErrors = 0;

  function forward({
    target,
    entry,
  }: {
    target: BrowserErrorSdk;
    entry: ClientLogEntry;
  }): void {
    if (entry.level === "error") {
      target.captureError(entry);
      return;
    }
    target.addWarning(entry);
  }

  function hold(entry: ClientLogEntry): void {
    if (entry.level === "warn") {
      if (heldWarnings >= MAX_BUFFERED_WARNINGS) {
        return;
      }
      heldWarnings += 1;
    }
    held.push(entry);
  }

  function sink(entry: ClientLogEntry): void {
    if (state === "failed") {
      return;
    }
    if (entry.level === "error") {
      if (carriesDigest(entry.error) || reportedErrors >= MAX_REPORTED_ERRORS) {
        return;
      }
      reportedErrors += 1;
    }
    if (sdk === null) {
      hold(entry);
      return;
    }
    forward({ target: sdk, entry });
  }

  async function load(): Promise<void> {
    if (state !== "waiting") {
      return;
    }
    state = "loading";
    try {
      const loaded = await loadSdk();
      sdk = loaded;
      state = "ready";
      const replayed = held;
      held = [];
      for (const entry of replayed) {
        forward({ target: loaded, entry });
      }
    } catch {
      // The SDK's chunk did not arrive, as when the visitor went offline: nothing is reported for
      // the rest of this page load, and the console still has every entry.
      state = "failed";
      held = [];
    }
  }

  return { sink, load };
}

/** Runs `callback` once the page has loaded and the browser is idle, by when hydration has run. */
function afterPageLoad(callback: () => void): void {
  function whenIdle(): void {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
      return;
    }
    window.setTimeout(callback, 0);
  }
  if (document.readyState === "complete") {
    whenIdle();
    return;
  }
  window.addEventListener("load", whenIdle, { once: true });
}

/**
 * Starts error reporting in the browser when the build was given `NEXT_PUBLIC_SENTRY_DSN`: the
 * browser logger's entries go to the reporter at once, and its SDK loads after the page has. With
 * no DSN it does nothing: no sink, and the SDK's chunk is never fetched.
 */
export function startBrowserErrorReporting(): void {
  const dsn = sentryDsn();
  if (dsn === undefined) {
    return;
  }
  const reporter = createBrowserErrorReporter({
    loadSdk: async () => {
      const { startBrowserErrorSdk } = await import("./browser-error-sdk");
      return startBrowserErrorSdk({ dsn });
    },
  });
  setClientLogSink(reporter.sink);
  afterPageLoad(() => {
    void reporter.load();
  });
}
