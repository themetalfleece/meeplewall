import type { GameBoxHandle, GameBoxInput, GameBoxOptions } from "../types.js";
import { GameBoxScene } from "./GameBoxScene.js";

/** The handle of a box that could not mount: nothing to update or free. */
const INERT_HANDLE: GameBoxHandle = {
  update: () => undefined,
  step: () => undefined,
  restartSwing: () => undefined,
  unmount: () => undefined,
};

/**
 * Renders a game's box into `element`, sized to fill it. The returned handle
 * swaps the game in place, steps the view as a key would, or tears everything
 * down. When the browser cannot
 * create a WebGL context, it reports `"no-webgl"` through `onFailure`, adds
 * nothing to the page and returns a handle that does nothing; it never throws
 * for it. Each call reports it, so a caller that mounts twice, as a strict-mode
 * remount does, guards its own `onFailure`; the `GameBox` component does. A
 * game it cannot lay out, such as one with a zero dimension, throws, after the
 * canvas and its context are freed.
 */
export function mountGameBox({
  element,
  game,
  options = {},
}: {
  element: HTMLElement;
  game: GameBoxInput;
  options?: GameBoxOptions;
}): GameBoxHandle {
  const renderer = GameBoxScene.createRenderer();
  if (!renderer) {
    options.onFailure?.("no-webgl");
    return INERT_HANDLE;
  }

  let scene: GameBoxScene | null = new GameBoxScene({
    element,
    game,
    options,
    renderer,
  });

  return {
    update: (next) => scene?.update(next),
    step: (action) => scene?.step(action),
    restartSwing: () => scene?.restartSwing(),
    unmount: () => {
      scene?.dispose();
      scene = null;
    },
  };
}
