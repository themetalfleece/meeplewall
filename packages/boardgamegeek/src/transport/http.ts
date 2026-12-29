import { z } from "zod";

/** BGG answers 429 when rate limited and 503 when overloaded. Both clear up if we wait. */
const RETRYABLE_STATUSES = new Set([429, 503]);
const MAX_ATTEMPTS = 5;
const INITIAL_RETRY_DELAY_MILLISECONDS = 1000;
const MAX_RETRY_DELAY_MILLISECONDS = 30_000;
/** How long one request to BGG may take, answer and body, before it is abandoned and retried. */
const REQUEST_TIMEOUT_MILLISECONDS = 30_000;

/** The options every BGG client takes for its `PoliteHttpClient`. */
export const politeHttpClientOptionsSchema = z.object({
  userAgent: z.string().trim().min(1),
  requestsPerSecond: z.number().positive().max(10),
});

export type PoliteHttpClientOptions = z.input<
  typeof politeHttpClientOptionsSchema
>;

/** BGG answered with a status we do not retry, or kept answering 429 or 503. */
export class BggHttpError extends Error {
  readonly status: number;
  readonly url: string;

  constructor({ status, url }: { status: number; url: string }) {
    super(`BGG answered ${status} for ${url}`);
    this.name = "BggHttpError";
    this.status = status;
    this.url = url;
  }
}

/** BGG did not answer within the request deadline, on every attempt. */
export class BggTimeoutError extends Error {
  readonly url: string;

  constructor({ url }: { url: string }) {
    super(`BGG did not answer ${url} in time`);
    this.name = "BggTimeoutError";
    this.url = url;
  }
}

/** True for the rejection of a fetch whose `AbortSignal.timeout` fired. */
function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

/**
 * BGG answered 202: it is still building a collection it has not cached, and the same request
 * succeeds once it is ready. The caller asks again later; nothing here waits.
 */
export class BggStillBuildingError extends BggHttpError {
  constructor({ url }: { url: string }) {
    super({ status: 202, url });
    this.name = "BggStillBuildingError";
  }
}

/** BGG answered 200, but the body did not parse or did not match the expected shape. */
export class BggResponseError extends Error {
  readonly url: string;

  constructor({ url, reason }: { url: string; reason: string }) {
    super(`Unexpected BGG response from ${url}: ${reason}`);
    this.name = "BggResponseError";
    this.url = url;
  }
}

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/** Discards the body of a non-2xx response and throws `BggHttpError` for it. */
export async function throwUnlessOk({
  url,
  response,
}: {
  url: string;
  response: Response;
}): Promise<void> {
  if (response.ok) {
    return;
  }

  await response.body?.cancel();

  throw new BggHttpError({ status: response.status, url });
}

/**
 * Exponential backoff from one second, unless BGG sent a `Retry-After` in seconds. Capped at 30
 * seconds either way.
 */
export function retryDelayMilliseconds({
  attempt,
  retryAfter,
}: {
  attempt: number;
  retryAfter: string | null;
}): number {
  const retryAfterSeconds = Number(retryAfter);

  if (
    retryAfter !== null &&
    retryAfter.trim() !== "" &&
    Number.isFinite(retryAfterSeconds)
  ) {
    return Math.min(
      Math.max(retryAfterSeconds, 0) * 1000,
      MAX_RETRY_DELAY_MILLISECONDS
    );
  }

  return Math.min(
    INITIAL_RETRY_DELAY_MILLISECONDS * 2 ** (attempt - 1),
    MAX_RETRY_DELAY_MILLISECONDS
  );
}

/** Spaces request starts at least `1 / requestsPerSecond` apart, however many callers queue. */
export class RequestThrottle {
  readonly #intervalMilliseconds: number;
  #nextSlotAt = 0;

  constructor({ requestsPerSecond }: { requestsPerSecond: number }) {
    this.#intervalMilliseconds = 1000 / requestsPerSecond;
  }

  async waitForSlot(): Promise<void> {
    const now = Date.now();
    const slotAt = Math.max(now, this.#nextSlotAt);

    // Reserve the slot before waiting, so concurrent callers queue behind each other.
    this.#nextSlotAt = slotAt + this.#intervalMilliseconds;

    if (slotAt > now) {
      await sleep(slotAt - now);
    }
  }
}

/**
 * Sends GET requests to BGG politely: every request carries the caller's `User-Agent`, passes
 * the requests-per-second throttle, has a 30-second deadline, and backs off on 429, 503 and a
 * missed deadline.
 */
export class PoliteHttpClient {
  readonly #userAgent: string;
  readonly #throttle: RequestThrottle;

  constructor({
    userAgent,
    requestsPerSecond,
  }: { userAgent: string; requestsPerSecond: number }) {
    this.#userAgent = userAgent;
    this.#throttle = new RequestThrottle({ requestsPerSecond });
  }

  /**
   * Sends one GET through the throttle, retrying while BGG answers 429 or 503 or misses the
   * deadline, and returns the last response unread. The deadline also covers reading its body.
   * Throws `BggTimeoutError` when the last attempt times out. `headers` are added to the
   * `User-Agent`. A request nothing waits on passes a lower `maxAttempts`.
   */
  async get({
    url,
    headers,
    maxAttempts = MAX_ATTEMPTS,
  }: {
    url: string;
    headers: Record<string, string>;
    maxAttempts?: number | undefined;
  }): Promise<Response> {
    for (let attempt = 1; ; attempt += 1) {
      await this.#throttle.waitForSlot();
      let response: Response;
      try {
        response = await fetch(url, {
          headers: { ...headers, "User-Agent": this.#userAgent },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
        });
      } catch (error) {
        if (!isTimeout(error)) {
          throw error;
        }
        if (attempt === maxAttempts) {
          throw new BggTimeoutError({ url });
        }
        await sleep(retryDelayMilliseconds({ attempt, retryAfter: null }));
        continue;
      }

      if (!RETRYABLE_STATUSES.has(response.status) || attempt === maxAttempts) {
        return response;
      }

      await response.body?.cancel();
      await sleep(
        retryDelayMilliseconds({
          attempt,
          retryAfter: response.headers.get("retry-after"),
        })
      );
    }
  }
}

/**
 * Creates the one `PoliteHttpClient` a process shares across its BGG clients, so every request
 * waits for the same throttle. Throws, naming each field, when an option is missing or invalid.
 */
export function createPoliteHttpClient(
  options: PoliteHttpClientOptions
): PoliteHttpClient {
  const result = politeHttpClientOptionsSchema.safeParse(options);

  if (!result.success) {
    throw new TypeError(
      `Invalid BGG HTTP client options:\n${z.prettifyError(result.error)}`
    );
  }

  return new PoliteHttpClient(result.data);
}
