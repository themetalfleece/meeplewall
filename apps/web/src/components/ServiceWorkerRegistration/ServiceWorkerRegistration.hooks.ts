import { useEffect } from "react";
import { isProductionBuild } from "@/lib/config/env.client";
import { logWarn } from "@/lib/errors/logger.client";
import { SERVICE_WORKER_URL } from "./ServiceWorkerRegistration.constants";

/**
 * Registers public/sw.js, which keeps the app shell for offline use. Production builds only: in
 * development it would serve cached bundles over fresh ones.
 */
export function useServiceWorkerRegistration() {
  useEffect(() => {
    if (!isProductionBuild() || !("serviceWorker" in navigator)) {
      return;
    }

    // updateViaCache 'none' fetches sw.js past the HTTP cache on each update check.
    navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" })
      .catch((error: unknown) => {
        // A warning, not an error to report: the browser decides most failures (private
        // windows, blocked site data), and the site works without the offline shell.
        logWarn({ message: "Service worker registration failed", error });
      });
  }, []);
}
