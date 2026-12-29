import { clsx } from "clsx";
import styles from "./GameBoxViewer.module.css";

/** The class that draws each label in `SWITCH_LABELS`, in the same order. */
const SWITCH_SIZER_CLASSES = [
  styles.showFlatSizer,
  styles.cancel3dSizer,
  styles.try3dSizer,
];

/**
 * Every label the switch can show, laid out unseen in its place, so its room is as wide as the
 * longest from the server render on. The stylesheet draws their words, so the page's text holds
 * no label the switch is not showing.
 */
export function SwitchSizers() {
  return SWITCH_SIZER_CLASSES.map((className) => (
    <span
      key={className}
      className={clsx(styles.switchSizer, className)}
      aria-hidden="true"
    />
  ));
}
