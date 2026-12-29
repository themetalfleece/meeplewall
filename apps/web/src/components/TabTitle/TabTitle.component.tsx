"use client";

import { Suspense } from "react";
import { useTabTitle } from "./TabTitle.hooks";
import styles from "./TabTitle.module.css";

/**
 * Keeps a title in the tab between two pages, and says each page's title to screen readers once it
 * has come. It shows nothing. It reads the path, which a prerendered page only has per request, so
 * it sits in a `<Suspense>`.
 */
export function TabTitle() {
  return (
    <Suspense fallback={null}>
      <KeptTitle />
    </Suspense>
  );
}

function KeptTitle() {
  const announcement = useTabTitle();

  return (
    <p
      className={styles.announcer}
      aria-live="assertive"
      data-page-announcer=""
    >
      <span key={announcement.key}>{announcement.title}</span>
    </p>
  );
}
