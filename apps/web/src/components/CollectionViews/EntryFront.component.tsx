import { useRef } from "react";
import { clsx } from "clsx";
import { BoxFront } from "./BoxFront.component";
import {
  COLUMN_IMAGE_SIZES,
  GRID_IMAGE_SIZES,
} from "./CollectionViews.constants";
import { useEntryBox } from "./CollectionViews.hooks";
import styles from "./CollectionViews.module.css";
import type { EntryFrontProps } from "./CollectionViews.types";

/**
 * The front of an entry near the window, in the column or the grid: its cover or title card, and
 * its slot on the 3D wall, whose box draws over it while the view is 3D.
 */
export function EntryFront({
  entry,
  tokens,
  view,
  size,
  isEager,
  memory,
  liftRef,
}: EntryFrontProps) {
  const { record, isContext } = entry;
  const slotRef = useRef<HTMLSpanElement>(null);
  const { frontImage, isDrawn } = useEntryBox({
    record,
    tokens,
    view,
    memory,
    slotRef,
    liftRef,
  });

  return (
    <span
      ref={slotRef}
      className={clsx(
        styles.front,
        isContext && styles.context,
        isDrawn && styles.drawn
      )}
      style={size}
      // `TRAVEL_SLOT_ATTRIBUTE`: the front that travels to the game's stage when it opens.
      data-box-slot=""
      // `SLOT_DRAWN_ATTRIBUTE`: the 3D wall draws its box over this front.
      data-box-drawn={isDrawn ? "" : undefined}
    >
      <BoxFront
        name={record.name}
        year={record.year}
        front={record.box.front}
        frontImage={frontImage}
        tokens={tokens}
        sizes={view === "column" ? COLUMN_IMAGE_SIZES : GRID_IMAGE_SIZES}
        isEager={isEager}
      />
    </span>
  );
}
