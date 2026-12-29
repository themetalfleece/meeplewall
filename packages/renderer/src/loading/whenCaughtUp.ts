import type { WebGLRenderer } from "three";

/** How long between two looks at whether the browser has caught up. */
const POLL_MS = 4;

/**
 * Calls `onCaughtUp`, in a later task, once the browser has done everything the
 * renderer has asked of it so far. A call that needs an answer or room for a
 * texture blocks the page while the browser is behind, for a second or more when
 * it draws in software, so such a call waits here first. A lost context has
 * nothing left to do and ends the wait. Returns what drops it.
 */
export function whenCaughtUp({
  renderer,
  onCaughtUp,
}: {
  renderer: WebGLRenderer;
  onCaughtUp: () => void;
}): () => void {
  const context = renderer.getContext();
  // three.js draws with WebGL 2 alone, which its types do not say.
  if (!(context instanceof WebGL2RenderingContext)) {
    const task = setTimeout(onCaughtUp);
    return () => clearTimeout(task);
  }

  const fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
  context.flush();
  const isCaughtUp = (): boolean =>
    fence === null ||
    context.isContextLost() ||
    context.getSyncParameter(fence, context.SYNC_STATUS) === context.SIGNALED;
  const poll = (): void => {
    if (!isCaughtUp()) {
      timer = setTimeout(poll, POLL_MS);
      return;
    }
    context.deleteSync(fence);
    onCaughtUp();
  };
  let timer = setTimeout(poll, POLL_MS);
  return () => {
    clearTimeout(timer);
    context.deleteSync(fence);
  };
}
