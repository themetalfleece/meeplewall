import { ExternalLinkIcon } from "@meeplewall/ui/Icon";
import { NEW_TAB_NOTE } from "./LinkExternal.constants";
import styles from "./LinkExternal.module.css";
import type { NewTabMarkProps } from "./LinkExternal.types";

/**
 * What tells that a link leaves for another site in a new tab, at the end of its text: the icon,
 * as tall as the text, whose name says so to a screen reader.
 */
export function NewTabMark({ isInText = false }: NewTabMarkProps) {
  const icon = (
    <ExternalLinkIcon
      className={styles.icon}
      role="img"
      aria-label={NEW_TAB_NOTE}
      aria-hidden={false}
    />
  );
  if (!isInText) {
    return icon;
  }

  return (
    <span className={styles.tail}>
      {"\u00a0"}
      {icon}
    </span>
  );
}
