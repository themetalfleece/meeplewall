import {
  type ErrorReportConfig,
  errorReportOptions,
} from "@meeplewall/error-report/options";
import {
  addBreadcrumb,
  BrowserClient,
  captureException,
  dedupeIntegration,
  defaultStackParser,
  type ExhaustiveDataCollection,
  eventFiltersIntegration,
  getCurrentScope,
  httpContextIntegration,
  linkedErrorsIntegration,
  makeFetchTransport,
} from "@sentry/browser";
import {
  isProductionBuild,
  isUndeployableHostname,
  sentryRelease,
} from "@/lib/config/env.client";
import type { BrowserErrorSdk } from "./browser-error-reporting";
import { ERROR_REPORT_TUNNEL_PATH } from "./error-report-tunnel";
import type { ClientLogEntry } from "./logger.client";

// The Sentry browser SDK, in a chunk of its own that `browser-error-reporting.ts` loads after the
// page has. It is built from the SDK's parts rather than `init`, whose default integrations would
// bring breadcrumbs of every click and fetch, global error handlers, wrapped timers and sessions
// into the chunk: here only `logError` reports, and only `logWarn` leaves breadcrumbs.

type BrowserClientOptions = ConstructorParameters<typeof BrowserClient>[0];

/**
 * The client's options: the shared scrubbed options of `@meeplewall/error-report`, sent through
 * the same-origin tunnel, with only the integrations an error report needs (the `ignoreErrors`
 * and `denyUrls` filters, an error's causes, the dropping of a repeat, and the page's URL) and no
 * client reports. The environment is `production` on a production build served from a public
 * host, `local` otherwise, as on the server; the release is the one the build inlined, if any.
 */
export function browserSdkOptions({
  dsn,
  hostname,
}: {
  dsn: string;
  hostname: string;
}): Omit<BrowserClientOptions, "transport"> {
  const config: ErrorReportConfig = {
    dsn,
    environment:
      isProductionBuild() && !isUndeployableHostname(hostname)
        ? "production"
        : "local",
  };
  // Left out rather than `undefined` when the build named none, which the shared options require.
  const release = sentryRelease();
  if (release !== undefined) {
    config.release = release;
  }
  const options = errorReportOptions(config);
  // The SDK's exhaustive type fails this typecheck when an SDK update adds a kind of data it
  // collects, so each new one is switched off before it is sent.
  const dataCollection: ExhaustiveDataCollection = options.dataCollection;

  return {
    ...options,
    dataCollection,
    integrations: [
      eventFiltersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      httpContextIntegration(),
    ],
    stackParser: defaultStackParser,
    tunnel: ERROR_REPORT_TUNNEL_PATH,
    sendClientReports: false,
  };
}

/** A logged error as Sentry receives it: the thrown value, with the log message and fields. */
function captureError(entry: ClientLogEntry): void {
  captureException(entry.error, {
    extra: { ...entry.fields, logMessage: entry.message },
  });
}

/** A logged warning, kept as a breadcrumb for the next error: its message and fields alone. */
function addWarning(entry: ClientLogEntry): void {
  addBreadcrumb({
    category: "log",
    level: "warning",
    message: entry.message,
    data: entry.fields,
  });
}

/** Starts the Sentry browser SDK for `dsn` and returns what the browser's log sink calls. */
export function startBrowserErrorSdk({
  dsn,
}: {
  dsn: string;
}): BrowserErrorSdk {
  const client = new BrowserClient({
    ...browserSdkOptions({ dsn, hostname: window.location.hostname }),
    transport: makeFetchTransport,
  });
  getCurrentScope().setClient(client);
  client.init();

  return { captureError, addWarning };
}
