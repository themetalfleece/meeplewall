import { clsx } from "clsx";
import styles from "./GameBoxViewer.module.css";

/** The class that draws each line in `FLAT_LINES`, in the same order. */
const LINE_SIZER_CLASSES = [
  styles.slowDeviceSizer,
  styles.noWebglSizer,
  styles.contextLostSizer,
  styles.loadFailedSizer,
  styles.coverFailedSizer,
  styles.drawFailedSizer,
  styles.loading3dSizer,
  styles.ready3dSizer,
];

/**
 * Every line the box can show under it, laid out unseen in the line's room, so the room is as
 * tall as the tallest of them from the server render on. The stylesheet draws their words, so the
 * page's text, which a crawler reads whether or not it applies the styles, holds none of them.
 */
export function LineSizers() {
  return LINE_SIZER_CLASSES.map((className) => (
    <span
      key={className}
      className={clsx(styles.lineSizer, className)}
      aria-hidden="true"
    />
  ));
}
