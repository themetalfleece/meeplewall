import { logWarn } from "./logger.client";

// Module state, so it lasts one page load: a client navigation keeps it, a reload starts afresh.
const warnedStorageKeys = new Set<string>();

/**
 * Logs a browser-storage write the browser refused (storage full, blocked as in private mode, or
 * site data blocked so the storage cannot be reached), once per storage key per page load however
 * often the write is tried, so a visitor dragging a divider on a full disk writes one line, not
 * one a move. The line names the key and carries the browser's error, when there is one; never
 * the value that was being stored.
 */
export function warnStorageWriteFailed({
  storageKey,
  error,
}: {
  storageKey: string;
  /** The browser's error; absent where the storage itself could not be reached. */
  error?: unknown;
}): void {
  if (warnedStorageKeys.has(storageKey)) {
    return;
  }
  warnedStorageKeys.add(storageKey);

  logWarn({
    message: "Browser storage write failed",
    error,
    fields: { storageKey },
  });
}
