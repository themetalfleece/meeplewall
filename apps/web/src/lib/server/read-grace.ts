import type { GameReadState } from "@/lib/game/game-read-header";

/**
 * How long a page's own read may take, in milliseconds, once the database has let the proxy's read
 * run out its whole bound: ample for a copy in the cache, and short of a second whole bound.
 */
export const READ_GRACE_MS = 1000;

/**
 * Runs a game page's own `read` for a request whose proxy read ended as `gameRead`. After a
 * database that did not answer (`unanswered`) the read gets `READ_GRACE_MS`, then this rejects, so
 * a hung database costs the page one bound and not two while a cached game still shows. The
 * abandoned read runs on to its own bound, and may still fill the cache.
 */
export async function withinReadGrace<Result>({
  gameRead,
  read,
}: {
  gameRead: GameReadState;
  read: () => Promise<Result>;
}): Promise<Result> {
  if (gameRead !== "unanswered") {
    return read();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const graceOver = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error("The database did not answer the proxy, nor the page")
        ),
      READ_GRACE_MS
    );
  });
  try {
    // The race handles the abandoned read's own rejection, so it never surfaces as unhandled.
    return await Promise.race([read(), graceOver]);
  } finally {
    clearTimeout(timer);
  }
}
