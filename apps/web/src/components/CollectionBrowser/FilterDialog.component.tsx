import { XIcon } from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { clsx } from "clsx";
import {
  hasSearchOrFilter,
  withoutSearchOrFilter,
} from "@/lib/collection/collection-state";
import { routes } from "@/lib/navigation/route-params";
import { FILTER_DIALOG_LABEL, RAIL_IDS } from "./CollectionBrowser.constants";
import { describeGameCount, showGamesLabel } from "./CollectionBrowser.data";
import { useFilterDialogBody } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { FilterDialogProps } from "./CollectionBrowser.types";

/**
 * The phone's dialog of the sort and filters, a sheet from the window's foot. Its title and its
 * foot stay as the controls scroll between them. A control changes the games at once, and the
 * foot's button says how many are left and closes it, as the cross, Escape and a press beside it
 * do. Its count is announced, since the page behind a modal is silent.
 */
export function FilterDialog({
  dialogRef,
  username,
  query,
  gameCount,
  onClearFilters,
  onClose,
  onClosed,
  children,
}: FilterDialogProps) {
  const { titleRef, handleClear } = useFilterDialogBody({
    dialogRef,
    onClearFilters,
  });

  return (
    <dialog
      ref={dialogRef}
      className={clsx(styles.dialog, styles.filterDialog)}
      aria-labelledby={RAIL_IDS.filterDialogTitle}
      closedby="any"
      onClose={onClosed}
    >
      <div className={styles.filterDialogBody}>
        <div className={styles.filterDialogHead}>
          {/* Takes the first focus, so no control is drawn as picked out as it opens. */}
          <h2
            ref={titleRef}
            className={styles.dialogTitle}
            id={RAIL_IDS.filterDialogTitle}
            tabIndex={-1}
          >
            {FILTER_DIALOG_LABEL}
          </h2>
          <button
            className={styles.dialogClose}
            type="button"
            aria-label="Close"
            onClick={onClose}
          >
            <XIcon size={20} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.filterDialogControls}>{children}</div>
        <div className={styles.filterDialogFoot}>
          {username !== null && (
            <a
              className={clsx(
                styles.dialogClear,
                !hasSearchOrFilter(query) && styles.clearIdle
              )}
              href={routes.collectionState({
                username,
                query: withoutSearchOrFilter(query),
              })}
              onClick={handleClear}
            >
              Clear filters
            </a>
          )}
          <Button className={styles.dialogShow} onClick={onClose}>
            {showGamesLabel(gameCount)}
          </Button>
        </div>
        <p className={styles.liveRegion} role="status">
          {gameCount === null ? "" : describeGameCount(gameCount)}
        </p>
      </div>
    </dialog>
  );
}
