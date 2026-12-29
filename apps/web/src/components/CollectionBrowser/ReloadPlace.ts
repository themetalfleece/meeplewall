import { holdInWindow } from "@/lib/navigation/hold-in-window";
import type { ReloadPlace } from "./CollectionBrowser.types";

/** The field of the history entry's state the place is kept in, beside the router's own fields. */
const PLACE_STATE_KEY = "meeplewallPlace";

/** A view's base games, without the expansions listed inside them. */
const ENTRY_SELECTOR = "[data-entry-id]:not([data-entry-id] [data-entry-id])";

function historyFields(): Record<string, unknown> {
  const state: unknown = window.history.state;

  return typeof state === "object" && state !== null ? { ...state } : {};
}

function parsePlace(value: unknown): ReloadPlace | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  if (!("entryId" in value) || !("top" in value)) {
    return null;
  }
  const { entryId, top } = value;
  if (typeof entryId !== "string" || typeof top !== "number") {
    return null;
  }

  return { entryId, top };
}

/**
 * The first game showing in the window, which starts under its top where that falls between two
 * rows, or null while the list's start is in the window or the list is empty.
 */
function placeIn(view: HTMLElement): ReloadPlace | null {
  const entries = view.querySelectorAll<HTMLElement>(ENTRY_SELECTOR);
  for (const [index, entry] of entries.entries()) {
    const { top, bottom } = entry.getBoundingClientRect();
    if (bottom > 0) {
      const { entryId } = entry.dataset;
      const isListStart = index === 0 && top >= 0;
      return entryId === undefined || isListStart ? null : { entryId, top };
    }
  }

  return null;
}

/**
 * Notes the game at the window's top in the page's own history entry, so a reload can find it, or
 * drops the last one noted while the list's start is in the window. Nothing is stored on the
 * device, and the entry goes with its tab.
 */
export function keepReloadPlace(view: HTMLElement): void {
  const { [PLACE_STATE_KEY]: kept, ...rest } = historyFields();
  const place = placeIn(view);
  if (place !== null) {
    window.history.replaceState({ ...rest, [PLACE_STATE_KEY]: place }, "");
  } else if (kept !== undefined) {
    window.history.replaceState(rest, "");
  }
}

/**
 * Puts the game a reload kept back where it was in the window, and drops the note, which the next
 * rest writes anew. A game the list no longer shows leaves the page as it is.
 */
export function returnToReloadPlace(view: HTMLElement): void {
  const { [PLACE_STATE_KEY]: kept, ...rest } = historyFields();
  const place = parsePlace(kept);
  if (place === null) {
    return;
  }
  window.history.replaceState(rest, "");
  for (const entry of view.querySelectorAll<HTMLElement>(ENTRY_SELECTOR)) {
    if (entry.dataset.entryId === place.entryId) {
      holdInWindow({ element: entry, top: place.top });
      return;
    }
  }
}
