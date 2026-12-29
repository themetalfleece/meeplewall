import type { BoxWallLoad, MountBoxWall } from "./CollectionWall.types";

const IDLE: BoxWallLoad = { kind: "idle" };
const LOADING: BoxWallLoad = { kind: "loading" };
const FAILED: BoxWallLoad = { kind: "failed" };

/**
 * Loads the wall's code, which brings three.js in its own chunks, once per tab and only when a
 * view turns 3D. A failed load, such as a chunk refused while offline, is a state the view shows
 * as flat covers with a line, and `load` tries again from it with a fresh import, as the game
 * page's `GameBoxLoader` does: `next/dynamic` and `React.lazy` keep a rejected import for good.
 */
export class BoxWallLoader {
  readonly #importMountBoxWall: () => Promise<MountBoxWall>;
  readonly #listeners = new Set<() => void>();
  #snapshot: BoxWallLoad;

  constructor({
    importMountBoxWall,
    loaded = null,
  }: {
    /** Imports the wall's module and returns its mount function. */
    importMountBoxWall: () => Promise<MountBoxWall>;
    /** A mount function already at hand, so the loader starts loaded. */
    loaded?: MountBoxWall | null;
  }) {
    this.#importMountBoxWall = importMountBoxWall;
    this.#snapshot =
      loaded === null ? IDLE : { kind: "loaded", mountBoxWall: loaded };
  }

  /** For `useSyncExternalStore`. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** For `useSyncExternalStore`: the same object until something changes. */
  getSnapshot = (): BoxWallLoad => this.#snapshot;

  /** Starts loading the wall's code, unless it is loading or loaded already. */
  load(): void {
    if (this.#snapshot.kind === "loading" || this.#snapshot.kind === "loaded") {
      return;
    }

    this.#update(LOADING);
    this.#importMountBoxWall().then(
      (mountBoxWall) => this.#update({ kind: "loaded", mountBoxWall }),
      () => this.#update(FAILED)
    );
  }

  #update(snapshot: BoxWallLoad): void {
    this.#snapshot = snapshot;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
