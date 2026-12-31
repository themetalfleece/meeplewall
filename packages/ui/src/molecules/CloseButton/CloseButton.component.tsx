import { XIcon } from "@meeplewall/ui/Icon";
import { clsx } from "clsx";
import styles from "./CloseButton.module.css";
import type { CloseButtonProps } from "./CloseButton.types";

/**
 * The one X that closes what is open over or beside a page: a dialog, a sheet, a pane. Round,
 * outlined and as large as a finger, on the page's own ground so it reads over what scrolls under
 * it.
 */
export function CloseButton({ label, onClick, className }: CloseButtonProps) {
  return (
    <button
      type="button"
      className={clsx(styles.close, className)}
      aria-label={label}
      onClick={onClick}
    >
      <XIcon size={20} aria-hidden="true" />
    </button>
  );
}
