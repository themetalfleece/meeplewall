import { SHEET_INITIAL_INDEX } from "./GameSheet.constants";
import type { SheetIndex } from "./GameSheet.types";

/**
 * The phone sheet's height for the visit, in memory only: it opens at the middle height, keeps the
 * height the visitor gave it as games open, change and close, and starts over on a new visit.
 */
export class SheetStore {
  readonly #listeners = new Set<() => void>();
  #index: SheetIndex = SHEET_INITIAL_INDEX;

  /** For `useSyncExternalStore`'s server snapshot: the height every sheet opens at. */
  static getServerSnapshot = (): SheetIndex => SHEET_INITIAL_INDEX;

  /** For `useSyncExternalStore`. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** For `useSyncExternalStore`. */
  getSnapshot = (): SheetIndex => this.#index;

  /** Moves the sheet to the height at `index`. */
  set(index: SheetIndex): void {
    if (index === this.#index) {
      return;
    }
    this.#index = index;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
