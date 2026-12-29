import { clsx } from "clsx";
import styles from "./CollectionWall.module.css";

/** The class that draws each line in `WALL_LINE_SIZERS`, in the same order. */
const LINE_SIZER_CLASSES = [
  styles.loading3dSizer,
  styles.slowDeviceSizer,
  styles.contextLostSizer,
  styles.loadFailedSizer,
];

/**
 * Every line a view that can still turn 3D may come to show, laid out unseen in the line's room,
 * so the room is as tall as the tallest of them. The stylesheet draws their words, so the page's
 * text, which a crawler reads whether or not it applies the styles, holds none of them.
 */
export function WallLineSizers() {
  return LINE_SIZER_CLASSES.map((className) => (
    <span
      key={className}
      className={clsx(styles.lineSizer, className)}
      aria-hidden="true"
    />
  ));
}
