// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { watchPixelRatio } from "./watchPixelRatio.js";

/** One media query a watcher asked for, which a test can say changed. */
class FakeQuery extends EventTarget {
  readonly media: string;
  constructor(media: string) {
    super();
    this.media = media;
  }
}

const queries: FakeQuery[] = [];

function installScreen(ratio: number): void {
  vi.stubGlobal("devicePixelRatio", ratio);
  vi.stubGlobal("matchMedia", (media: string) => {
    const query = new FakeQuery(media);
    queries.push(query);
    return query;
  });
}

afterEach(() => {
  queries.length = 0;
  vi.unstubAllGlobals();
});

describe("watchPixelRatio", () => {
  it("says each change of the pixel ratio, watching the new ratio after each", () => {
    installScreen(1);
    const onChange = vi.fn();
    watchPixelRatio({ signal: new AbortController().signal, onChange });
    expect(queries.at(-1)?.media).toBe("(resolution: 1dppx)");

    vi.stubGlobal("devicePixelRatio", 2);
    queries.at(-1)?.dispatchEvent(new Event("change"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(queries.at(-1)?.media).toBe("(resolution: 2dppx)");

    vi.stubGlobal("devicePixelRatio", 1.5);
    queries.at(-1)?.dispatchEvent(new Event("change"));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("says nothing once its signal is aborted", () => {
    installScreen(1);
    const onChange = vi.fn();
    const listeners = new AbortController();
    watchPixelRatio({ signal: listeners.signal, onChange });
    listeners.abort();
    queries.at(-1)?.dispatchEvent(new Event("change"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("watches nothing where the browser has no media queries", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(() =>
      watchPixelRatio({
        signal: new AbortController().signal,
        onChange: vi.fn(),
      })
    ).not.toThrow();
  });
});
