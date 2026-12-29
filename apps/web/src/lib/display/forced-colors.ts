import { useCallback, useSyncExternalStore } from "react";

/** The query whose answer says the system replaces the page's colours with its own. */
export const FORCED_COLORS_QUERY = "(forced-colors: active)";

/** Whether forced colours are on now; false where the browser cannot say. */
export function readForcedColors(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(FORCED_COLORS_QUERY).matches === true
  );
}

function readNotForced(): boolean {
  return false;
}

/** Calls `onChange` as forced colours turn on or off, and returns a way to stop. */
function subscribeToForcedColors(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const query = window.matchMedia(FORCED_COLORS_QUERY);

  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether forced colours are on, watched live; false on the server and where the browser cannot
 * say. `onTurnOn`, kept the same across renders, runs as they turn on, in the same listener,
 * before React takes away what does not show under them. The stylesheet may have hidden it by then.
 */
export function useForcedColors({
  onTurnOn,
}: {
  onTurnOn?: () => void;
} = {}): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeToForcedColors(() => {
        if (readForcedColors()) {
          onTurnOn?.();
        }
        onStoreChange();
      }),
    [onTurnOn]
  );

  return useSyncExternalStore(subscribe, readForcedColors, readNotForced);
}
