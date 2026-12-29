import { afterEach, describe, expect, it, vi } from "vitest";
import {
  arrivalNavigation,
  gameFetchQueryKey,
  isFetchWaiting,
  requestGameFetchStart,
  startGameFetch,
} from "./GameFetch.data";

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), init);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("requestGameFetchStart", () => {
  it("posts the token to the game's fetch route and reads where the fetch stands", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json({ state: "queued" }, { status: 202 }));

    expect(await requestGameFetchStart({ bggId: 13, token: "t" })).toEqual({
      kind: "answered",
      status: { state: "queued" },
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/game-fetch/13", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "t" }),
      signal: expect.any(AbortSignal),
    });
  });

  it("reads a 404 as the not-found status it carries", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ state: "not_found", kind: "not_board_game" }, { status: 404 })
    );

    expect(await requestGameFetchStart({ bggId: 13, token: "t" })).toEqual({
      kind: "answered",
      status: { state: "not_found", kind: "not_board_game" },
    });
  });

  it("reads a 503 unavailable as that status with its Retry-After, or the hour without one", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        json(
          { refusal: "unavailable" },
          { status: 503, headers: { "retry-after": "1200" } }
        )
      )
      .mockResolvedValueOnce(json({ refusal: "unavailable" }, { status: 503 }));

    expect(await requestGameFetchStart({ bggId: 13, token: "t" })).toEqual({
      kind: "answered",
      status: { state: "unavailable", retryAfterSeconds: 1200 },
    });
    expect(await requestGameFetchStart({ bggId: 13, token: "t" })).toEqual({
      kind: "answered",
      status: { state: "unavailable", retryAfterSeconds: 3600 },
    });
  });

  it.each([
    [403, "verify_failed"],
    [503, "busy"],
    [503, "verify_unavailable"],
  ] as const)("reads a %i naming %s as that refusal", async (code, refusal) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ refusal }, { status: code })
    );

    expect(await requestGameFetchStart({ bggId: 13, token: "t" })).toEqual({
      kind: "refused",
      refusal,
    });
  });

  it("rejects any other failure, a 503 without a refusal included", async () => {
    for (const response of [
      json({ error: "Invalid game id" }, { status: 400 }),
      json({}, { status: 500 }),
      new Response("Service Unavailable", { status: 503 }),
    ]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(response);

      await expect(
        requestGameFetchStart({ bggId: 13, token: "t" })
      ).rejects.toThrow(`answered ${response.status}`);
    }
  });
});

describe("startGameFetch", () => {
  it("gets a token for the game action and sends it", async () => {
    const getToken = vi.fn(async () => "the-token");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json({ state: "queued" }, { status: 202 }));

    await startGameFetch({ bggId: 13, getToken });

    expect(getToken).toHaveBeenCalledWith("game");
    expect(fetchSpy.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ token: "the-token" })
    );
  });

  it("reports a failed check as verify_failed and sends nothing", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    expect(
      await startGameFetch({
        bggId: 13,
        getToken: () => Promise.reject(new Error("no token")),
      })
    ).toEqual({ kind: "refused", refusal: "verify_failed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects offline, where the script cannot load, rather than blame the check", async () => {
    vi.stubGlobal("navigator", { onLine: false });

    await expect(
      startGameFetch({
        bggId: 13,
        getToken: () => Promise.reject(new Error("no token")),
      })
    ).rejects.toThrow("no token");
  });
});

describe("isFetchWaiting", () => {
  it("polls while the fetch waits or runs, and while a stored game may still show", () => {
    expect(
      isFetchWaiting({ status: { state: "queued" }, exhausted: false })
    ).toBe(true);
    expect(
      isFetchWaiting({ status: { state: "running" }, exhausted: false })
    ).toBe(true);
    expect(
      isFetchWaiting({
        status: { state: "stored", path: "/g/13-catan" },
        exhausted: false,
      })
    ).toBe(true);
  });

  it("stops for a stored game the page gave up on, and for every state that ends the wait", () => {
    expect(
      isFetchWaiting({
        status: { state: "stored", path: "/g/13-catan" },
        exhausted: true,
      })
    ).toBe(false);
    for (const status of [
      { state: "idle" },
      { state: "not_found", kind: "unknown" },
      { state: "unavailable", retryAfterSeconds: 60 },
    ] as const) {
      expect(isFetchWaiting({ status, exhausted: false })).toBe(false);
    }
  });
});

describe("arrivalNavigation", () => {
  it("refreshes at the canonical path and replaces any other", () => {
    expect(
      arrivalNavigation({ path: "/g/13-catan", currentPath: "/g/13-catan" })
    ).toBe("refresh");
    expect(
      arrivalNavigation({ path: "/g/13-catan", currentPath: "/g/13" })
    ).toBe("replace");
    expect(
      arrivalNavigation({ path: "/g/13-catan", currentPath: "/g/13-old-name" })
    ).toBe("replace");
  });
});

describe("gameFetchQueryKey", () => {
  it("keys each game apart", () => {
    expect(gameFetchQueryKey(13)).not.toEqual(gameFetchQueryKey(14));
  });
});
