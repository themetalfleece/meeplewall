import { clsx } from "clsx";
import styles from "./CollectionNav.module.css";
import skeletonStyles from "./CollectionNavSkeleton.module.css";

/**
 * The pager after the game as it stands until it streams in: the position line and both
 * neighbour cards, in the pager's own classes, with fillers the stylesheet draws as
 * `CollectionNavSkeleton`'s are.
 */
export function CollectionPagerSkeleton() {
  return (
    <div
      className={clsx(styles.nav, skeletonStyles.skeleton)}
      aria-hidden="true"
    >
      <p className={styles.position}>
        <span className={clsx(skeletonStyles.bar, skeletonStyles.position)} />
      </p>
      <div className={styles.neighbours}>
        <span className={styles.neighbour} data-direction="previous">
          <span className={clsx(styles.direction, skeletonStyles.previous)} />
          <span
            className={clsx(styles.neighbourName, skeletonStyles.neighbourName)}
          />
        </span>
        <span className={styles.neighbour} data-direction="next">
          <span className={clsx(styles.direction, skeletonStyles.next)} />
          <span
            className={clsx(styles.neighbourName, skeletonStyles.neighbourName)}
          />
        </span>
      </div>
    </div>
  );
}
