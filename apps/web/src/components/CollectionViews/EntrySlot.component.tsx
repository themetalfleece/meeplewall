import { clsx } from "clsx";
import { useCoverMemory } from "./CollectionViews.hooks";
import styles from "./CollectionViews.module.css";
import type { EntrySlotProps } from "./CollectionViews.types";
import { EntryFront } from "./EntryFront.component";

/**
 * The room a column or grid entry's box takes: its front near the window, and the same room empty
 * away from it.
 */
export function EntrySlot({ isNear, ...front }: EntrySlotProps) {
  const { entry, size } = front;
  const memory = useCoverMemory(entry.record.box.front);
  if (isNear) {
    return <EntryFront {...front} memory={memory} />;
  }

  return (
    <span
      className={clsx(styles.front, entry.isContext && styles.context)}
      style={size}
    />
  );
}
