/**
 * Calls `onChange` whenever the screen's device pixel ratio changes, as when the
 * window moves to a sharper monitor or the page is zoomed, which a
 * `ResizeObserver` misses when the element keeps its CSS size. A media query can
 * only say its own ratio no longer holds, so each change watches the new one.
 */
export function watchPixelRatio({
  signal,
  onChange,
}: {
  /** Stops the watch when aborted. */
  signal: AbortSignal;
  onChange: () => void;
}): void {
  if (typeof window.matchMedia !== "function") return;

  const watch = (): void => {
    const query = window.matchMedia(
      `(resolution: ${window.devicePixelRatio}dppx)`
    );
    query.addEventListener(
      "change",
      () => {
        watch();
        onChange();
      },
      { signal, once: true }
    );
  };
  watch();
}
