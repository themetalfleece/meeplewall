import { useLayoutEffect } from "react";
import { useEntryBox } from "./CollectionViews.hooks";
import type { SpineBoxProps } from "./CollectionViews.types";

/**
 * Stands a spine near the window on the 3D wall, in the slot its link is, and says when the wall
 * draws it. It renders nothing: the link keeps its place, and focus, as the spine nears or leaves
 * the window.
 */
export function SpineBox({
  entry,
  tokens,
  memory,
  slotRef,
  onDrawnChange,
}: SpineBoxProps) {
  const { isDrawn } = useEntryBox({
    record: entry.record,
    tokens,
    view: "spine",
    memory,
    slotRef,
  });

  useLayoutEffect(() => {
    onDrawnChange({ isDrawn });

    return () => onDrawnChange({ isDrawn: false });
  }, [isDrawn, onDrawnChange]);

  return null;
}
