"use client";

import { COLLECTION_SHELVES } from "@meeplewall/db/shelves";
import { clsx } from "clsx";
import { ViewSkeleton } from "@/components/CollectionViews/ViewSkeleton.component";
import { WallSwitchSkeleton } from "@/components/CollectionWall/WallSwitchSkeleton.component";
import { DEFAULT_COLLECTION_QUERY } from "@/lib/collection/collection-state";
import { shelfLabel } from "@/lib/collection/shelves";
import styles from "./CollectionBrowser.module.css";
import type { FilterDisclosure, RailHandlers } from "./CollectionBrowser.types";
import { Rail } from "./Rail.component";
import { ViewPicker } from "./ViewPicker.component";

function ignore(): void {
  // The skeleton's rail is inert: nothing reaches it.
}

const INERT_HANDLERS: RailHandlers = {
  handleShelfToggle: ignore,
  handleSearchChange: ignore,
  handleSearchKeyDown: ignore,
  handleSortChange: ignore,
  handleDirectionClick: ignore,
  handlePlayersChange: ignore,
  handleOptimalPlayersChange: ignore,
  handlePlayTimeChange: ignore,
  handleTagToggle: ignore,
  handleWeightChange: ignore,
  handleRatingChange: ignore,
  handleClearFilters: ignore,
};

const CLOSED_FILTERS: FilterDisclosure = {
  isOpen: false,
  handleToggle: ignore,
  open: ignore,
};

const SKELETON_SHELVES = COLLECTION_SHELVES.map((shelf) => ({
  shelf,
  label: shelfLabel(shelf),
  count: null,
}));

/**
 * The rail and the view as they stand while the collection is read: the same rail, inert and
 * without counts, beside the view picker, the 3D switch's room and the column's skeleton, so little
 * moves when the collection arrives: only the shelves found to hold games add their rows. It links
 * nowhere, since it does not know whose collection it stands for. Without JavaScript it is hidden,
 * as the section's skeleton is.
 */
export function CollectionBrowserSkeleton() {
  return (
    <div
      className={clsx(styles.layout, styles.skeleton)}
      inert
      aria-hidden="true"
    >
      <Rail
        username={null}
        query={DEFAULT_COLLECTION_QUERY}
        shelves={SKELETON_SHELVES}
        tags={null}
        gameCount={0}
        isInteractive={false}
        handlers={INERT_HANDLERS}
        filters={CLOSED_FILTERS}
      />
      <div className={styles.view}>
        <div className={styles.viewBar}>
          <ViewPicker
            username={null}
            query={DEFAULT_COLLECTION_QUERY}
            onPick={ignore}
          />
          <WallSwitchSkeleton />
        </div>
        <ViewSkeleton />
      </div>
    </div>
  );
}
