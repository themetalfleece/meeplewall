import { z } from "zod";

const REVALIDATE_PATH = "/api/internal/revalidate";
const TIMEOUT_MILLISECONDS = 10_000;

/** Tells apps/web to re-render the pages that show a game. */
export type Revalidate = (options: { bggGameId: number }) => Promise<void>;

/**
 * The web did not answer a revalidate request within its deadline. Callers read `reason`, not
 * the class, since a library package that takes a `Revalidate` does not depend on this one.
 */
export class RevalidateTimeoutError extends Error {
  readonly reason = "timeout";

  constructor() {
    super(`Revalidate got no answer in ${TIMEOUT_MILLISECONDS} ms`);
    this.name = "RevalidateTimeoutError";
  }
}

/**
 * The cause undici gives a `fetch failed` rejection when it could not open a connection in
 * time. Its own connect deadline, also 10 seconds, can fire before ours when the web's address
 * takes packets and never answers them.
 */
const connectTimeoutCauseSchema = z.object({
  code: z.literal("UND_ERR_CONNECT_TIMEOUT"),
});

/**
 * True for the rejection of a fetch that got no answer in time: our `AbortSignal.timeout`
 * fired, or undici gave up opening the connection first.
 */
function isTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  if (error.name === "TimeoutError") {
    return true;
  }

  return connectTimeoutCauseSchema.safeParse(error.cause).success;
}

/**
 * Returns a client for apps/web's revalidate route, which both workers call: the sync worker
 * after it stores games, the image processor after it stores a cover. It POSTs `{ bggGameId }`
 * as JSON with the shared secret as a bearer token, and rejects on any answer but a 2xx. After
 * 10 seconds with no answer, or when undici's connect timeout fires first, it rejects with a
 * `RevalidateTimeoutError`, whose `reason` is `"timeout"`, so a caller can tell a slow web from
 * a refusing one.
 */
export function createRevalidate({
  webInternalUrl,
  secret,
}: {
  webInternalUrl: string;
  secret: string;
}): Revalidate {
  const endpoint = new URL(REVALIDATE_PATH, webInternalUrl);

  return async ({ bggGameId }) => {
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${secret}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ bggGameId }),
        signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
      });
    } catch (error) {
      if (isTimeout(error)) {
        throw new RevalidateTimeoutError();
      }
      throw error;
    }
    await response.body?.cancel();
    if (!response.ok) {
      throw new Error(`Revalidate failed with ${response.status}`);
    }
  };
}
