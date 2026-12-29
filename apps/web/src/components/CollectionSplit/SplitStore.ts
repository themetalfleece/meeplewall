import { warnStorageWriteFailed } from "@/lib/errors/storage-write-warning";
import { SPLIT_SHARE, SPLIT_STORAGE_KEY } from "./CollectionSplit.constants";
import {
  parseSplitCookie,
  parseStoredShare,
  roundShare,
  splitCookieOf,
} from "./CollectionSplit.data";
import type { SplitCookieJar } from "./CollectionSplit.types";

/**
 * The game pane's share of the room beside the rail, for one tab: read from the device's storage,
 * or else its cookie, the first time it is asked for, after the page mounts, moved by the divider,
 * and kept in both when a move ends, the cookie so the server renders the next page at it.
 * Storage wins: a share found there with no cookie, or a cookie holding another share, is
 * written to the cookie once, so the next page opens at it. A browser that refuses both keeps
 * the share for the visit only.
 */
export class SplitStore {
  readonly #storage: () => Storage | null;
  readonly #storageKey: string;
  readonly #cookies: SplitCookieJar;
  readonly #listeners = new Set<() => void>();
  /** Null until the stored share is first read. */
  #share: number | null = null;

  constructor({
    storage,
    storageKey = SPLIT_STORAGE_KEY,
    cookies,
  }: {
    /** The browser's storage, or null where it is blocked. Called only after mount. */
    storage: () => Storage | null;
    storageKey?: string;
    /** The page's cookies. Called only after mount. */
    cookies: SplitCookieJar;
  }) {
    this.#storage = storage;
    this.#storageKey = storageKey;
    this.#cookies = cookies;
  }

  /**
   * For `useSyncExternalStore`'s server snapshot: none, since the server cannot read the device's
   * storage. The server streams the share its cookie holds as a style rule instead.
   */
  static getServerSnapshot = (): null => null;

  /** For `useSyncExternalStore`. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** For `useSyncExternalStore`: the share now, the stored one or the default the first time. */
  getSnapshot = (): number => {
    if (this.#share === null) {
      this.#share = this.#readStored() ?? SPLIT_SHARE.initial;
    }

    return this.#share;
  };

  /** Moves the pane to `share`, for this tab, without keeping it yet. */
  set(share: number): void {
    const next = roundShare(share);
    if (next === this.#share) {
      return;
    }
    this.#share = next;
    for (const listener of this.#listeners) {
      listener();
    }
  }

  /**
   * Keeps the share on the device for the next visit; a refused write keeps it for this one, and
   * is logged once a page.
   */
  save(): void {
    const share = this.getSnapshot();
    try {
      const storage = this.#storage();
      if (storage === null) {
        warnStorageWriteFailed({ storageKey: this.#storageKey });
      } else {
        storage.setItem(this.#storageKey, String(share));
      }
    } catch (error) {
      // Storage is full or blocked: the cookie may still hold it.
      warnStorageWriteFailed({ storageKey: this.#storageKey, error });
    }
    this.#writeCookie(share);
  }

  #readStored(): number | null {
    const stored = this.#readStorage();
    const cookie = this.#readCookie();
    if (stored !== null && stored !== cookie) {
      this.#writeCookie(stored);
    }
    if (stored !== null) {
      return stored;
    }

    return cookie;
  }

  #writeCookie(share: number): void {
    try {
      this.#cookies.write(splitCookieOf(share));
    } catch {
      // Cookies are blocked: the split still holds for this visit.
    }
  }

  #readStorage(): number | null {
    try {
      const storage = this.#storage();
      return parseStoredShare(
        storage === null ? null : storage.getItem(this.#storageKey)
      );
    } catch {
      return null;
    }
  }

  #readCookie(): number | null {
    try {
      return parseSplitCookie(this.#cookies.read());
    } catch {
      return null;
    }
  }
}
