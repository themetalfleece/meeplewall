import { Button } from "@meeplewall/ui/molecules/Button";
import { RAIL_IDS, TAG_DIALOG_LABEL } from "./CollectionBrowser.constants";
import { useTagRemover } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { TagFilterProps } from "./CollectionBrowser.types";
import { PickedTag } from "./PickedTag.component";

/**
 * The filter by tag: the picked ones, each with a button that removes it, and the button that
 * opens the dialog to pick them in, which the rail holds (`TagDialog`).
 */
export function TagFilter({
  tags,
  picked,
  onToggle,
  openerRef,
  onOpen,
}: TagFilterProps) {
  const handleRemove = useTagRemover({ onToggle, openerRef });
  const pickedTags = tags.filter(({ id }) => picked.includes(id));

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, and this holds tags and a button.
    <div className={styles.tags} role="group" aria-labelledby={RAIL_IDS.tags}>
      <span className={styles.legend} id={RAIL_IDS.tags}>
        Tags
      </span>
      {pickedTags.length > 0 && (
        <ul className={styles.pickedTags}>
          {pickedTags.map((tag) => (
            <PickedTag key={tag.id} tag={tag} onRemove={handleRemove} />
          ))}
        </ul>
      )}
      <Button
        ref={openerRef}
        className={styles.tagOpener}
        appearance="secondary"
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        {TAG_DIALOG_LABEL}
      </Button>
    </div>
  );
}
