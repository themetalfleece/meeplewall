import { Suspense } from "react";
import { RefreshCwIcon } from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { clsx } from "clsx";
import browserStyles from "@/components/CollectionBrowser/CollectionBrowser.module.css";
import { CollectionBrowserSkeleton } from "@/components/CollectionBrowser/CollectionBrowserSkeleton.component";
import { CopyLink } from "@/components/CollectionBrowser/CopyLink.component";
import { ViewOnBgg } from "@/components/CollectionBrowser/ViewOnBgg.component";
import syncStyles from "@/components/SyncWatcher/SyncWatcher.module.css";
import styles from "./CollectionSection.module.css";
import { SkeletonTitle } from "./SkeletonTitle.component";

/**
 * The shell's stand-in for the collection until the request-time read streams in: the header and
 * the sync bar in their own classes, so they hold the room the real ones take, then the browser's
 * skeleton. The title holds the real words in a plain element, not a heading, so it wraps where
 * the real one will; the other lines' fillers are drawn by the stylesheet, so the HTML carries no
 * made-up figure for a crawler to read. It is marked busy. Without JavaScript nothing ever takes
 * its place, since a script reveals the streamed collection, so a line says so and the skeleton is
 * hidden.
 */
export function CollectionSectionSkeleton() {
  return (
    <>
      <noscript>
        <p className={styles.noScript}>
          Showing this collection needs JavaScript.
        </p>
      </noscript>
      {/* Busy while it stands in, which an error page's retry waits out (`RetryStatus`). */}
      <div
        className={styles.skeleton}
        inert
        aria-hidden="true"
        aria-busy="true"
      >
        <header className={browserStyles.header}>
          <p className={clsx(browserStyles.title, styles.title)}>
            <span className={styles.bar}>
              <Suspense fallback={<span className={styles.titleFiller} />}>
                <SkeletonTitle />
              </Suspense>
            </span>
          </p>
          <CopyLink path="/" />
          <ViewOnBgg href={null} />
          <p className={browserStyles.count}>
            <span className={clsx(styles.bar, styles.countFiller)} />
          </p>
        </header>
      </div>
      <div className={styles.skeleton} inert aria-hidden="true">
        <div className={syncStyles.bar}>
          <div className={syncStyles.status}>
            <p className={syncStyles.message}>
              <span className={clsx(styles.bar, styles.syncFiller)} />
            </p>
          </div>
          <Button
            className={syncStyles.button}
            appearance="secondary"
            size="sm"
          >
            <RefreshCwIcon className={syncStyles.buttonIcon} size={16} />
            <span className={syncStyles.buttonLabel}>
              <span className={styles.buttonFiller} />
            </span>
          </Button>
        </div>
      </div>
      <CollectionBrowserSkeleton />
    </>
  );
}
