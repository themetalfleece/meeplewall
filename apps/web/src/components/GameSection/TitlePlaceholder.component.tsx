"use client";

import { SLUG_TITLE_SCRIPT } from "@/lib/game/game-link";
import { useExpectedTitle } from "./GameSection.hooks";
import styles from "./GameSection.module.css";
import type { TitlePlaceholderProps } from "./GameSection.types";

/**
 * Where a game's title will stand, a bar as long as the title on as many lines, so the facts below
 * hold still as it arrives. The words are there unseen; with none known it is one short bar.
 */
export function TitlePlaceholder({ pathname }: TitlePlaceholderProps) {
  const title = useExpectedTitle(pathname);

  return (
    // `PANE_TITLE_ATTRIBUTE`: where the game's title will stand.
    <div className={styles.title} data-pane-title="">
      <span className={styles.titleText}>{title}</span>
      {/* In the server's HTML alone, where it runs before the first paint. */}
      {typeof window === "undefined" ? (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: a constant, with nothing from outside in it.
        <script dangerouslySetInnerHTML={{ __html: SLUG_TITLE_SCRIPT }} />
      ) : null}
    </div>
  );
}
