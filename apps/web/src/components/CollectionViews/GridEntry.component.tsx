import { clsx } from "clsx";
import { BoxFront } from "./BoxFront.component";
import { GRID_IMAGE_SIZES } from "./CollectionViews.constants";
import { entryTokensOf, gridFrontSize } from "./CollectionViews.data";
import { useEntryBox } from "./CollectionViews.hooks";
import styles from "./CollectionViews.module.css";
import type { ViewEntryProps } from "./CollectionViews.types";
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
  openGameId,
}: ViewEntryProps) {
  const { record, isContext } = entry;
  const isOpen = openGameId === record.bggId;
  const { box } = record;
  const tokens = entryTokensOf({ card: record, shelves: query.shelves });
  const { frontImage, wallSlot } = useEntryBox<HTMLSpanElement>({
    record,
    tokens,
    view: "grid",
  });
  const {
    slotRef,
    isDrawn,
    handlePointerEnter,
    handlePointerLeave,
    handleFocus,
    handleBlur,
  } = wallSlot;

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
        <span
          ref={slotRef}
          className={clsx(
            styles.front,
            isContext && styles.context,
            isDrawn && styles.drawn
          )}
          style={gridFrontSize({ box, scale })}
          // `TRAVEL_SLOT_ATTRIBUTE`: the front that travels to the game's stage when it opens.
          data-box-slot=""
          // `SLOT_DRAWN_ATTRIBUTE`: the 3D wall draws its box over this front.
          data-box-drawn={isDrawn ? "" : undefined}
        >
          <BoxFront
            name={record.name}
            year={record.year}
            front={box.front}
            frontImage={frontImage}
            tokens={tokens}
            sizes={GRID_IMAGE_SIZES}
            isEager={isEager}
          />
        </span>
      </div>
      <EntryText
        username={username}
        query={query}
        entry={entry}
        openGameId={openGameId}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    </li>
  );
}
