"use client";

import { XIcon } from "@meeplewall/ui/Icon";
import { CLOSE_GAME_LABEL } from "./GameSheet.constants";
import { useCloseGameButton } from "./GameSheet.hooks";
import styles from "./GameSheet.module.css";
import type { CloseGameButtonProps } from "./GameSheet.types";

/**
 * The X in the open game's top corner, in reach as the game scrolls, which closes it back to the
 * collection. A key closes it at once, with no slide and no travelling box.
 */
export function CloseGameButton({ onClose }: CloseGameButtonProps) {
  const { handleClick } = useCloseGameButton({ onClose });

  return (
    <button
      type="button"
      className={styles.close}
      aria-label={CLOSE_GAME_LABEL}
      onClick={handleClick}
    >
      <XIcon size={20} aria-hidden="true" />
    </button>
  );
}
