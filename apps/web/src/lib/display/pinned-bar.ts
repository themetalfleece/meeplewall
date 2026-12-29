/** On the bar a phone keeps at the window's top as the games scroll under it. */
const PINNED_BAR_SELECTOR = "[data-pinned-bar]";

/** How much of the window's top the pinned bar covers, in pixels; 0 where it scrolls away. */
export function pinnedBarHeight(): number {
  const bar = document.querySelector(PINNED_BAR_SELECTOR);
  if (bar === null || getComputedStyle(bar).position !== "sticky") {
    return 0;
  }

  return bar.getBoundingClientRect().height;
}
