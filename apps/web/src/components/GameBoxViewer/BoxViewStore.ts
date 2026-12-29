import type { GameBoxFailure } from "@meeplewall/renderer/types";
import { warnStorageWriteFailed } from "@/lib/errors/storage-write-warning";
import { BOX_VIEW_STORAGE_KEY } from "./GameBoxViewer.constants";
import { parseStoredBoxView } from "./GameBoxViewer.data";
import type {
  BoxViewMode,
  BoxViewSnapshot,
  DeviceCheck,
  StoredBoxView,
} from "./GameBoxViewer.types";

/** Before the page mounts: nothing is known, so the flat view shows. */
export const UNCHECKED_SNAPSHOT: BoxViewSnapshot = {
  device: null,
  choice: null,
  contextLost: false,
  webglFailed: false,
};

/**
 * What decides between the 3D box and the flat cover, for one tab. The device's verdict is taken
 * once per visit and a lost context is kept in memory, so both outlast client navigations and the
 * remount a colour scheme change forces. Choices go to localStorage; where the browser refuses it,
 * they are kept in memory instead, until the browser keeps one again or another tab stores one,
 * and a refused read counts as no choice made.
 */
export class BoxViewStore {
  readonly #storage: () => Storage | null;
  readonly #storageKey: string;
  readonly #inspectDevice: () => DeviceCheck | null;
  readonly #listeners = new Set<() => void>();
  #snapshot: BoxViewSnapshot = UNCHECKED_SNAPSHOT;
  #memoryChoice: StoredBoxView | null = null;

  constructor({
    storage,
    storageKey = BOX_VIEW_STORAGE_KEY,
    inspectDevice,
  }: {
    /** The browser's storage, or null where it is blocked. Called only after mount. */
    storage: () => Storage | null;
    /**
     * Where the choice is kept: the game page's key by default, the collection views' own for
     * theirs, so a choice or a slow verdict on one page kind stays on it.
     */
    storageKey?: string;
    /**
     * Checks the device with a throwaway context, or null when it gives no verdict. Called after
     * mount, until it gives one.
     */
    inspectDevice: () => DeviceCheck | null;
  }) {
    this.#storage = storage;
    this.#storageKey = storageKey;
    this.#inspectDevice = inspectDevice;
  }

  /** The page's localStorage, or null where reading it throws. */
  static browserStorage(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  /**
   * For `useSyncExternalStore`. No storage event is heard while no viewer listens, as after a
   * client navigation away, so the first listener re-reads the choice another tab may have made.
   */
  subscribe = (listener: () => void): (() => void) => {
    const first = this.#listeners.size === 0;
    if (first) {
      window.addEventListener("storage", this.#handleStorage);
    }
    this.#listeners.add(listener);
    if (first) {
      this.#refreshChoice();
    }

    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) {
        window.removeEventListener("storage", this.#handleStorage);
      }
    };
  };

  /** For `useSyncExternalStore`: the same object until something changes. */
  getSnapshot = (): BoxViewSnapshot => this.#snapshot;

  /**
   * Reads the stored choice and checks the device, the first time only. A device the check finds
   * weak, with no choice stored, is stored as the check's choice of the flat cover, so later
   * visits open flat without trying 3D and keep its line. The device is still inspected on each
   * visit, since a browser without WebGL overrides any stored choice. A check with no verdict
   * changes and stores nothing, so the flat cover shows with no switch, as before any check, and
   * the next start checks again.
   */
  start(): void {
    if (this.#snapshot.device !== null) {
      return;
    }

    const device = this.#inspectDevice();
    if (device === null) {
      return;
    }
    const choice = this.#readChoice();
    this.#update({ device, choice });
    if (device.webgl && device.weak && choice === null) {
      this.#record({ mode: "2d", by: "check" });
    }
  }

  /** The visitor's own choice, which every check but missing WebGL then follows. */
  choose(mode: BoxViewMode): void {
    if (mode === "3d") {
      this.#update({ contextLost: false, webglFailed: false });
    }
    this.#record({ mode, by: "visitor" });
  }

  /** The frame-time probe found the device too slow while it drew. */
  reportSlow(): void {
    this.#record({ mode: "2d", by: "check" });
  }

  /**
   * The frame-time probe found the device too slow while another renderer drew beside it, so the
   * frame times were shared. The flat cover and its slow line are kept for this visit only, in
   * memory, until the visitor asks for 3D again or another tab stores a choice; the next visit
   * judges the device again.
   */
  reportSlowForVisit(): void {
    const choice: StoredBoxView = { mode: "2d", by: "check" };
    this.#memoryChoice = choice;
    this.#update({ choice });
  }

  /**
   * The renderer could not show 3D in this tab. Kept for this visit only, until the visitor asks
   * for 3D again. A box it could not lay
   * out is that box's own trouble, which the viewer keeps, so it is not taken here.
   */
  reportFailure(reason: Exclude<GameBoxFailure, "scene-failed">): void {
    if (reason === "no-webgl") {
      this.#update({ webglFailed: true });
      return;
    }
    if (reason === "context-lost") {
      this.#update({ contextLost: true });
      return;
    }

    const unreachable: never = reason;
    throw new Error(`Unhandled box failure: ${String(unreachable)}`);
  }

  // Another tab's `localStorage.clear()` sends a null key, which may have taken the choice too.
  // A choice another tab stored is newer than one this tab could only keep in memory.
  #handleStorage = (event: StorageEvent): void => {
    if (event.key !== null && event.key !== this.#storageKey) {
      return;
    }
    if (this.#readStoredChoice() !== null) {
      this.#memoryChoice = null;
    }
    this.#refreshChoice();
  };

  /** Takes the stored choice again once the device is checked, keeping the snapshot if it is the same. */
  #refreshChoice(): void {
    if (this.#snapshot.device === null) {
      return;
    }

    const choice = this.#readChoice();
    const current = this.#snapshot.choice;
    if (choice?.mode === current?.mode && choice?.by === current?.by) {
      return;
    }
    this.#update({ choice });
  }

  #readChoice(): StoredBoxView | null {
    if (this.#memoryChoice !== null) {
      return this.#memoryChoice;
    }

    return this.#readStoredChoice();
  }

  /** The choice in storage, or null where there is none or it cannot be read. */
  #readStoredChoice(): StoredBoxView | null {
    try {
      const storage = this.#storage();
      return parseStoredBoxView(
        storage === null ? null : storage.getItem(this.#storageKey)
      );
    } catch {
      return null;
    }
  }

  #record(choice: StoredBoxView): void {
    // Once the browser keeps a choice again, storage holds the latest one, other tabs' included.
    this.#memoryChoice = this.#write(choice) ? null : choice;
    this.#update({ choice });
  }

  /** Whether the browser kept the choice. A refused write is logged once a page. */
  #write(choice: StoredBoxView): boolean {
    try {
      const storage = this.#storage();
      if (storage === null) {
        warnStorageWriteFailed({ storageKey: this.#storageKey });
        return false;
      }
      storage.setItem(this.#storageKey, JSON.stringify(choice));
      return true;
    } catch (error) {
      warnStorageWriteFailed({ storageKey: this.#storageKey, error });
      return false;
    }
  }

  #update(change: Partial<BoxViewSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
