import { forwardBrowserErrorReport } from "@/lib/errors/error-reporting";

/**
 * The tunnel the browser's error reports go through: forwards each envelope to Sentry without the
 * visitor's headers, so Sentry never receives their IP address. Answers 404 while error reporting
 * is off. Outside the proxy's matcher, and the service worker lets every POST through.
 */
export async function POST(request: Request): Promise<Response> {
  return forwardBrowserErrorReport(request);
}
