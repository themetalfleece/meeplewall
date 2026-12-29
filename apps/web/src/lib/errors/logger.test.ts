import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  logError,
  logInfo,
  logRequestError,
  logWarn,
  maskConsoleErrors,
  type ReportedError,
  setServerErrorReporter,
} from "./logger";

beforeEach(() => {
  vi.stubEnv("LOG_LEVEL", "info");
});

afterEach(() => {
  setServerErrorReporter(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function loggedLine(spy: { mock: { calls: unknown[][] } }): unknown {
  const [line] = spy.mock.calls[0] ?? [];

  return JSON.parse(String(line));
}

describe("logInfo", () => {
  it("writes one JSON line to stdout with the fields", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    logInfo({ message: "sync started", fields: { username: "alice" } });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(loggedLine(spy)).toMatchObject({
      level: "info",
      message: "sync started",
      username: "alice",
    });
  });

  it.each(["warn", "error"])("writes nothing when LOG_LEVEL is %s", (level) => {
    vi.stubEnv("LOG_LEVEL", level);
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    logInfo({ message: "sync started" });

    expect(spy).not.toHaveBeenCalled();
  });
});

describe("logWarn", () => {
  it.each(["info", "warn"])(
    "writes one JSON line to stderr when LOG_LEVEL is %s",
    (level) => {
      vi.stubEnv("LOG_LEVEL", level);
      const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

      logWarn({
        message: "Upstream slow",
        error: new Error("timed out"),
        fields: { attempt: 2 },
      });

      expect(spy).toHaveBeenCalledOnce();
      expect(loggedLine(spy)).toMatchObject({
        level: "warn",
        message: "Upstream slow",
        attempt: 2,
      });
      expect(JSON.stringify(loggedLine(spy))).toContain("timed out");
    }
  );

  it("writes nothing when LOG_LEVEL is error", () => {
    vi.stubEnv("LOG_LEVEL", "error");
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    logWarn({ message: "Upstream slow" });

    expect(spy).not.toHaveBeenCalled();
  });

  it("leaves the error out when none was given", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    logWarn({ message: "Upstream slow" });

    expect(loggedLine(spy)).not.toHaveProperty("error");
  });
});

describe("logError", () => {
  it("writes the error message and stack to stderr", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logError({
      message: "sync crashed",
      error: new Error("pool closed"),
      fields: { attempt: 2 },
    });

    expect(loggedLine(spy)).toMatchObject({
      level: "error",
      message: "sync crashed",
      attempt: 2,
    });
    expect(JSON.stringify(loggedLine(spy))).toContain("pool closed");
  });

  it("writes even when LOG_LEVEL is error", () => {
    vi.stubEnv("LOG_LEVEL", "error");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logError({ message: "sync crashed", error: new Error("pool closed") });

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("stringifies a thrown value that is not an Error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logError({ message: "odd throw", error: "just a string" });

    expect(loggedLine(spy)).toMatchObject({ error: "just a string" });
  });

  it("keeps the error field when a caller passes one in fields", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logError({
      message: "clash",
      error: new Error("real"),
      fields: { error: "fake" },
    });

    expect(JSON.stringify(loggedLine(spy))).toContain("real");
  });

  it("logs a failed query's text and its cause's message and stack, never its bound values, through nested failed queries", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const timeout = new Error("canceling statement due to statement timeout");
    const inner = Object.assign(
      new Error(
        "Failed query: insert into ip_sync_requests values ($1, $2)\nparams: 9f3ahash,alice"
      ),
      {
        query: "insert into ip_sync_requests values ($1, $2)",
        params: ["9f3ahash", "alice"],
        cause: timeout,
      }
    );
    const outer = Object.assign(
      new Error("Failed query: select 1\nparams: 9f3ahash,alice"),
      { query: "select 1", params: ["9f3ahash", "alice"], cause: inner }
    );

    logError({ message: "sync crashed", error: outer });

    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).toContain("select 1");
    expect(line).toContain("insert into ip_sync_requests values ($1, $2)");
    expect(line).toContain("canceling statement due to statement timeout");
    expect(line).toContain("logger.test.ts");
    expect(line).not.toContain("9f3ahash");
    expect(line).not.toContain("alice");
    expect(line).not.toContain("params");
  });

  it("keeps the frames that issued a failed query and its cause's message and Postgres code, never its bound values", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function failInPostgres(): Error {
      return Object.assign(
        new Error("canceling statement due to statement timeout"),
        { code: "57014" }
      );
    }
    function issueQuery(): Error {
      return Object.assign(
        new Error("Failed query: select 1\nparams: 9f3ahash,alice"),
        {
          query: "select 1",
          params: ["9f3ahash", "alice"],
          cause: failInPostgres(),
        }
      );
    }

    logError({ message: "sync crashed", error: issueQuery() });

    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).toContain("Failed query: select 1");
    expect(line).toContain("at issueQuery");
    expect(line).toContain(
      "cause: canceling statement due to statement timeout (code 57014)"
    );
    expect(line).not.toContain("at failInPostgres");
    expect(line).not.toContain("9f3ahash");
    expect(line).not.toContain("params");
  });
});

