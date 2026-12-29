import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ClientLogEntry,
  logError,
  logWarn,
  setClientLogSink,
} from "./logger.client";

afterEach(() => {
  setClientLogSink(null);
  vi.restoreAllMocks();
});

function loggedLine(spy: { mock: { calls: unknown[][] } }): unknown {
  const [line] = spy.mock.calls[0] ?? [];

  return JSON.parse(String(line));
}

describe("logError", () => {
  it("writes one JSON line to the console's error stream, with the fields and the stack", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logError({
      message: "Game box scene failed",
      error: new Error("bad size"),
      fields: { gameId: 13 },
    });

    expect(spy).toHaveBeenCalledOnce();
    expect(loggedLine(spy)).toMatchObject({
      level: "error",
      message: "Game box scene failed",
      gameId: 13,
    });
    expect(JSON.stringify(loggedLine(spy))).toContain("bad size");
  });
});

describe("logWarn", () => {
  it("writes one JSON line to the console's warning stream, and none to its error stream", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    logWarn({ message: "Browser storage write failed", fields: { key: "a" } });

    expect(warn).toHaveBeenCalledOnce();
    expect(error).not.toHaveBeenCalled();
    expect(loggedLine(warn)).toEqual({
      level: "warn",
      time: expect.any(String),
      message: "Browser storage write failed",
      key: "a",
    });
  });
});

describe("a log call", () => {
  it("never throws on a thrown value that cannot be turned into text, and still hands it to the sink", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sink = vi.fn();
    setClientLogSink(sink);
    const unprintable: unknown = Object.create(null);

    expect(() =>
      logError({ message: "Game box scene failed", error: unprintable })
    ).not.toThrow();
    expect(sink).toHaveBeenCalledOnce();
  });
});

describe("setClientLogSink", () => {
  it("hands the sink each entry with the thrown value whole, after the console", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const entries: ClientLogEntry[] = [];
    function sink(entry: ClientLogEntry) {
      entries.push(entry);
    }
    const thrown = new Error("bad size");
    setClientLogSink(sink);

    logError({ message: "Game box scene failed", error: thrown });
    logWarn({ message: "Browser storage write failed" });

    expect(entries).toEqual([
      {
        level: "error",
        message: "Game box scene failed",
        error: thrown,
        fields: {},
      },
      {
        level: "warn",
        message: "Browser storage write failed",
        error: undefined,
        fields: {},
      },
    ]);
    expect(entries[0]?.error).toBe(thrown);
  });

  it("never throws from a log call when the sink throws, and still writes the console", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function failingSink() {
      throw new Error("sink down");
    }
    setClientLogSink(failingSink);

    expect(() =>
      logError({ message: "Game box scene failed", error: null })
    ).not.toThrow();
    expect(spy).toHaveBeenCalledOnce();
  });

  it("stops handing entries over once cleared", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sink = vi.fn();
    setClientLogSink(sink);
    setClientLogSink(null);

    logError({ message: "Game box scene failed", error: null });

    expect(sink).not.toHaveBeenCalled();
  });
});
