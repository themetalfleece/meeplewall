"use client";

import { useId } from "react";
import { SHEET_HANDLE_LABEL } from "./GameSheet.constants";
import { useSheetHandle } from "./GameSheet.hooks";
import styles from "./GameSheet.module.css";
import type { SheetHandleProps } from "./GameSheet.types";

/**
 * The phone sheet's handle, in the bar held at the top of the sheet as its content scrolls: a button the
 * width of the sheet that a drag moves the sheet by, and that steps its height when activated or
 * with Up and Down. It says the height it leaves the sheet at. From 1200 px, where the game opens
 * beside the collection, only `children`, what else the bar holds, shows, and focus on it moves to the game's title.
 */
export function SheetHandle({
  sheetRef,
  sheetId,
  onClose,
  children,
}: SheetHandleProps) {
  const heightTextId = useId();
  const handle = useSheetHandle({ sheetRef, onClose });

  return (
    <div className={styles.bar}>
      <button
        ref={handle.handleRef}
        type="button"
        className={styles.handle}
        aria-label={SHEET_HANDLE_LABEL}
        aria-controls={sheetId}
        aria-describedby={heightTextId}
        onPointerDown={handle.handlePointerDown}
        onPointerMove={handle.handlePointerMove}
        onPointerUp={handle.handlePointerUp}
        onPointerCancel={handle.handlePointerCancel}
        onClick={handle.handleClick}
        onKeyDown={handle.handleKeyDown}
      />
      <span id={heightTextId} className={styles.heightText}>
        {handle.heightText}
      </span>
      {children}
    </div>
  );
}