describe("setServerErrorReporter", () => {
  it("hands every logged error to the reporter, whole, after writing its line", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reported: ReportedError[] = [];
    setServerErrorReporter((entry) => {
      expect(spy).toHaveBeenCalledOnce();
      reported.push(entry);
    });
    const error = new Error("pool closed");

    logError({ message: "sync crashed", error, fields: { username: "alice" } });

    expect(reported).toEqual([
      { message: "sync crashed", error, fields: { username: "alice" } },
    ]);
    expect(reported[0]?.error).toBe(error);
  });

  it("reports nothing logged at info or warn", () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const reporter = vi.fn();
    setServerErrorReporter(reporter);

    logInfo({ message: "sync started" });
    logWarn({ message: "Upstream slow", error: new Error("timed out") });

    expect(reporter).not.toHaveBeenCalled();
  });

  it("never throws when the reporter does, and still writes the line", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setServerErrorReporter(() => {
      throw new Error("reporter down");
    });

    expect(() =>
      logError({ message: "sync crashed", error: new Error("pool closed") })
    ).not.toThrow();
    expect(spy).toHaveBeenCalledOnce();
  });

  it("stops reporting once removed", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reporter = vi.fn();
    setServerErrorReporter(reporter);
    setServerErrorReporter(null);

    logError({ message: "sync crashed", error: new Error("pool closed") });

    expect(reporter).not.toHaveBeenCalled();
  });

  it("keeps the reporter in the global slot every copy of the module reads, as Next's server layers load it", () => {
    const reporter = vi.fn();
    setServerErrorReporter(reporter);

    expect(
      Reflect.get(
        globalThis,
        Symbol.for("@meeplewall/web/server-error-reporter")
      )
    ).toEqual({ reporter });
  });
});

describe("logRequestError", () => {
  it("says which route failed, and logs nothing for an error that only steers Next's render", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logRequestError({
      error: Object.assign(new Error("x"), { digest: "NEXT_NOT_FOUND" }),
      method: "GET",
      route: "/u/[uId]",
    });
    expect(spy).not.toHaveBeenCalled();

    logRequestError({
      error: new Error("x"),
      method: "POST",
      route: "/api/sync/[username]",
    });
    expect(loggedLine(spy)).toMatchObject({
      level: "error",
      message: "Request failed",
      method: "POST",
      route: "/api/sync/[username]",
      digest: null,
    });
  });
});

describe("maskConsoleErrors", () => {
  /** drizzle-orm's failed query, its bound values in its message, its stack and a field. */
  function failedQuery(): Error {
    return Object.assign(
      new Error("Failed query: select 1 where name = $1\nparams: alice", {
        cause: new Error("timeout"),
      }),
      {
        query: "select 1 where name = $1",
        params: ["alice"],
        digest: "1234",
      }
    );
  }

  const printError = console.error;

  afterEach(() => {
    console.error = printError;
  });

  function printed(...values: unknown[]): unknown[] {
    const print = vi.fn();
    console.error = print;
    maskConsoleErrors();
    // A second copy of the module masks nothing twice.
    maskConsoleErrors();
    console.error(...values);
    expect(print).toHaveBeenCalledOnce();

    return print.mock.calls[0] ?? [];
  }

  it("prints a failed query without its bound values, beside whatever stands before it", () => {
    const [prefix, line] = printed("\u2a2f", failedQuery());

    expect(prefix).toBe("\u2a2f");
    expect(line).toContain("Failed query: select 1 where name = $1");
    expect(line).toContain("cause: timeout");
    expect(line).toContain("digest: 1234");
    expect(line).not.toContain("alice");
  });

  it("does so for an error a failed query caused", () => {
    const [line] = printed(
      new Error("Reading the page failed", { cause: failedQuery() })
    );

    expect(line).toContain("Reading the page failed");
    expect(line).toContain("Failed query: select 1 where name = $1");
    expect(line).not.toContain("alice");
  });

  it("leaves every other value as it is", () => {
    const error = new Error("boom");
    const looped = new Error("loop");
    looped.cause = looped;

    expect(printed("text", 3, error, looped)).toEqual([
      "text",
      3,
      error,
      looped,
    ]);
  });
});
