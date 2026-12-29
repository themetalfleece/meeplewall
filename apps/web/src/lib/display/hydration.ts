import { useSyncExternalStore } from "react";

function subscribeToNothing(): () => void {
  return unsubscribeFromNothing;
}

function unsubscribeFromNothing(): void {
  // Whether scripts run never changes once the page is up.
}

function isClient(): boolean {
  return true;
}

function isServer(): boolean {
  return false;
}

/**
 * False on the server and while the page hydrates, true once scripts run, so a control only
 * scripts can apply waits for them, and text only the browser knows does not differ from the
 * server's as React takes the page over.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribeToNothing, isClient, isServer);
}
