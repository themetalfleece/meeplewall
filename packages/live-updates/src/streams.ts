/** The least time between two reads of one stream, so a burst of changes costs one read. */
const READ_GAP_MILLISECONDS = 1_000;
/** How often a stream reads with no change announced, and tells the page it is alive. */
const HEARTBEAT_MILLISECONDS = 15_000;
/** How long one stream lasts before the page is made to connect again. */
const LONGEST_STREAM_MILLISECONDS = 10 * 60_000;

/** `no-transform` keeps every proxy, and Next's own compression, from holding messages back. */
const STREAM_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
};

export interface LiveStreamsLimits {
  /** How many streams this process holds open at once. */
  total: number;
  /** How many one client holds open at once. */
  perClient: number;
}

export interface LiveStreamRequest<Status> {
  /** Whom the stream counts against, such as an IP address. Held in memory only. */
  clientKey: string;
  /** The request's own signal, which aborts once the page is gone. */
  signal: AbortSignal;
  /** Reads the status as it stands. A failed read is reported and tried again. */
  read: () => Promise<Status>;
  /** Whether nothing can change the status any more, which ends the stream for good. */
  isFinal: (status: Status) => boolean;
  /** Calls `onChange` whenever the status may have changed, until the returned function is called. */
  subscribe: (onChange: () => void) => () => void;
}

/**
 * The streams one server process holds open. Each sends the status as it stands, then again
 * whenever it changed, as `status` events carrying JSON, a `ping` when a heartbeat found nothing
 * new, and `done` once it is final.
 */
export class LiveStreams {
  readonly #limits: LiveStreamsLimits;
  readonly #onError: (error: unknown) => void;
  readonly #openByClient = new Map<string, number>();
  readonly #open = new Set<() => void>();
  #isClosed = false;

  constructor({
    limits,
    onError,
  }: {
    limits: LiveStreamsLimits;
    /** Told of each read that failed. */
    onError: (error: unknown) => void;
  }) {
    this.#limits = limits;
    this.#onError = onError;
  }

  /** How many streams are open. */
  get size(): number {
    return this.#open.size;
  }

  /** The streaming response, or null when a limit refuses it or the process is stopping. */
  respond<Status>(request: LiveStreamRequest<Status>): Response | null {
    const { clientKey, signal } = request;
    const held = this.#openByClient.get(clientKey) ?? 0;
    if (
      this.#isClosed ||
      signal.aborted ||
      this.#open.size >= this.#limits.total ||
      held >= this.#limits.perClient
    ) {
      return null;
    }

    let end: () => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        end = this.#run({ ...request, controller });
      },
      cancel: () => end(),
    });

    return new Response(body, { headers: STREAM_HEADERS });
  }

  /**
   * Ends every stream and refuses new ones, for a process that is stopping: a server waits for its
   * open responses, and these would hold it until it is killed. Each page connects again.
   */
  closeAll(): void {
    this.#isClosed = true;
    for (const end of [...this.#open]) {
      end();
    }
  }

  #run<Status>({
    clientKey,
    signal,
    read,
    isFinal,
    subscribe,
    controller,
  }: LiveStreamRequest<Status> & {
    controller: ReadableStreamDefaultController<Uint8Array>;
  }): () => void {
    const encoder = new TextEncoder();
    const state = { isOver: false, isReading: false, isDue: false };
    let lastSent: string | undefined;
    let gap: ReturnType<typeof setTimeout> | undefined;

    const send = ({ event, data }: { event: string; data: string }) => {
      controller.enqueue(encoder.encode(`event: ${event}\ndata: ${data}\n\n`));
    };

    const readAndSend = async () => {
      try {
        const status = await read();
        if (state.isOver) {
          return;
        }
        const data = JSON.stringify(status);
        send({ event: data === lastSent ? "ping" : "status", data });
        lastSent = data;
        if (isFinal(status)) {
          send({ event: "done", data: "{}" });
          end();
        }
      } catch (error) {
        this.#onError(error);
        if (!state.isOver) {
          send({ event: "ping", data: "{}" });
        }
      }
    };

    // One read at a time, the next at least the gap after it, however many changes came meanwhile.
    const readNow = () => {
      if (state.isOver) {
        return;
      }
      if (state.isReading) {
        state.isDue = true;
        return;
      }
      state.isReading = true;
      state.isDue = false;
      readAndSend().finally(() => {
        gap = setTimeout(() => {
          state.isReading = false;
          if (state.isDue) {
            readNow();
          }
        }, READ_GAP_MILLISECONDS);
      });
    };

    const end = () => {
      if (state.isOver) {
        return;
      }
      state.isOver = true;
      clearTimeout(gap);
      clearInterval(heartbeat);
      clearTimeout(limit);
      unsubscribe();
      signal.removeEventListener("abort", end);
      this.#open.delete(end);
      this.#release(clientKey);
      try {
        controller.close();
      } catch {
        // The page is gone, and its stream was cancelled with it.
      }
    };

    this.#open.add(end);
    this.#openByClient.set(
      clientKey,
      (this.#openByClient.get(clientKey) ?? 0) + 1
    );
    signal.addEventListener("abort", end);
    const heartbeat = setInterval(readNow, HEARTBEAT_MILLISECONDS);
    const limit = setTimeout(end, LONGEST_STREAM_MILLISECONDS);
    // Before the first read, so a change that lands during it is read again.
    const unsubscribe = subscribe(readNow);
    readNow();

    return end;
  }

  #release(clientKey: string): void {
    const held = (this.#openByClient.get(clientKey) ?? 1) - 1;
    if (held <= 0) {
      this.#openByClient.delete(clientKey);
      return;
    }
    this.#openByClient.set(clientKey, held);
  }
}
