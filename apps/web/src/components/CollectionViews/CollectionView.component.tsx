import { memo, useRef, useState } from "react";
import {
  type CollectionEntry,
  type CollectionView as CollectionViewName,
  shownView,
} from "@/lib/collection/collection-state";
import type { CollectionCard } from "@/lib/collection/collections";
import { EAGER_ENTRY_COUNT } from "./CollectionViews.constants";
import { useFollowedQuery, useNearRange } from "./CollectionViews.hooks";
import styles from "./CollectionViews.module.css";
import type { CollectionViewProps } from "./CollectionViews.types";
import { ColumnEntry } from "./ColumnEntry.component";
import { GridEntry } from "./GridEntry.component";
import { SpineEntry } from "./SpineEntry.component";

function listClassOf(view: CollectionViewName): string | undefined {
  if (view === "column") {
    return styles.column;
  }
  if (view === "grid") {
    return styles.grid;
  }
  if (view === "spine") {
    return styles.spines;
  }

  const unknownView: never = view;
  throw new Error(`Unknown collection view: ${String(unknownView)}`);
}

/**
 * The open game where it is `entry`'s own or one of its expansions, else null, so a game opening
 * or closing changes the props of only the entries that show it.
 */
function openGameIn({
  entry,
  openGameId,
}: {
  entry: CollectionEntry<CollectionCard>;
  openGameId: number | null;
}): number | null {
  if (openGameId === null) {
    return null;
  }
  if (
    entry.record.bggId === openGameId ||
    entry.expansions.some((expansion) => expansion.bggId === openGameId)
  ) {
    return openGameId;
  }

  return null;
}

// Memoised by hand, so a game opening or closing redraws only its own entry and the one it leaves:
// the React Compiler keeps the list as one piece, not each entry of it.
const MemoColumnEntry = memo(ColumnEntry);
const MemoGridEntry = memo(GridEntry);
const MemoSpineEntry = memo(SpineEntry);

function entryOf(view: CollectionViewName) {
  if (view === "column") {
    return MemoColumnEntry;
  }
  if (view === "grid") {
    return MemoGridEntry;
  }
  if (view === "spine") {
    return MemoSpineEntry;
  }

  const unknownView: never = view;
  throw new Error(`Unknown collection view: ${String(unknownView)}`);
}

/**
 * The base games of the collection's state in its view, in its order, each linked to its page
 * within the collection: the column (the default), the grid or the spine view, drawn flat. Every
 * box of a view is at one scale, so their relative sizes show. The game open beside the collection
 * is marked as the current page, a base game or an expansion. While a game is open the view is
 * beside it or under its sheet, so no cover loads ahead of the game's. Only the entries near the
 * window are built whole: the rest are their text and link, so a collection of thousands sorts and
 * scrolls as a small one does, and their links take up a new state just after the near ones. It is
 * memoised by hand, so a key typed in the rail redraws no entry until the list it shows changes,
 * whether or not the React Compiler could compile its parent.
 */
export const CollectionView = memo(function CollectionView({
  username,
  query,
  entries,
  scale,
  openGameId,
}: CollectionViewProps) {
  const view = shownView(query);
  const Entry = entryOf(view);
  const listRef = useRef<HTMLUListElement>(null);
  const near = useNearRange({ listRef, view, listKey: entries });
  const farQuery = useFollowedQuery(query);
  // The game last open. Its entry stays whole once it closes: its box travels back to it, before
  // the page scrolled to it is measured.
  const [travelledId, setTravelledId] = useState(openGameId);
  if (openGameId !== null && openGameId !== travelledId) {
    setTravelledId(openGameId);
  }

  return (
    <ul ref={listRef} className={listClassOf(view)} aria-label="Games">
      {entries.map((entry, index) => {
        const isNear =
          (near.start <= index && index < near.end) ||
          openGameIn({ entry, openGameId: travelledId }) !== null;

        return (
          <Entry
            key={entry.record.bggId}
            isEager={openGameId === null && index < EAGER_ENTRY_COUNT}
            isNear={isNear}
            username={username}
            query={isNear ? query : farQuery}
            entry={entry}
            scale={scale}
            openGameId={openGameIn({ entry, openGameId })}
          />
        );
      })}
    </ul>
  );
});
