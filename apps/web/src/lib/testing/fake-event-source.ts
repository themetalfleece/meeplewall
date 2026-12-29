import { act } from "react";
import { vi } from "vitest";

type Listener = (event: { data?: unknown }) => void;

/** Stands in for the browser's `EventSource`, which jsdom lacks. Records every stream opened. */
export class FakeEventSource {
  static opened: FakeEventSource[] = [];

  readonly #listeners = new Map<string, Listener>();
  readonly url: string;
  isClosed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.opened.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.#listeners.set(type, listener);
  }

  close(): void {
    this.isClosed = true;
  }

  /** Delivers one event as the server would send it, and lets React settle. */
  async send({
    event,
    status,
  }: {
    event: "status" | "ping" | "done" | "error";
    status?: unknown;
  }): Promise<void> {
    await act(async () => {
      this.#listeners.get(event)?.({ data: JSON.stringify(status ?? {}) });
      // TanStack Query tells its readers from a zero timeout.
      if (vi.isFakeTimers()) {
        await vi.advanceTimersByTimeAsync(1);
      }
    });
  }
}

/** Gives the page `FakeEventSource` until `vi.unstubAllGlobals`, with none opened yet. */
export function stubEventSource(): typeof FakeEventSource {
  FakeEventSource.opened = [];
  vi.stubGlobal("EventSource", FakeEventSource);

  return FakeEventSource;
}
