import { type RefObject, useEffect } from "react";

/** Whether something under the finger, `dialog` itself included, scrolls up and down by itself. */
function isOnScroller({
  target,
  dialog,
}: {
  target: Element;
  dialog: HTMLElement;
}): boolean {
  let element: Element | null = target;
  while (element !== null && dialog.contains(element)) {
    const { overflowY } = getComputedStyle(element);
    const isScroller = overflowY === "auto" || overflowY === "scroll";
    if (isScroller && element.scrollHeight > element.clientHeight) {
      return true;
    }
    element = element.parentElement;
  }

  return false;
}

/** The share of the window's height seen under which a keyboard covers it, not an address bar. */
const KEYBOARD_OPEN_SHARE = 0.85;

/**
 * Whether the visitor sees a part of the window alone, pinched larger or with the keyboard over it,
 * so a finger has to move them to the rest.
 */
function seesPartOfWindow(): boolean {
  const viewport = window.visualViewport;
  if (viewport === null || viewport === undefined) {
    return false;
  }

  return (
    viewport.scale > 1 ||
    viewport.height < window.innerHeight * KEYBOARD_OPEN_SHARE
  );
}

/** Whether `finger` is beside `dialog`, on its backdrop, whose touches the dialog receives. */
function isOnBackdrop({
  finger,
  dialog,
}: {
  finger: Touch | undefined;
  dialog: HTMLElement;
}): boolean {
  if (finger === undefined) {
    return false;
  }
  const { left, right, top, bottom } = dialog.getBoundingClientRect();

  return (
    finger.clientX < left ||
    finger.clientX > right ||
    finger.clientY < top ||
    finger.clientY > bottom
  );
}

/**
 * Keeps the page behind a modal dialog still under a finger that starts on the dialog or its
 * backdrop, where nothing under it scrolls by itself. A part that does scroll keeps its own finger,
 * with `overscroll-behavior: contain`, and so do a slider, a pinch, and a visitor who zoomed in or
 * has the keyboard open, who moves about the window with one finger. The page keeps its own
 * scrolling, since locking it (`overflow: hidden` on the root) lays the whole page out again as the
 * dialog starts to slide.
 */
export function useStillPage(dialogRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    const page = new AbortController();

    // Each finger is judged once, as it lands.
    let isHeld = false;
    dialog.addEventListener(
      "touchstart",
      ({ target, touches }) => {
        isHeld =
          touches.length === 1 &&
          !seesPartOfWindow() &&
          target instanceof Element &&
          target.closest('input[type="range"]') === null &&
          (isOnBackdrop({ finger: touches[0], dialog }) ||
            !isOnScroller({ target, dialog }));
      },
      { signal: page.signal, passive: true }
    );
    dialog.addEventListener(
      "touchmove",
      (event) => {
        if (isHeld && event.touches.length === 1 && event.cancelable) {
          event.preventDefault();
        }
      },
      { signal: page.signal, passive: false }
    );
    return () => page.abort();
  }, [dialogRef]);
}
