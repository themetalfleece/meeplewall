/**
 * Where the server takes the browser's error reports and forwards them to Sentry, so Sentry never
 * receives a visitor's IP address. Kept out of the proxy's matcher. Its own module, so the browser
 * reads it without the server's error reporting.
 */
export const ERROR_REPORT_TUNNEL_PATH = "/monitoring";
