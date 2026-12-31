import { clsx } from "clsx";
import { useBoxLift } from "@/components/CollectionWall/CollectionWall.hooks";
import { entryTokensOf, gridFrontSize } from "./CollectionViews.data";
import styles from "./CollectionViews.module.css";
import type { ViewEntryProps } from "./CollectionViews.types";
import { EntrySlot } from "./EntrySlot.component";
import { EntryText } from "./EntryText.component";

/**
 * A base game in the grid: its box facing front at the foot of a square cell, at the scale that
 * fits the collection's largest front to a cell, then its name, facts and expansions. The card
 * works as the column's does: the whole of it is the name's link, stretched over it, the
 * expansions on it are plain names, and it has the same grounds under the pointer and while its
 * game is open. While the view is 3D the box draws over its slot, turning a little while the
 * pointer is over the card or the name has focus, and the flat front hides.
 */
export function GridEntry({
  username,
  query,
  entry,
  scale,
  isEager,
  isNear,
  openGameId,
}: ViewEntryProps) {
  const { record } = entry;
  const isOpen = openGameId === record.bggId;
  const { box } = record;
  const tokens = entryTokensOf({ card: record, shelves: query.shelves });
  const size = gridFrontSize({ box, scale });
  const {
    liftRef,
    handlePointerEnter,
    handlePointerLeave,
    handleFocus,
    handleBlur,
  } = useBoxLift();

  return (
    <li
      className={clsx(
        styles.cardEntry,
        styles.gridEntry,
        isOpen && styles.openEntry
      )}
      data-entry-id={record.bggId}
    >
      <div className={styles.gridCell}>
        <EntrySlot
          entry={entry}
          tokens={tokens}
          view="grid"
          size={size}
          isEager={isEager}
          isNear={isNear}
          liftRef={liftRef}
        />
      </div>
      <EntryText
        username={username}
        query={query}
        entry={entry}
        openGameId={openGameId}
        isNear={isNear}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    </li>
  );
}
