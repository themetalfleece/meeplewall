import { clsx } from "clsx";
import { BoxFront } from "./BoxFront.component";
import { COLUMN_IMAGE_SIZES } from "./CollectionViews.constants";
import {
  columnEntryRoom,
  columnFrontSize,
  entryTokensOf,
} from "./CollectionViews.data";
import { useEntryBox } from "./CollectionViews.hooks";
import styles from "./CollectionViews.module.css";
import type { ViewEntryProps } from "./CollectionViews.types";
import { EntryText } from "./EntryText.component";

/**
 * A base game in the column: its box in the column's slot at the collection's scale, and beside
 * it its name, facts and expansions. The whole card is the name's link, stretched over it, so a
 * click anywhere on it opens the game; the expansions under it are plain names, which open from the game
 * itself. While the view is 3D the box draws over its slot, drifting as the page scrolls and
 * turning a little further while the pointer is over the card or the name has focus, and the flat
 * front hides. The card under the pointer has a faint ground, and with its game open, the name is
 * the current page and the whole entry is marked.
 */
export function ColumnEntry({
  username,
  query,
  entry,
  scale,
  isEager,
  openGameId,
}: ViewEntryProps) {
  const { record, isContext, expansions } = entry;
  const isOpen = openGameId === record.bggId;
  const { box } = record;
  const tokens = entryTokensOf({ card: record, shelves: query.shelves });
  const { frontImage, wallSlot } = useEntryBox<HTMLSpanElement>({
    record,
    tokens,
    view: "column",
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
        styles.columnEntry,
        isOpen && styles.openEntry
      )}
      style={columnEntryRoom({
        box,
        scale,
        expansionCount: expansions.length,
      })}
      data-entry-id={record.bggId}
    >
      <div className={styles.columnSlot}>
        <span
          ref={slotRef}
          className={clsx(
            styles.front,
            isContext && styles.context,
            isDrawn && styles.drawn
          )}
          style={columnFrontSize({ box, scale })}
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
            sizes={COLUMN_IMAGE_SIZES}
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
