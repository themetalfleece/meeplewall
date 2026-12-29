/**
 * The frames the entries around one scrolled to are given to come to their real heights. Two were
 * too few in Chromium.
 */
const SETTLE_FRAMES = 6;

/** What a visitor does that may scroll the page, or move focus and scroll to it. */
const VISITOR_EVENTS = ["keydown", "pointerdown", "touchstart", "wheel"];

/** Listens for the visitor while a hold runs. */
let visitorListeners: AbortController | null = null;

/** The hold that may still scroll the page. A later one, or `letGoInWindow`, ends it. */
let currentHold = 0;

function holdFor({
  hold,
  element,
  top,
  framesLeft,
}: {
  hold: number;
  element: HTMLElement;
  top: number;
  framesLeft: number;
}): void {
  // One the page has let go measures 0, which would scroll it away.
  if (hold !== currentHold || !element.isConnected) {
    return;
  }
  const by = element.getBoundingClientRect().top - top;
  if (Math.abs(by) >= 1) {
    window.scrollTo({ top: window.scrollY + by, behavior: "instant" });
  }
  if (framesLeft > 0) {
    requestAnimationFrame(() =>
      holdFor({ hold, element, top, framesLeft: framesLeft - 1 })
    );
    return;
  }
  letGoInWindow();
}

/**
 * Scrolls the page at once so `element`'s top is `top` pixels from the window's, and holds it
 * there for the next frames: entries the browser had skipped are laid out for the first time once
 * they are near, and take their real height for the guessed one. A key, press, touch or wheel of
 * the visitor's ends it, so the page never scrolls back from where they are going.
 */
export function holdInWindow({
  element,
  top,
}: {
  element: HTMLElement;
  top: number;
}): void {
  letGoInWindow();
  visitorListeners = new AbortController();
  for (const type of VISITOR_EVENTS) {
    window.addEventListener(type, letGoInWindow, {
      capture: true,
      passive: true,
      signal: visitorListeners.signal,
    });
  }
  holdFor({ hold: currentHold, element, top, framesLeft: SETTLE_FRAMES });
}

/** Ends the hold still running, if any, for a caller about to put the page somewhere else. */
export function letGoInWindow(): void {
  currentHold += 1;
  visitorListeners?.abort();
  visitorListeners = null;
}
