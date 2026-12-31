import { NEW_TAB_ATTRIBUTES, NEW_TAB_NOTE } from "./LinkExternal.constants";
import styles from "./LinkExternal.module.css";
import type { LinkExternalProps } from "./LinkExternal.types";
import { NewTabMark } from "./NewTabMark.component";

/**
 * A link in text to another site: it opens in a new tab, says so, and ends in the external icon,
 * which never wraps away from the last word. For one drawn as a button, `Button` takes
 * `isExternal`.
 */
export function LinkExternal({
  href,
  children,
  hasIcon = true,
  className,
}: LinkExternalProps) {
  return (
    <a className={className} href={href} {...NEW_TAB_ATTRIBUTES}>
      {children}
      {hasIcon ? (
        <NewTabMark isInText />
      ) : (
        <span className={styles.note}> {NEW_TAB_NOTE}</span>
      )}
    </a>
  );
}
