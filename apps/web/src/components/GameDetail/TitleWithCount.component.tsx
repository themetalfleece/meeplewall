import { formatCount } from "@/lib/display/format";
import styles from "./GameDetail.module.css";
import type { TitleWithCountProps } from "./GameDetail.types";

/**
 * A heading's text, then how many items follow in brackets. The space sits in the title's own
 * text node, so the heading's accessible name reads "Expansions (3)" (see `NameWithYear`).
 */
export function TitleWithCount({ title, count }: TitleWithCountProps) {
  return (
    <>
      {`${title} `}
      <span className={styles.count}>({formatCount(count)})</span>
    </>
  );
}
