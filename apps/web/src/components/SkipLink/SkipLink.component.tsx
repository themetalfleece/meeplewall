"use client";

import { MAIN_CONTENT_ID } from "./SkipLink.constants";
import { useSkipLink } from "./SkipLink.hooks";
import styles from "./SkipLink.module.css";

/**
 * The first stop in the page's tab order, shown only once it has focus: it skips the header to
 * the games on a collection, to the game's title with a game open, and to the main content on
 * any other page. Followed without scripts it is a plain link to the target's fragment; with them
 * it moves focus there without writing the fragment into the address.
 */
export function SkipLink() {
  const { target, handleClick } = useSkipLink();

  return (
    <a className={styles.skipLink} href={`#${target.id}`} onClick={handleClick}>
      {target.label}
    </a>
  );
}

/** The skip link before the route is known, which leads to the main content. */
export function SkipLinkFallback() {
  return (
    <a className={styles.skipLink} href={`#${MAIN_CONTENT_ID}`}>
      Skip to the content
    </a>
  );
}
