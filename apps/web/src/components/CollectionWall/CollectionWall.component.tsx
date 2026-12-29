import { useLayoutEffect } from "react";
import { WallContext } from "./CollectionWall.hooks";
import styles from "./CollectionWall.module.css";
import type { CollectionWallProps } from "./CollectionWall.types";

/**
 * The view with its wall: the host the wall's one canvas goes in, laid over the window's part of
 * the page under the slots that come after it, and the view, whose slots place their boxes on the
 * wall while it is mounted. The host lays out nothing, so the view sits as it would without it. A
 * new order or query moves the slots with no scroll, so the wall draws again once the view is laid
 * out.
 */
export function CollectionWall({
  wall,
  layoutKey,
  children,
}: CollectionWallProps) {
  const { redraw } = wall;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is what says the slots moved.
  useLayoutEffect(() => {
    redraw();
  }, [redraw, layoutKey]);

  return (
    <WallContext value={wall.host}>
      <div
        key={wall.attempt}
        ref={wall.setHostElement}
        className={styles.host}
      />
      {children}
    </WallContext>
  );
}
