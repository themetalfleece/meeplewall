"use client";

import { clsx } from "clsx";
import { usePressedTag } from "./GameDetail.hooks";
import styles from "./GameDetail.module.css";
import type { TagButtonProps } from "./GameDetail.types";

/**
 * A tag of the game open in a collection. Pressing it filters the collection by it alone, in
 * place of any tags picked before, and the game stays open; it shows as pressed while the
 * collection is filtered by it, and pressing it again takes it off.
 */
export function TagButton({ name, tagId }: TagButtonProps) {
  const { isPicked, handleClick } = usePressedTag(tagId);

  return (
    <button
      type="button"
      className={clsx(styles.tag, styles.tagButton)}
      aria-pressed={isPicked}
      title="Filter the collection by this tag"
      onClick={handleClick}
    >
      {name}
    </button>
  );
}
