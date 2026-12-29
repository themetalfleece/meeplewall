import { useSyncExternalStore } from "react";

/** A phone's width, where the collection's rail stands over its games, not beside them. */
const NARROW_QUERY = "(max-width: 767.98px)";

/** Whether the window is a phone's width now; false where the browser cannot say. */
export function isNarrowScreen(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(NARROW_QUERY).matches
  );
}

function readNotNarrow(): boolean {
  return false;
}

/** Calls `onChange` as the window crosses the width, and returns a way to stop. */
function subscribeToNarrow(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const query = window.matchMedia(NARROW_QUERY);

  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether the window is a phone's width, watched live; false on the server and while the page
 * hydrates, so what differs by it must be hidden by the stylesheet until then.
 */
export function useIsNarrowScreen(): boolean {
  return useSyncExternalStore(subscribeToNarrow, isNarrowScreen, readNotNarrow);
}
