import { XIcon } from "@meeplewall/ui/Icon";
import { useTagRemoval } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { PickedTagProps } from "./CollectionBrowser.types";

/** One picked tag in the rail, with a button that takes it out of the filter. */
export function PickedTag({ tag, onRemove }: PickedTagProps) {
  const handleRemove = useTagRemoval({
    tagId: tag.id,
    onRemove,
  });

  return (
    <li className={styles.pickedTag}>
      <span>{tag.name}</span>
      <button
        type="button"
        className={styles.tagRemove}
        aria-label={`Remove ${tag.name}`}
        onClick={handleRemove}
      >
        <XIcon size={16} />
      </button>
    </li>
  );
}
