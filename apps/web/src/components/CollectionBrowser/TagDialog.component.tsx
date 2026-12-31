import { Button } from "@meeplewall/ui/molecules/Button";
import { CloseButton } from "@meeplewall/ui/molecules/CloseButton";
import { TextInput } from "@meeplewall/ui/molecules/TextInput";
import { clsx } from "clsx";
import {
  CLOSE_DIALOG_LABEL,
  RAIL_IDS,
  TAG_DIALOG_LABEL,
} from "./CollectionBrowser.constants";
import { describeTagCount, describeTagPicks } from "./CollectionBrowser.data";
import { useTagSearch } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { TagDialogProps } from "./CollectionBrowser.types";
import { TagCheck } from "./TagCheck.component";

/**
 * The tag filter's dialog: a check per tag of the shown shelves' games with its count,
 * under a field that narrows them by name, typos forgiven. The picked ones stay listed whatever
 * the field holds, so each can be unpicked. A tick filters the games at once, and the line at the
 * foot says how many are left, since the page behind a modal is silent. How many tags are
 * listed is announced once typing pauses. The search's text goes as the dialog closes.
 */
export function TagDialog({
  dialogRef,
  tags,
  picked,
  gameCount,
  onToggle,
  onClose,
  onClosed,
}: TagDialogProps) {
  const {
    titleRef,
    searchRef,
    search,
    listed,
    announcement,
    handleSearchChange,
    handleToggle,
    handleClosed,
  } = useTagSearch({ dialogRef, tags, picked, onToggle, onClosed });

  return (
    <dialog
      ref={dialogRef}
      className={clsx(styles.dialog, styles.tagDialog)}
      aria-labelledby={RAIL_IDS.tagDialogTitle}
      closedby="any"
      onClose={handleClosed}
    >
      <div className={styles.tagDialogBody}>
        <div className={styles.tagDialogHead}>
          {/* Takes the first focus on a touch screen, in place of the field (`useTagDialog`). */}
          <h2
            ref={titleRef}
            className={styles.dialogTitle}
            id={RAIL_IDS.tagDialogTitle}
            tabIndex={-1}
          >
            {TAG_DIALOG_LABEL}
          </h2>
          <CloseButton label={CLOSE_DIALOG_LABEL} onClick={onClose} />
        </div>
        <TextInput
          ref={searchRef}
          id={RAIL_IDS.tagSearch}
          type="search"
          label="Find a tag"
          value={search}
          onChange={handleSearchChange}
          autoComplete="off"
          spellCheck={false}
        />
        {listed.length === 0 ? (
          <p className={styles.tagNone}>
            {search.trim() === ""
              ? "These games have no tags on BGG."
              : "No tag has that name."}
          </p>
        ) : (
          <ul className={styles.tagList}>
            {listed.map((tag) => (
              <TagCheck
                key={tag.id}
                tag={tag}
                isChecked={picked.includes(tag.id)}
                onToggle={handleToggle}
              />
            ))}
          </ul>
        )}
        <div className={styles.tagDialogFoot}>
          <p className={styles.hint} role="status">
            {describeTagPicks({ pickedCount: picked.length, gameCount })}
          </p>
          <Button onClick={onClose}>Done</Button>
        </div>
        <p className={styles.liveRegion} role="status">
          {announcement === null ? "" : describeTagCount(announcement)}
        </p>
      </div>
    </dialog>
  );
}
