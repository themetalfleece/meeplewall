import { clsx } from "clsx";
import { useBoxLift } from "@/components/CollectionWall/CollectionWall.hooks";
import {
  columnEntryRoom,
  columnFrontSize,
  entryTokensOf,
} from "./CollectionViews.data";
import styles from "./CollectionViews.module.css";
import type { ViewEntryProps } from "./CollectionViews.types";
import { EntrySlot } from "./EntrySlot.component";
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
  isNear,
  openGameId,
}: ViewEntryProps) {
  const { record, expansions } = entry;
  const isOpen = openGameId === record.bggId;
  const { box } = record;
  const tokens = entryTokensOf({ card: record, shelves: query.shelves });
  const size = columnFrontSize({ box, scale });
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
        <EntrySlot
          entry={entry}
          tokens={tokens}
          view="column"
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
