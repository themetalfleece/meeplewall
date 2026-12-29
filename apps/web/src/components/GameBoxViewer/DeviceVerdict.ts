import {
  createThrowawayContext,
  deviceHintsOf,
  inspectDevice,
} from "./GameBoxViewer.data";
import type { DeviceCheck } from "./GameBoxViewer.types";

/**
 * The device check's verdict, taken once per tab and shared by every page kind's store: the game
 * page's box and the collection views ask the same throwaway context once between them. A check
 * that gives no verdict keeps nothing, so the next caller checks again.
 */
export class DeviceVerdict {
  readonly #inspect: () => DeviceCheck | null;
  #verdict: DeviceCheck | null = null;

  constructor({ inspect }: { inspect: () => DeviceCheck | null }) {
    this.#inspect = inspect;
  }

  /** The kept verdict, or a fresh check while none is kept. For a store's `inspectDevice`. */
  read = (): DeviceCheck | null => {
    if (this.#verdict === null) {
      this.#verdict = this.#inspect();
    }

    return this.#verdict;
  };
}

/**
 * The tab's device verdict, which the game page's store and the collection views' share, so the
 * device is checked once per visit whichever page asks first. It lives apart from the viewer's
 * hooks, so the collection page loads none of them.
 */
export const TAB_DEVICE_VERDICT = new DeviceVerdict({
  inspect: () =>
    inspectDevice({
      context: createThrowawayContext(),
      hints: deviceHintsOf(navigator),
    }),
});
