import { describePosition, loadCollectionNavEntry } from "./CollectionNav.data";
import styles from "./CollectionNav.module.css";
import type { CollectionNavProps } from "./CollectionNav.types";
import { NeighbourLink } from "./NeighbourLink.component";

/**
 * The game's place in the order it was opened in and the previous and next games, after the
 * game. Every link carries the collection's state. Nothing for a game that is not a base game in
 * the collection, such as an expansion, which has no place in the order.
 */
export async function CollectionPager({
  params,
  searchParams,
}: CollectionNavProps) {
  const { entry } = await loadCollectionNavEntry({ params, searchParams });
  if (entry === null) {
    return null;
  }

  const { displayName } = entry;

  return (
    <nav
      className={styles.nav}
      aria-label={`${displayName}'s collection order`}
    >
      <p className={styles.position}>{describePosition(entry)}</p>
      <div className={styles.neighbours}>
        {entry.previous !== null && (
          <NeighbourLink
            username={displayName}
            query={entry.query}
            neighbour={entry.previous}
            side="previous"
          />
        )}
        {entry.next !== null && (
          <NeighbourLink
            username={displayName}
            query={entry.query}
            neighbour={entry.next}
            side="next"
          />
        )}
      </div>
    </nav>
  );
}
