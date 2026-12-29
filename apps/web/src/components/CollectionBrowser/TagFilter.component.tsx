"use client";

import { Button } from "@meeplewall/ui/molecules/Button";
import { RAIL_IDS, TAG_DIALOG_LABEL } from "./CollectionBrowser.constants";
import { useTagFilter } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { TagFilterProps } from "./CollectionBrowser.types";
import { PickedTag } from "./PickedTag.component";
import { TagDialog } from "./TagDialog.component";

/**
 * The rail's filter by tag: the picked ones, each with a button that removes it, and
 * a button that opens the dialog to pick them in.
 */
export function TagFilter({
  tags,
  picked,
  gameCount,
  onToggle,
  onOpen,
}: TagFilterProps) {
  const { dialogRef, openerRef, handleOpen, handleClose, handleRemove } =
    useTagFilter({ onToggle, onOpen });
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
        onClick={handleOpen}
      >
        {TAG_DIALOG_LABEL}
      </Button>
      <TagDialog
        dialogRef={dialogRef}
        tags={tags}
        picked={picked}
        gameCount={gameCount}
        onToggle={onToggle}
        onClose={handleClose}
      />
    </div>
  );
}
