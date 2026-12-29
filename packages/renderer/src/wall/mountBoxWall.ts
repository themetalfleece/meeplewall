import type { BoxWallHandle, BoxWallOptions } from "../types.js";
import { BoxWallScene } from "./BoxWallScene.js";

/** The handle of a wall that could not mount: nothing to place or free. */
const INERT_HANDLE: BoxWallHandle = {
  setBox: () => undefined,
  removeBox: () => undefined,
  setLifted: () => undefined,
  setHidden: () => undefined,
  pictureOf: () => null,
  redraw: () => undefined,
  unmount: () => undefined,
};

/**
 * Starts one shared canvas for a collection view's boxes, appended to
 * `container` and laid in the page over the window. The handle places a box over a slot
 * element, takes it away, lifts it, or tears everything down. When the browser
 * cannot create a WebGL context, it reports `"no-webgl"` through `onFailure`,
 * adds nothing to the page and returns a handle that does nothing; it never
 * throws for it.
 */
export function mountBoxWall({
  container,
  options = {},
}: {
  container: HTMLElement;
  options?: BoxWallOptions;
}): BoxWallHandle {
  const renderer = BoxWallScene.createRenderer();
  if (!renderer) {
    options.onFailure?.("no-webgl");
    return INERT_HANDLE;
  }

  let scene: BoxWallScene | null = new BoxWallScene({
    container,
    options,
    renderer,
  });

  return {
    setBox: (placement) => scene?.setBox(placement),
    removeBox: (element) => scene?.removeBox(element),
    setLifted: (lift) => scene?.setLifted(lift),
    setHidden: (hide) => scene?.setHidden(hide),
    pictureOf: (element) => scene?.pictureOf(element) ?? null,
    redraw: () => scene?.redraw(),
    unmount: () => {
      scene?.dispose();
      scene = null;
    },
  };
}
