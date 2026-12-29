import { afterEach, describe, expect, it, vi } from "vitest";

const { captureRequestError, closeLiveUpdatesOnStop, startErrorReporting } =
  vi.hoisted(() => ({
    captureRequestError: vi.fn(),
    closeLiveUpdatesOnStop: vi.fn(),
    startErrorReporting: vi.fn(),
  }));
vi.mock("@sentry/nextjs", () => ({ captureRequestError }));
vi.mock("./lib/live/live-updates", () => ({ closeLiveUpdatesOnStop }));
vi.mock("./lib/errors/error-reporting", () => ({ startErrorReporting }));

const printError = console.error;

afterEach(() => {
  startErrorReporting.mockReset();
  closeLiveUpdatesOnStop.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  // `register` puts its own in place.
  console.error = printError;
});

describe("register", () => {
  it("starts error reporting on the Node server", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const { register } = await import("./instrumentation");

    await register();

    expect(startErrorReporting).toHaveBeenCalledOnce();
  });

  it.each([
    ["on", "https://umami.example.com/script.js"],
    ["off", ""],
  ])("logs that page views are %s at info", async (state, scriptUrl) => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("LOG_LEVEL", "info");
    vi.stubEnv("NEXT_PUBLIC_UMAMI_SCRIPT_URL", scriptUrl);
    vi.stubEnv(
      "NEXT_PUBLIC_UMAMI_WEBSITE_ID",
      "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f"
    );
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { register } = await import("./instrumentation");

    await register();

    const lines = logSpy.mock.calls.map((call) => String(call[0]));
    expect(lines).toContainEqual(
      expect.stringContaining(`"message":"Page views","umami":"${state}"`)
    );
  });

  it("has the open streams end with the process", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const { register } = await import("./instrumentation");

    await register();

    expect(closeLiveUpdatesOnStop).toHaveBeenCalledOnce();
  });

  it("starts nothing outside the Node runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    const { register } = await import("./instrumentation");

    await register();

    expect(startErrorReporting).not.toHaveBeenCalled();
  });

  it("never rejects when starting fails, and logs why", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    startErrorReporting.mockImplementation(() => {
      throw new Error("LOG_LEVEL is not set");
    });
    const { register } = await import("./instrumentation");

    await expect(register()).resolves.toBeUndefined();
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain(
      "Error reporting failed to start"
    );
  });

  it("never rejects even when logging the failure throws too", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.spyOn(console, "error").mockImplementation(() => {
      throw new Error("stderr closed");
    });
    startErrorReporting.mockImplementation(() => {
      throw new Error("LOG_LEVEL is not set");
    });
    const { register } = await import("./instrumentation");

    await expect(register()).resolves.toBeUndefined();
  });
});

describe("onRequestError", () => {
  it("hands the error to Sentry and logs its route's shape, never its address", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const { onRequestError } = await import("./instrumentation");
    const error = Object.assign(new Error("boom"), { digest: "1234" });
    const request = { path: "/u/alice?q=x", method: "GET", headers: {} };
    const context = {
      routerKind: "App Router",
      routePath: "/u/[uId]",
      routeType: "render",
      renderSource: "react-server-components",
      revalidateReason: undefined,
    } as const;

    await onRequestError(error, request, context);

    expect(captureRequestError).toHaveBeenCalledExactlyOnceWith(
      error,
      request,
      context
    );
    const line = String(errorSpy.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({
      level: "error",
      message: "Request failed",
      method: "GET",
      route: "/u/[uId]",
      digest: "1234",
    });
    expect(line).not.toContain("alice");
  });
});
