"use client";

import { usePageViewTracking } from "./PageViewTracker.tracking";

/** Renders nothing; sends Umami one view each time the route's path changes. */
export function PageViewTracker() {
  usePageViewTracking();
  return null;
}
