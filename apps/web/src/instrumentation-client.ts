import { startBrowserErrorReporting } from "@/lib/errors/browser-error-reporting";

// Next runs this file in the browser before the page hydrates. Error reporting starts here so the
// browser logger's sink is in place for every entry; the Sentry SDK itself loads later, on its own.
startBrowserErrorReporting();
