import { Checkbox } from "@meeplewall/ui/molecules/Checkbox";
import { shelfSlug } from "@/lib/collection/shelves";
import { formatCount } from "@/lib/display/format";
import { describeGameCount } from "./CollectionBrowser.data";
import { useShelfCheck } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { ShelfCheckProps } from "./CollectionBrowser.types";

/** One shelf's check in the rail, in the shelf's colour, with its count of base games. */
export function ShelfCheck({ shelf, isChecked, onToggle }: ShelfCheckProps) {
  const slug = shelfSlug(shelf.shelf);
  const handleChange = useShelfCheck({ shelf, onToggle });

  return (
    <li className={styles.shelf} data-shelf={slug}>
      <Checkbox
        id={`rail-shelf-${slug}`}
        checked={isChecked}
        onChange={handleChange}
        // Named as one string, "Owned, 3 games": a hidden part of the label would read with a
        // space before its comma.
        aria-label={
          shelf.count === null
            ? undefined
            : `${shelf.label}, ${describeGameCount(shelf.count)}`
        }
        label={
          <span className={styles.shelfLabel}>
            <span>{shelf.label}</span>
            <span className={styles.shelfCount} aria-hidden="true">
              {shelf.count === null ? null : formatCount(shelf.count)}
            </span>
          </span>
        }
      />
    </li>
  );
}
