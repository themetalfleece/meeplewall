/** Runs `task` once the page has had its turn, and returns what drops it. */
export function nextTask(task: () => void): () => void {
  const timer = setTimeout(task);
  return () => clearTimeout(timer);
}
