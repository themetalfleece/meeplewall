const FIRST_RETRY_MILLISECONDS = 1_000;
const LONGEST_RETRY_MILLISECONDS = 30_000;
/** Longer than two of the server's 15 second heartbeats, so one late message is not a loss. */
const SILENCE_MILLISECONDS = 40_000;

/** The part of the browser's `EventSource` a connection uses. */
export interface LiveEventSource {
  addEventListener(
    type: string,
    listener: (event: { data?: unknown }) => void
  ): void;
  close(): void;
}

/** The part of the browser's `document` a connection uses. */
export interface LiveDocument {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

export interface LiveConnectionOptions {
  url: string;
  /** Receives each status as parsed JSON, not yet checked. A throw counts as a broken stream. */
  onStatus: (status: unknown) => void;
  /** Whether the stream delivers now. The page polls until true and again after false. */
  onConnected: (state: { isConnected: boolean }) => void;
  createSource: (url: string) => LiveEventSource;
  document: LiveDocument;
}

/**
 * Follows a `LiveStreams` response until the server says it is done or the returned function is
 * called. A stream that is refused, breaks, ends early or goes quiet is opened again after a wait
 * that doubles from about 1 second to 30, and starts over once a message arrives. While the tab is
 * hidden no stream is held; one is opened as soon as it shows.
 */
export function openLiveConnection({
  url,
  onStatus,
  onConnected,
  createSource,
  document,
}: LiveConnectionOptions): () => void {
  const state = { isOver: false, isConnected: false };
  let source: LiveEventSource | undefined;
  let retryMilliseconds = FIRST_RETRY_MILLISECONDS;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;

  function setConnected({ isConnected }: { isConnected: boolean }) {
    if (state.isConnected !== isConnected) {
      state.isConnected = isConnected;
      onConnected({ isConnected });
    }
  }

  function letGo() {
    clearTimeout(retry);
    clearTimeout(silence);
    source?.close();
    source = undefined;
    setConnected({ isConnected: false });
  }

  function breakOff() {
    letGo();
    if (state.isOver || document.visibilityState === "hidden") {
      return;
    }
    // Spread out, so a deploy that ends every stream does not bring every page back at once.
    const wait = retryMilliseconds * (0.5 + Math.random());
    retry = setTimeout(open, wait);
    retryMilliseconds = Math.min(
      retryMilliseconds * 2,
      LONGEST_RETRY_MILLISECONDS
    );
  }

  function hear() {
    retryMilliseconds = FIRST_RETRY_MILLISECONDS;
    clearTimeout(silence);
    silence = setTimeout(breakOff, SILENCE_MILLISECONDS);
    setConnected({ isConnected: true });
  }

  function open() {
    letGo();
    const opened = createSource(url);
    source = opened;
    silence = setTimeout(breakOff, SILENCE_MILLISECONDS);
    // A closed source may still deliver what it had queued, so each handler checks it is current.
    opened.addEventListener("status", ({ data }) => {
      if (source !== opened) {
        return;
      }
      try {
        const status: unknown = JSON.parse(String(data));
        onStatus(status);
      } catch {
        breakOff();
        return;
      }
      hear();
    });
    opened.addEventListener("ping", () => {
      if (source === opened) {
        hear();
      }
    });
    opened.addEventListener("done", () => {
      if (source === opened) {
        stop();
      }
    });
    // The browser's own retry never follows a refusal and has no growing wait, so it is not used.
    opened.addEventListener("error", () => {
      if (source === opened) {
        breakOff();
      }
    });
  }

  function handleVisibility() {
    if (document.visibilityState === "hidden") {
      letGo();
      return;
    }
    if (source === undefined) {
      retryMilliseconds = FIRST_RETRY_MILLISECONDS;
      open();
    }
  }

  function stop() {
    if (state.isOver) {
      return;
    }
    state.isOver = true;
    document.removeEventListener("visibilitychange", handleVisibility);
    letGo();
  }

  document.addEventListener("visibilitychange", handleVisibility);
  if (document.visibilityState !== "hidden") {
    open();
  }

  return stop;
}
