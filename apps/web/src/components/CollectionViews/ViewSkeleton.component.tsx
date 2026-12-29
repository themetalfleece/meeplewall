import { SKELETON_SLOT_KEYS } from "./CollectionViews.constants";
import styles from "./CollectionViews.module.css";

/** Empty slots that hold the column's shape while the collection loads. */
export function ViewSkeleton() {
  return (
    <ul className={styles.skeleton} aria-hidden="true">
      {SKELETON_SLOT_KEYS.map((key) => (
        <li key={key} className={styles.skeletonSlot} />
      ))}
    </ul>
  );
}
