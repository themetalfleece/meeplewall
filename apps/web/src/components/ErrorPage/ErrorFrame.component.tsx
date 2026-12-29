import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import styles from "./ErrorPage.module.css";
import type { ErrorFrameProps } from "./ErrorPage.types";

/**
 * The outer element of an error or not-found page: the page's one `main`, or, in a collection's
 * game pane, a section named by its heading, since the collection's layout already holds the
 * `main`.
 */
export function ErrorFrame({ frame, titleId, children }: ErrorFrameProps) {
  if (frame === "page") {
    return (
      <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
        {children}
      </main>
    );
  }
  if (frame === "pane") {
    return (
      <section className={styles.region} aria-labelledby={titleId}>
        {children}
      </section>
    );
  }

  const unknownFrame: never = frame;
  throw new Error(`Unknown error page frame: ${String(unknownFrame)}`);
}
