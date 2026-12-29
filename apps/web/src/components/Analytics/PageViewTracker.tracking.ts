import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "@/lib/config/brand";
import {
  MAX_QUEUED_PAGE_VIEWS,
  NOT_FOUND_MARK_ATTRIBUTE,
  NOT_FOUND_ROUTE,
} from "./PageViewTracker.constants";

// Page views, the one thing sent to Umami. No custom event is sent: the platform spec asks only
// for views. Each view is the route's path with no query or fragment, `NOT_FOUND_ROUTE` on a
// not-found page, the site's name as its title, and the previous view's path as its referrer on
// a client navigation. Views wait in a capped queue until Umami's tracker has loaded, so none is
// lost to the script loading after the page, and a tracker that never loads (blocked, offline)
// holds at most the cap.

/** What Umami's tracker fills in for a view: the website, page, referrer, title, screen, language. */
export interface UmamiPayload {
  website: string;
  url?: string | undefined;
  referrer?: string | undefined;
  [property: string]: unknown;
}

/** The part of `window.umami` this module calls. */
export interface UmamiTracker {
  track: (build: (payload: UmamiPayload) => UmamiPayload) => Promise<void>;
}

interface PageView {
  url: string;
  /** The previous view's path, or undefined for a page's first view, which keeps the browser's. */
  referrer: string | undefined;
}

/** Everything this module keeps for the page's lifetime, in one place. */
interface PageViewState {
  queued: PageView[];
  previousUrl: string | undefined;
}

const state: PageViewState = {
  queued: [],
  previousUrl: undefined,
};

function isUmamiTracker(value: unknown): value is UmamiTracker {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "track") === "function"
  );
}

/** Umami's tracker once its script has run, else undefined. */
function readTracker(): UmamiTracker | undefined {
  const tracker: unknown = Reflect.get(window, "umami");
  if (!isUmamiTracker(tracker)) {
    return undefined;
  }

  return tracker;
}

/**
 * The referrer a view is sent with. A client navigation's is the previous view's path. A page's
 * first view keeps the browser's referrer only from another site: one from this site, which the
 * tracker gives as a bare path, is dropped, since it may be a not-found page's typed address.
 */
function referrerOf({
  view,
  payload,
}: {
  view: PageView;
  payload: UmamiPayload;
}): string | undefined {
  if (view.referrer !== undefined) {
    return view.referrer;
  }
  if (payload.referrer?.startsWith("/")) {
    return "";
  }

  return payload.referrer;
}

function send({
  tracker,
  view,
}: {
  tracker: UmamiTracker;
  view: PageView;
}): void {
  const build = (payload: UmamiPayload): UmamiPayload => ({
    ...payload,
    url: view.url,
    referrer: referrerOf({ view, payload }),
    // The document's title names a collection's user, and a not-found page's can follow the
    // address, so every view carries the site's name instead: the path says which page it was.
    title: SITE_NAME,
  });
  try {
    tracker.track(build).catch(() => undefined);
  } catch {
    // A tracker that throws loses only this view.
  }
}

function flush(tracker: UmamiTracker): void {
  const views = state.queued;
  state.queued = [];
  for (const view of views) {
    send({ tracker, view });
  }
}

/** Whether `element` is laid out: neither it nor any ancestor is `display: none`. */
function isDisplayed(element: Element): boolean {
  for (
    let node: Element | null = element;
    node !== null;
    node = node.parentElement
  ) {
    if (window.getComputedStyle(node).display === "none") {
      return false;
    }
  }

  return true;
}

/**
 * Whether the page shown is a not-found page, by the mark `RouteNotFoundTracker` renders inside it.
 * Read from the document, not from React: on a page's first load React can hydrate the layout, and
 * run this module's effect, before the not-found page's own code has loaded, while the server's
 * HTML, the mark included, is already there. On a client navigation the mark lands in the same
 * commit as the new path. A page the router has left stays in the document, hidden (`display:
 * none` on its content, React's `<Activity>`), mark and all, so only a mark whose parent is
 * displayed counts; the mark itself is always hidden.
 */
function isNotFoundPage(): boolean {
  for (const mark of document.querySelectorAll(
    `[${NOT_FOUND_MARK_ATTRIBUTE}]`
  )) {
    if (mark.parentElement !== null && isDisplayed(mark.parentElement)) {
      return true;
    }
  }

  return false;
}

/** Sends the view of `pathname`, or holds it until the tracker has loaded. */
function recordPageView(pathname: string): void {
  const url = isNotFoundPage() ? NOT_FOUND_ROUTE : pathname;
  const view: PageView = { url, referrer: state.previousUrl };
  state.previousUrl = url;
  if (state.queued.length < MAX_QUEUED_PAGE_VIEWS) {
    state.queued.push(view);
  }
  const tracker = readTracker();
  if (tracker !== undefined) {
    flush(tracker);
  }
}

/** Sends the views held until now: `UmamiScript` calls it once the tracker has loaded. */
export function openPageViewQueue(): void {
  const tracker = readTracker();
  if (tracker !== undefined) {
    flush(tracker);
  }
}

/**
 * Records one view each time the route's path changes. The path is read without the query, so a
 * query change alone is no view, and a repeat run of the effect for the same path (Strict Mode's
 * second run) records nothing.
 */
export function usePageViewTracking(): void {
  const pathname = usePathname();
  const recordedPathname = useRef<string | null>(null);

  useEffect(() => {
    if (recordedPathname.current === pathname) {
      return;
    }
    recordedPathname.current = pathname;
    recordPageView(pathname);
  }, [pathname]);
}
