/**
 * Runs `task` now, or once the connection returns when the browser says it is offline. Returns how
 * to call it off. For what a page asks for by itself: nobody is there to press again.
 */
export function whenOnline(task: () => void): () => void {
  if (navigator.onLine) {
    task();
    return () => undefined;
  }
  window.addEventListener("online", task, { once: true });

  return () => window.removeEventListener("online", task);
}
