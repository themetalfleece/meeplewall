import { errorReportOptions } from "@meeplewall/error-report/options";
import type { ExhaustiveDataCollection } from "@sentry/nextjs";
import * as Sentry from "@sentry/nextjs";
import { isDeployed } from "@/lib/config/env";
import { sentryDsn } from "@/lib/config/env.client";
import { logInfo, type ReportedError, setServerErrorReporter } from "./logger";

/** The largest envelope the tunnel forwards: Sentry's own limit for one event. */
export const MAX_TUNNEL_ENVELOPE_BYTES = 1024 * 1024;

/**
 * Sends an error `logError` wrote to Sentry, with its log message and fields as extras, which the
 * scrubber of `@meeplewall/error-report` strips of usernames before the event leaves.
 */
export function reportLoggedError({
  message,
  error,
  fields,
}: ReportedError): void {
  Sentry.captureException(error, {
    extra: { ...fields, logMessage: message },
  });
}

/**
 * Forwards an envelope the browser POSTed to the tunnel on to Sentry, if its DSN is this server's,
 * with the body alone: none of the visitor's headers go with it, so Sentry sees neither their IP
 * (the SDK's own tunnel passes it on as `X-Sentry-Forwarded-For`) nor the page they were on. Answers
 * 404 while error reporting is off, 411 without a length and 413 past the limit.
 */
export async function forwardBrowserErrorReport(
  request: Request
): Promise<Response> {
  if (!Sentry.isInitialized()) {
    return new Response(null, { status: 404 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isInteger(length) || length <= 0) {
    return new Response(null, { status: 411 });
  }
  if (length > MAX_TUNNEL_ENVELOPE_BYTES) {
    return new Response(null, { status: 413 });
  }
  const body = await request.arrayBuffer();

  return Sentry.handleTunnelRequest(
    new Request(request.url, {
      method: "POST",
      body,
      headers: { "content-length": String(body.byteLength) },
    })
  );
}

/**
 * Starts Sentry on the web server when the build was given `NEXT_PUBLIC_SENTRY_DSN`, with the
 * shared scrubbed options of `@meeplewall/error-report`, has every `logError` report its error, and
 * logs at `info` whether reporting is on. With no DSN nothing of Sentry is started.
 */
export function startErrorReporting(): void {
  const dsn = sentryDsn();
  if (dsn === undefined) {
    logInfo({ message: "Error reporting", fields: { sentry: "off" } });
    return;
  }
  const options = errorReportOptions({
    dsn,
    environment: isDeployed() ? "production" : "local",
  });
  // The SDK's exhaustive type fails this typecheck when an SDK update adds a kind of data it
  // collects, so each new one is switched off before it is sent.
  const dataCollection: ExhaustiveDataCollection = options.dataCollection;
  Sentry.init({ ...options, dataCollection });
  setServerErrorReporter(reportLoggedError);
  logInfo({ message: "Error reporting", fields: { sentry: "on" } });
}
