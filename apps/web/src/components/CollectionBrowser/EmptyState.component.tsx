import { LinkExternal } from "@meeplewall/ui/atoms/LinkExternal";
import { Button } from "@meeplewall/ui/molecules/Button";
import { externalLinks } from "@/lib/navigation/external-links";
import styles from "./CollectionBrowser.module.css";
import type { EmptyStateProps } from "./CollectionBrowser.types";

/**
 * What the view says in place of its games: that the chosen shelves hold none, with the way to
 * the collection on BoardGameGeek, or that the search and filters leave none, with a way to clear
 * them.
 */
export function EmptyState({
  kind,
  username,
  clearHref,
  onClear,
}: EmptyStateProps) {
  if (kind === "shelves") {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyMessage}>No games on these shelves yet.</p>
        <LinkExternal
          className={styles.emptyLink}
          href={externalLinks.bggCollection(username)}
        >
          {`${username}'s collection on BoardGameGeek`}
        </LinkExternal>
      </div>
    );
  }
  if (kind === "filters") {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyMessage}>No games match these filters.</p>
        <Button href={clearHref} onClick={onClear} appearance="secondary">
          Clear filters
        </Button>
      </div>
    );
  }

  const unknownKind: never = kind;
  throw new Error(`Unknown empty state: ${String(unknownKind)}`);
}
