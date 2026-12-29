import { scrubBreadcrumb, scrubEvent } from "./scrub.ts";

/**
 * What each app passes in: the project's DSN, where it runs, and the release when the app knows it.
 * The web server leaves `release` out, since its build injects the release into the server SDK,
 * which an explicit `undefined` here would override; the browser passes the release its build
 * inlined, when there is one.
 */
export interface ErrorReportConfig {
  dsn: string;
  environment: string;
  release?: string;
}

/**
 * Integrations the SDKs add by default that report more than errors: release health sessions,
 * session replay, the feedback widget and tracing. An app's integrations pass through
 * `withoutExtraIntegrations` with these names removed.
 */
export const DROPPED_INTEGRATION_NAMES: ReadonlySet<string> = new Set([
  "ProcessSession",
  "BrowserSession",
  "Replay",
  "ReplayCanvas",
  "Feedback",
  "BrowserTracing",
]);

/** The default integrations, less those in `DROPPED_INTEGRATION_NAMES`. */
export function withoutExtraIntegrations<Integration extends { name: string }>(
  integrations: Integration[]
): Integration[] {
  return integrations.filter(
    (integration) => !DROPPED_INTEGRATION_NAMES.has(integration.name)
  );
}

/**
 * Everything the SDKs would collect beyond the error itself, switched off. SDK v11 collects each of
 * these by default. The keys are every one the SDK's `ExhaustiveDataCollection` type has, so an app
 * that checks this against that type fails its typecheck when an SDK update adds one.
 */
function dataCollection() {
  return {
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
    // Lines of the source around each frame: the app's own code, which holds no visitor's data.
    frameContextLines: 5,
  };
}

function sharedOptions({ dsn, environment }: ErrorReportConfig) {
  return {
    dsn,
    environment,
    sampleRate: 1,
    enableLogs: false,
    dataCollection: dataCollection(),
    integrations: withoutExtraIntegrations,
    ignoreErrors: ["ResizeObserver loop", "Script error."],
    denyUrls: [/^(?:chrome|moz|safari|safari-web|ms-browser)-extension:/i],
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}

/** What `errorReportOptions` returns, ready to spread into `Sentry.init`. */
export type ErrorReportOptions = ReturnType<typeof sharedOptions> & {
  release?: string;
};

/**
 * The `Sentry.init` options every app shares: errors only, every event sent (`sampleRate: 1`), no
 * tracing, no logs, no sessions, replay or feedback, nothing collected beyond the error, and the
 * scrubbing of `./scrub` on every event and breadcrumb. Browser noise is ignored: the
 * `ResizeObserver` loop warning, the opaque `Script error.` of a script from another origin, and
 * errors from browser extensions. A fresh object each call.
 */
export function errorReportOptions(
  config: ErrorReportConfig
): ErrorReportOptions {
  const options: ErrorReportOptions = sharedOptions(config);
  if (config.release !== undefined) {
    options.release = config.release;
  }

  return options;
}
