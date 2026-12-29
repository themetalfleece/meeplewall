import type { GameBoxComponent, GameBoxLoad } from "./GameBoxViewer.types";

const IDLE: GameBoxLoad = { kind: "idle" };
const LOADING: GameBoxLoad = { kind: "loading" };
const FAILED: GameBoxLoad = { kind: "failed" };

/**
 * A task of its own for what follows, so the browser can paint between the chunks running and the
 * box mounting.
 */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Loads the 3D box's component, which brings three.js in its own chunks, once per tab and only
 * when asked. A failed load, such as a chunk refused while offline, is a state the viewer shows
 * as the flat cover with a line, not an error thrown into the page, and `load` tries again from
 * it with a fresh import: `next/dynamic` and `React.lazy` keep a rejected import for good, so a
 * retry through them would never fetch the chunks again. The component is handed on in a task
 * after the one that ran its chunks, since each is long on a slow device.
 */
export class GameBoxLoader {
  readonly #importGameBox: () => Promise<GameBoxComponent>;
  readonly #listeners = new Set<() => void>();
  #snapshot: GameBoxLoad;

  constructor({
    importGameBox,
    loaded = null,
  }: {
    /** Imports the component's module and returns the component. */
    importGameBox: () => Promise<GameBoxComponent>;
    /** A component already at hand, so the loader starts loaded. */
    loaded?: GameBoxComponent | null;
  }) {
    this.#importGameBox = importGameBox;
    this.#snapshot =
      loaded === null ? IDLE : { kind: "loaded", GameBox: loaded };
  }

  /** For `useSyncExternalStore`. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** For `useSyncExternalStore`: the same object until something changes. */
  getSnapshot = (): GameBoxLoad => this.#snapshot;

  /** Starts loading the component, unless it is loading or loaded already. */
  load(): void {
    if (this.#snapshot.kind === "loading" || this.#snapshot.kind === "loaded") {
      return;
    }

    this.#update(LOADING);
    this.#importGameBox().then(
      async (GameBox) => {
        await nextTask();
        this.#update({ kind: "loaded", GameBox });
      },
      () => this.#update(FAILED)
    );
  }

  #update(snapshot: GameBoxLoad): void {
    this.#snapshot = snapshot;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
