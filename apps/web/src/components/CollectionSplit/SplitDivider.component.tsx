"use client";

import { DIVIDER_LABEL } from "./CollectionSplit.constants";
import {
  canMoveShare,
  dividerValueText,
  roundShare,
} from "./CollectionSplit.data";
import { useSplitDivider } from "./CollectionSplit.hooks";
import styles from "./CollectionSplit.module.css";
import type { SplitDividerProps } from "./CollectionSplit.types";

/**
 * The divider between the collection's view and the game's pane: a focusable vertical separator
 * whose value is the pane's share of the room beside the rail, moved by a drag, a click or the
 * arrow keys. Where the room leaves the pane no travel it is a plain rule.
 */
export function SplitDivider({ paneId, paneRef }: SplitDividerProps) {
  const divider = useSplitDivider(paneRef);
  if (!canMoveShare(divider.limits)) {
    // The room gives the pane no travel: a plain rule, with nothing to focus or move.
    return (
      // biome-ignore lint/a11y/useSemanticElements: the same element as the moving divider, measured through its ref and drawn by its pseudo-element line.
      <div
        ref={divider.dividerRef}
        className={styles.divider}
        role="separator"
        aria-orientation="vertical"
      />
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> takes no focus, value or keys; a focusable separator is a widget.
    <div
      ref={divider.dividerRef}
      className={styles.divider}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={DIVIDER_LABEL}
      aria-controls={paneId}
      aria-valuenow={roundShare(divider.share)}
      aria-valuemin={divider.limits.min}
      aria-valuemax={divider.limits.max}
      aria-valuetext={dividerValueText(divider.share)}
      onKeyDown={divider.handleKeyDown}
      onPointerDown={divider.handlePointerDown}
      onPointerMove={divider.handlePointerMove}
      onPointerUp={divider.handlePointerEnd}
      onPointerCancel={divider.handlePointerEnd}
      onLostPointerCapture={divider.handlePointerEnd}
    />
  );
}
