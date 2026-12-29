import { Checkbox } from "@meeplewall/ui/molecules/Checkbox";
import { formatCount } from "@/lib/display/format";
import { describeGameCount } from "./CollectionBrowser.data";
import { useTagCheck } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { TagCheckProps } from "./CollectionBrowser.types";

/** One tag's check in the rail's list, with how many games have it. */
export function TagCheck({ tag, isChecked, onToggle }: TagCheckProps) {
  const handleChange = useTagCheck({ tagId: tag.id, onToggle });

  return (
    <li>
      <Checkbox
        id={`rail-tag-${tag.id}`}
        checked={isChecked}
        onChange={handleChange}
        // Named as one string, as a shelf's check is.
        aria-label={`${tag.name}, ${describeGameCount(tag.count)}`}
        label={
          <span className={styles.tagLabel}>
            <span>{tag.name}</span>
            <span className={styles.tagCount} aria-hidden="true">
              {formatCount(tag.count)}
            </span>
          </span>
        }
      />
    </li>
  );
}
