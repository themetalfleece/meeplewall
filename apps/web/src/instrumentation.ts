import type { Instrumentation } from "next";
import * as Sentry from "@sentry/nextjs";

/**
 * Starts error reporting on the Node server before it takes requests, ends the open streams when the
 * process is told to stop, keeps a failed query's values out of what Next logs, and logs whether page views are counted. It never rejects: Next holds
 * every request until it settles, and a server whose error reporting failed still serves pages.
 */
export async function register(): Promise<void> {
  // biome-ignore lint/style/noProcessEnv: Next's runtime signal, inlined per bundle, which drops the Node-only imports below from the Edge build.
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  try {
    const { maskConsoleErrors } = await import("./lib/errors/logger");
    maskConsoleErrors();
  } catch {
    // The logger did not load; the step below says so where it can.
  }
  try {
    const { startErrorReporting } = await import(
      "./lib/errors/error-reporting"
    );
    startErrorReporting();
  } catch (error) {
    try {
      const { logError } = await import("./lib/errors/logger");
      logError({ message: "Error reporting failed to start", error });
    } catch {
      // The logger itself did not load; the server still starts.
    }
  }
  try {
    const { closeLiveUpdatesOnStop } = await import("./lib/live/live-updates");
    closeLiveUpdatesOnStop();
  } catch {
    // The site still serves; a stop then waits until the host kills the process.
  }
  try {
    const { logInfo } = await import("./lib/errors/logger");
    const { umamiConfig } = await import("./lib/config/env.client");
    const umami = umamiConfig() === undefined ? "off" : "on";
    logInfo({ message: "Page views", fields: { umami } });
  } catch {
    // Only the startup line is lost; the browser loads Umami's tracker by the build's own config.
  }
}

/**
 * Reports what a request threw to Sentry, which sends nothing without a started SDK, and logs which
 * route it came from, beside the error Next prints.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context
) => {
  Sentry.captureRequestError(error, request, context);
  // biome-ignore lint/style/noProcessEnv: Next's runtime signal, as in `register`.
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  try {
    const { logRequestError } = await import("./lib/errors/logger");
    logRequestError({
      error,
      method: request.method,
      route: context.routePath,
    });
  } catch {
    // The logger did not load; Next has printed the error already.
  }
};
