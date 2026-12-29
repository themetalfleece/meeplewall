import { release as osRelease, type as osType } from "node:os";
import { isSentryDsn } from "@meeplewall/error-report/dsn";
import {
  type ErrorReportConfig,
  errorReportOptions,
} from "@meeplewall/error-report/options";
import type {
  BaseTransportOptions,
  createTransport,
  ExhaustiveDataCollection,
  Transport,
} from "@sentry/core";
import { z } from "zod";
import type { LogFields } from "./logger.ts";

/** How long a crashing or stopping worker waits for its reports to be sent before it exits. */
export const REPORT_FLUSH_MILLISECONDS = 2_000;

/** How long one request to Sentry may take before it is given up, so none is ever left hanging. */
const REQUEST_DEADLINE_MILLISECONDS = 30_000;

/** Where a worker sends its error reports. Each worker's env module resolves it. */
export interface ErrorReportingConfig {
  /** The worker's Sentry project, or undefined to leave reporting off. */
  dsn: string | undefined;
  /** The deployed commit, or undefined when the deploy names none. */
  release: string | undefined;
  /** `production` in a deployed image, `local` otherwise. */
  environment: string;
}

/** One error to report: what the worker logged it as, the thrown value whole, and its fields. */
export interface ErrorReport {
  message: string;
  error: unknown;
  fields?: LogFields;
}

/** Sends an error to Sentry when reporting is on, and does nothing when it is off. Never throws. */
export type ReportError = (report: ErrorReport) => void;

/** A worker's error reporting, started once per process. */
export interface ErrorReporter {
  readonly isEnabled: boolean;
  readonly report: ReportError;
  /** Waits up to `timeoutMilliseconds` for the reports in flight, then stops sending. */
  close(timeoutMilliseconds: number): Promise<void>;
}

const REPORTING_OFF: ErrorReporter = {
  isEnabled: false,
  report: () => {},
  close: () => Promise.resolve(),
};

/** An optional variable: unset, empty and blank all mean none. */
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

/**
 * The variables of error reporting, for each worker's env module to add to its own schema. All are
 * optional: no `SENTRY_DSN` leaves reporting off, and one of any other shape than a DSN is refused.
 */
export const errorReportingEnvironmentShape = {
  SENTRY_DSN: optionalText.refine(
    (value) => value === undefined || isSentryDsn(value),
    "must be https://<public key>@<host>/<project id>"
  ),
  SENTRY_RELEASE: optionalText,
  NODE_ENV: z.string().optional(),
};

type ErrorReportingEnvironment = z.output<
  z.ZodObject<typeof errorReportingEnvironmentShape>
>;

/** The error reporting config of the parsed variables: `production` only where NODE_ENV says so. */
export function toErrorReportingConfig(
  values: ErrorReportingEnvironment
): ErrorReportingConfig {
  return {
    dsn: values.SENTRY_DSN,
    release: values.SENTRY_RELEASE,
    environment: values.NODE_ENV === "production" ? "production" : "local",
  };
}

function reportConfig({
  dsn,
  release,
  environment,
}: {
  dsn: string;
  release: string | undefined;
  environment: string;
}): ErrorReportConfig {
  const config: ErrorReportConfig = { dsn, environment };
  // Set only when known: no release is better than an empty one.
  if (release !== undefined) {
    config.release = release;
  }

  return config;
}

/**
 * Sends envelopes with the global `fetch`, each request aborted at its deadline or when the
 * reporter closes, so a Sentry that never answers holds no socket open past the flush bound and
 * the process can exit. The response body is discarded unread.
 */
function createFetchTransport({
  inFlight,
  makeTransport,
}: {
  inFlight: Set<AbortController>;
  makeTransport: typeof createTransport;
}) {
  return (options: BaseTransportOptions): Transport =>
    makeTransport(options, async (request) => {
      const controller = new AbortController();
      const deadline = setTimeout(() => {
        controller.abort();
      }, REQUEST_DEADLINE_MILLISECONDS);
      inFlight.add(controller);
      try {
        const response = await fetch(options.url, {
          method: "POST",
          body: request.body,
          headers: options.headers ?? {},
          signal: controller.signal,
        });
        await response.body?.cancel();
        return {
          statusCode: response.status,
          headers: {
            "x-sentry-rate-limits": response.headers.get(
              "x-sentry-rate-limits"
            ),
            "retry-after": response.headers.get("retry-after"),
          },
        };
      } finally {
        clearTimeout(deadline);
        inFlight.delete(controller);
      }
    });
}

/**
 * Starts Sentry for a worker when `config.dsn` is set, with the shared scrubbed options of
 * `@meeplewall/error-report`: errors only, no tracing, logs or sessions. It is built on
 * `@sentry/core` alone, a server client with three integrations, the ones that shape an error
 * (`ignoreErrors`, the error's causes, dropping a repeat), so nothing records console lines,
 * outgoing requests (a BGG collection URL names the user), local variables or unhandled errors.
 * The runtime and the OS go with each report; the host's name does not. With no DSN the SDK is not
 * even loaded, and the reporter it returns does nothing.
 */
export async function startErrorReporting(
  config: ErrorReportingConfig
): Promise<ErrorReporter> {
  if (config.dsn === undefined) {
    return REPORTING_OFF;
  }
  const Sentry = await import("@sentry/core");
  const { ServerRuntimeClient, nodeStackLineParser } = await import(
    "@sentry/core/server"
  );
  const options = errorReportOptions(
    reportConfig({
      dsn: config.dsn,
      release: config.release,
      environment: config.environment,
    })
  );
  // The SDK's exhaustive type fails this typecheck when an SDK update adds a kind of data it
  // collects, so each new one is switched off before it is sent.
  const dataCollection: ExhaustiveDataCollection = options.dataCollection;
  const inFlight = new Set<AbortController>();
  const client = new ServerRuntimeClient({
    ...options,
    dataCollection,
    integrations: [
      Sentry.eventFiltersIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
    ],
    transport: createFetchTransport({
      inFlight,
      makeTransport: Sentry.createTransport,
    }),
    stackParser: Sentry.createStackParser(nodeStackLineParser()),
    platform: "node",
    runtime: { name: "node", version: process.version },
    // No counts of dropped events, and no span streaming the client would otherwise add.
    sendClientReports: false,
    traceLifecycle: "static",
  });
  // Captured through a scope of this client's own, never the SDK's global one, which hands the
  // error to the integrations whole, so its causes go with it.
  const scope = new Sentry.Scope();
  scope.setClient(client);
  scope.setContext("os", { name: osType(), version: osRelease() });
  client.init();

  return {
    isEnabled: true,
    report: ({ message, error, fields }) => {
      // A report that cannot be sent is lost alone: the caller's own handling goes on.
      try {
        scope.captureException(error, {
          captureContext: { extra: { ...fields, logMessage: message } },
        });
      } catch {}
    },
    close: async (timeoutMilliseconds) => {
      await client.close(timeoutMilliseconds);
      for (const controller of inFlight) {
        controller.abort();
      }
    },
  };
}
