import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRevalidate, RevalidateTimeoutError } from "./revalidate.ts";

const SECRET = "a".repeat(32);

function stubFetch(status: number) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status }));
}

/** A port that was listening a moment ago and is now closed, so a request to it is refused. */
async function closedPortUrl(): Promise<string> {
  const server: Server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (address === null || typeof address === "string") {
    throw new Error("The server had no port");
  }

  return `http://127.0.0.1:${address.port}`;
}

/** A server that takes every request and never answers it. */
async function silentServerUrl(): Promise<{ url: string; server: Server }> {
  const server: Server = createServer(() => undefined);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The server had no port");
  }

  return { url: `http://127.0.0.1:${address.port}`, server };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createRevalidate", () => {
  it("POSTs the game id as JSON to the web's route with the secret as a bearer token", async () => {
    const spy = stubFetch(204);
    const revalidate = createRevalidate({
      webInternalUrl: "http://web.internal:3000/ignored/",
      secret: SECRET,
    });

    await revalidate({ bggGameId: 362_976 });

    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "http://web.internal:3000/api/internal/revalidate"
    );
    expect(init).toMatchObject({
      method: "POST",
      headers: {
        authorization: `Bearer ${SECRET}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ bggGameId: 362_976 }),
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([401, 404, 500])(
    "rejects with the status when the web answers %i",
    async (status) => {
      stubFetch(status);
      const revalidate = createRevalidate({
        webInternalUrl: "http://web.internal:3000",
        secret: SECRET,
      });

      await expect(revalidate({ bggGameId: 1 })).rejects.toThrow(
        `Revalidate failed with ${status}`
      );
    }
  );

  it("rejects when the web is unreachable", async () => {
    const revalidate = createRevalidate({
      webInternalUrl: await closedPortUrl(),
      secret: SECRET,
    });

    await expect(revalidate({ bggGameId: 1 })).rejects.toThrow();
  });

  it("rejects with a timeout error, reason timeout, when the web does not answer in time", async () => {
    const { url, server } = await silentServerUrl();
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(20));
    const revalidate = createRevalidate({
      webInternalUrl: url,
      secret: SECRET,
    });

    try {
      const rejection = await revalidate({ bggGameId: 1 }).then(
        () => undefined,
        (error: unknown) => error
      );

      expect(rejection).toBeInstanceOf(RevalidateTimeoutError);
      expect(rejection).toMatchObject({ reason: "timeout" });
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("rejects with a timeout error, reason timeout, when undici's connect timeout fires first", async () => {
    const connectTimeout = Object.assign(
      new Error("Connect Timeout Error (attempted address: 10.0.0.9:3000)"),
      { name: "ConnectTimeoutError", code: "UND_ERR_CONNECT_TIMEOUT" }
    );
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("fetch failed", { cause: connectTimeout })
    );
    const revalidate = createRevalidate({
      webInternalUrl: "http://web.internal:3000",
      secret: SECRET,
    });

    const rejection = await revalidate({ bggGameId: 1 }).then(
      () => undefined,
      (error: unknown) => error
    );

    expect(rejection).toBeInstanceOf(RevalidateTimeoutError);
    expect(rejection).toMatchObject({ reason: "timeout" });
  });

  it.each([
    { source: "a refused connection", cause: { code: "ECONNREFUSED" } },
    { source: "a cause with no code", cause: new Error("socket hang up") },
    {
      source: "a cause that is not an object",
      cause: "UND_ERR_CONNECT_TIMEOUT",
    },
  ])(
    "rejects a fetch failure from $source with the error itself, not a timeout",
    async ({ cause }) => {
      const failure = new TypeError("fetch failed", { cause });
      vi.spyOn(globalThis, "fetch").mockRejectedValue(failure);
      const revalidate = createRevalidate({
        webInternalUrl: "http://web.internal:3000",
        secret: SECRET,
      });

      await expect(revalidate({ bggGameId: 1 })).rejects.toBe(failure);
    }
  );

  it("rejects an unreachable web with an error that is not a timeout", async () => {
    const revalidate = createRevalidate({
      webInternalUrl: await closedPortUrl(),
      secret: SECRET,
    });

    const rejection = await revalidate({ bggGameId: 1 }).then(
      () => undefined,
      (error: unknown) => error
    );

    expect(rejection).toBeInstanceOf(Error);
    expect(rejection).not.toBeInstanceOf(RevalidateTimeoutError);
  });
});
