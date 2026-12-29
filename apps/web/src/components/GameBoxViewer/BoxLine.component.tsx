import { Fragment } from "react";
import { lineParts } from "./GameBoxViewer.data";
import styles from "./GameBoxViewer.module.css";
import type { BoxLineProps } from "./GameBoxViewer.types";

/**
 * The words of the line under the box, a long one in two rows of about the same length, a space
 * between them, so it reads as one sentence. `LineSizers` holds the same rows.
 */
export function BoxLine({ line }: BoxLineProps) {
  return lineParts(line).map((part, index) => (
    <Fragment key={part}>
      {index > 0 && " "}
      <span className={styles.linePart}>{part}</span>
    </Fragment>
  ));
}
