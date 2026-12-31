/** How long after the visitor last pressed, typed or scrolled the page counts as quiet. */
export const QUIET_AFTER_INPUT_MS = 600;

/** The longest wait for an idle moment once the visitor is quiet, on a page that is always busy. */
const IDLE_WAIT_MS = 2000;

const INPUT_EVENTS = ["pointerdown", "keydown", "input", "scroll"];

/**
 * Runs `start` once, at the first idle moment after the next paint in which the visitor is not
 * pressing, typing or scrolling, so heavy work never stands between a tap and what it asks for. A browser
 * with no idle callback runs it in a task of its own. Returns what calls it off.
 */
export function whenPageIsQuiet(start: () => void): () => void {
  const listeners = new AbortController();
  let quietAt = 0;
  let idle = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function startIfQuiet() {
    const left = quietAt - performance.now();
    if (left > 0) {
      timeout = setTimeout(waitForIdle, left);
      return;
    }

    listeners.abort();
    start();
  }

  function waitForIdle() {
    // Safari has no idle callback.
    if (typeof window.requestIdleCallback !== "function") {
      startIfQuiet();
      return;
    }

    idle = window.requestIdleCallback(startIfQuiet, { timeout: IDLE_WAIT_MS });
  }

  for (const type of INPUT_EVENTS) {
    window.addEventListener(
      type,
      () => {
        quietAt = performance.now() + QUIET_AFTER_INPUT_MS;
      },
      { signal: listeners.signal, passive: true, capture: true }
    );
  }
  const frame = requestAnimationFrame(() => {
    timeout = setTimeout(waitForIdle, 0);
  });

  return () => {
    listeners.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    if (typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idle);
    }
  };
}
