import { clsx } from "clsx";
import badgeStyles from "@/components/Badges/Badges.module.css";
import styles from "./CollectionNav.module.css";
import skeletonStyles from "./CollectionNavSkeleton.module.css";

/**
 * The nav above the game as it stands until it streams in: the back link and a badge, in the
 * nav's own classes. Each line's filler is drawn by the stylesheet at a typical length, so it
 * takes the room the real line does at any width and text size while the page's HTML carries no
 * made-up text for a crawler to read.
 */
export function CollectionNavSkeleton() {
  return (
    <div
      className={clsx(styles.nav, skeletonStyles.skeleton)}
      aria-hidden="true"
    >
      <span className={styles.back}>
        <span className={clsx(skeletonStyles.bar, skeletonStyles.back)} />
      </span>
      <div className={styles.badgeSlot}>
        <ul className={badgeStyles.badges}>
          <li className={clsx(badgeStyles.badge, skeletonStyles.badge)} />
        </ul>
      </div>
    </div>
  );
}
