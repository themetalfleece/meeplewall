import styles from "./HomeShelf.module.css";

/** One per box the stylesheet draws. */
const BOXES = ["first", "second", "third", "fourth", "fifth", "sixth"];

/**
 * A row of blank boxes on a shelf, in the shelves' colours: what a collection looks like, before
 * the visitor has opened one. Decoration, so assistive technology skips it, and drawn by the
 * stylesheet alone, so it costs the page no image and no script.
 */
export function HomeShelf() {
  return (
    <div className={styles.shelf} aria-hidden="true">
      {BOXES.map((box) => (
        <span key={box} className={styles.box} />
      ))}
    </div>
  );
}
