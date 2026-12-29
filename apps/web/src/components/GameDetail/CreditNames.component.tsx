"use client";

import { useId } from "react";
import { useExpanded } from "./GameDetail.hooks";
import styles from "./GameDetail.module.css";
import type { CreditNamesProps } from "./GameDetail.types";

/**
 * A credit's names, the first `visibleCount` of them shown and the rest behind an "and N more"
 * button that expands them. The hidden names are in the page, so crawlers read them too.
 */
export function CreditNames({ names, visibleCount }: CreditNamesProps) {
  const restId = useId();
  const { expanded, handleToggle } = useExpanded();
  const shown = names.slice(0, visibleCount);
  const rest = names.slice(visibleCount);

  return (
    <>
      {shown.join(", ")}
      {rest.length > 0 && (
        <>
          <span id={restId} hidden={!expanded}>
            , {rest.join(", ")}
          </span>{" "}
          <button
            type="button"
            className={styles.more}
            aria-expanded={expanded}
            aria-controls={restId}
            onClick={handleToggle}
          >
            {expanded ? "Show fewer" : `and ${rest.length} more`}
          </button>
        </>
      )}
    </>
  );
}
