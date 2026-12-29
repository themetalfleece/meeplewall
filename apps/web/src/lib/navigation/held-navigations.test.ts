// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HELD_RETRY_MAX_MS,
  HELD_RETRY_MIN_MS,
  HELD_RETRYING_MIN_MS,
  HeldNavigations,
  isCollectionNavigation,
  type WatchedPage,
} from "./held-navigations";

const answered = new Response("payload", { status: 200 });

const GAME = "/u/ann/g/13-catan";
/** The game's address as the router asks for it. */
const GAME_URL = `${GAME}?_rsc=x`;

let held: HeldNavigations;

beforeEach(() => {
  vi.useFakeTimers();
  held = new HeldNavigations();
  held.show({ collection: "/u/ann", gameSegment: null });
  held.leave({ to: GAME, isWaiting: true });
  window.history.replaceState(null, "", "/u/ann");
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A page whose game never shows on its own. */
function pageWith(page: Partial<WatchedPage> = {}): WatchedPage {
  return {
    refresh: () => undefined,
    isShown: () => false,
    isLoadingCode: () => false,
    load: () => undefined,
    ...page,
  };
}

/** What a sent request has come to so far. */
function outcomeOf(request: Promise<Response>): { settled: boolean } {
  const outcome = { settled: false };
  const settle = () => {
    outcome.settled = true;
  };
  request.then(settle, settle);

  return outcome;
}

function goOffline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
}

describe("HeldNavigations", () => {
  it("hands on an answer below 500 at once, holding nothing", async () => {
    const notFound = new Response("", { status: 404 });

    expect(
      await held.send({
        url: GAME_URL,
        isWholePage: false,
        send: async () => answered,
      })
    ).toBe(answered);
    expect(
      await held.send({
        url: GAME_URL,
        isWholePage: false,
        send: async () => notFound,
      })
    ).toBe(notFound);
    expect(held.getSnapshot()).toBeNull();
  });

  it.each([500, 503])(
    "holds a request answered %i, saying it failed, until a retry is answered",
    async (status) => {
      const request = vi
        .fn<() => Promise<Response>>()
        .mockResolvedValueOnce(new Response("", { status }))
        .mockResolvedValue(answered);
      const listener = vi.fn();
      held.subscribe(listener);

      const sent = held.send({
        url: GAME_URL,
        isWholePage: false,
        send: request,
      });
      const outcome = outcomeOf(sent);
      await vi.advanceTimersByTimeAsync(0);

      expect(outcome.settled).toBe(false);
      expect(held.getSnapshot()).toEqual({
        reason: "failed",
        isRetrying: false,
      });
      expect(listener).toHaveBeenCalledTimes(1);

      void held.retry();

      expect(held.getSnapshot()).toEqual({
        reason: "failed",
        isRetrying: true,
      });
      expect(await sent).toBe(answered);
      await vi.advanceTimersByTimeAsync(0);
      expect(held.getSnapshot()).toBeNull();
    }
  );

  it("says the browser is offline, and shows a retry that fails again for a second", async () => {
    goOffline();
    void held.send({
      url: GAME_URL,
      isWholePage: false,
      send: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(held.getSnapshot()).toEqual({
      reason: "offline",
      isRetrying: false,
    });

    void held.retry();
    await vi.advanceTimersByTimeAsync(HELD_RETRYING_MIN_MS - 1);
    expect(held.getSnapshot()).toEqual({ reason: "offline", isRetrying: true });

    await vi.advanceTimersByTimeAsync(1);
    expect(held.getSnapshot()).toEqual({
      reason: "offline",
      isRetrying: false,
    });
  });

  it("sends what it holds again as the connection returns", async () => {
    goOffline();
    vi.spyOn(window, "fetch").mockResolvedValue(answered);
    held.watch(pageWith());
    const request = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(answered);
    const sent = held.send({
      url: GAME_URL,
      isWholePage: false,
      send: request,
    });
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new Event("online"));

    expect(await sent).toBe(answered);
  });

  it("sends it again on its own after a wait that doubles", async () => {
    const request = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(new Response("", { status: 502 }));
    void held.send({ url: GAME_URL, isWholePage: false, send: request });
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(HELD_RETRY_MIN_MS);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(HELD_RETRY_MIN_MS);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(HELD_RETRY_MIN_MS);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("fails quietly with no game on its way, as for a refresh the page made itself, and goes on asking", async () => {
    const request = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValue(answered);
    held.leave({ to: "/u/ann", isWaiting: false });

    const sent = held.send({
      url: "/u/ann?_rsc=y",
      isWholePage: true,
      send: request,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(held.getSnapshot()).toBeNull();

    await vi.advanceTimersByTimeAsync(HELD_RETRY_MIN_MS);
    expect(await sent).toBe(answered);
  });

  it("sends what it holds quietly again at once when asked to", async () => {
    const request = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValue(answered);
    held.leave({ to: "/u/ann", isWaiting: false });
    const sent = held.send({
      url: "/u/ann?_rsc=y",
      isWholePage: true,
      send: request,
    });
    await vi.advanceTimersByTimeAsync(0);

    void held.retry();

    expect(held.getSnapshot()).toBeNull();
    expect(await sent).toBe(answered);
  });

  /** A request for a game or a whole page that a server that is down refuses. */
  function refuse({
    url = GAME_URL,
    isWholePage = false,
  }: {
    url?: string;
    isWholePage?: boolean;
  } = {}) {
    const send = vi.fn(async () => new Response("", { status: 503 }));
    void held.send({ url, isWholePage, send });

    return send;
  }

  /** A request the server answers. */
  function answer(url: string) {
    return held.send({ url, isWholePage: false, send: async () => answered });
  }

  /** Watches the page, counting the refreshes the router is asked for. */
  function watchRefreshes() {
    const refresh = vi.fn();
    held.watch(pageWith({ refresh }));

    return refresh;
  }

  it("stops saying anything of a failed game once the visitor opens another, and has the router refresh the page in its place once the server answers for that one", async () => {
    const refresh = vi.fn(() => {
      void held.send({
        url: "/u/ann/g/2-bravo?_rsc=z",
        isWholePage: true,
        send: async () => answered,
      });
    });
    held.watch(pageWith({ refresh }));
    const send = refuse();
    await vi.advanceTimersByTimeAsync(0);
    expect(held.getSnapshot()).not.toBeNull();

    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(held.getSnapshot()).toBeNull();
    expect(refresh).not.toHaveBeenCalled();

    await answer("/u/ann/g/2-bravo?_rsc=y");
    // Only after the event the router takes the answer in.
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(held.isHolding).toBe(false);
  });

  it("refreshes the page in a failed game's place after a wait when the next game asks for nothing", async () => {
    const refresh = watchRefreshes();
    refuse();
    await vi.advanceTimersByTimeAsync(0);

    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    await vi.advanceTimersByTimeAsync(HELD_RETRY_MIN_MS + 1);

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sends a failed game's request again at once as Back or Forward returns to the game, saying so if it fails again", async () => {
    const refresh = watchRefreshes();
    const send = refuse();
    await vi.advanceTimersByTimeAsync(0);
    held.leave({ to: "/u/ann", isWaiting: false });
    await vi.advanceTimersByTimeAsync(10 * HELD_RETRY_MIN_MS);
    // Its answer may load the game in full, away from the collection.
    expect(send).toHaveBeenCalledTimes(1);

    held.leave({ to: GAME, isWaiting: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledTimes(2);
    expect(held.getSnapshot()).toEqual({ reason: "failed", isRetrying: false });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("tells of a game's request the router sent before Back or Forward was noted here", async () => {
    held.leave({ to: "/u/ann", isWaiting: false });
    refuse();

    held.leave({ to: GAME, isWaiting: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(held.getSnapshot()).toEqual({ reason: "failed", isRetrying: false });
  });

  it("replaces a failed refresh of the page at once as the visitor opens a game, which it would hold up", async () => {
    const refresh = watchRefreshes();
    held.leave({ to: "/u/ann", isWaiting: false });
    refuse({ url: "/u/ann?_rsc=y", isWholePage: true });
    await vi.advanceTimersByTimeAsync(0);

    held.leave({ to: GAME, isWaiting: true });
    // Only once the router has taken the navigation, whose page the refresh is then for.
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sends a failed refresh of the page again at once as the visitor goes back to the collection, and replaces it as they leave that", async () => {
    const refresh = watchRefreshes();
    const send = refuse({ isWholePage: true });
    await vi.advanceTimersByTimeAsync(0);

    held.leave({ to: "/u/ann", isWaiting: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(refresh).not.toHaveBeenCalled();

    held.leave({ to: "/about", isWaiting: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes the page for an earlier game's request that fails only after the next game was answered, saying nothing", async () => {
    const refresh = watchRefreshes();
    let fail: (error: Error) => void = () => undefined;
    void held.send({
      url: GAME_URL,
      isWholePage: false,
      send: () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    });
    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    await answer("/u/ann/g/2-bravo?_rsc=y");
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).not.toHaveBeenCalled();

    fail(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(0);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(held.getSnapshot()).toBeNull();
  });

  it("refreshes nothing as the visitor leaves a page with every request answered", async () => {
    const refresh = watchRefreshes();
    await answer(GAME_URL);

    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    await answer("/u/ann/g/2-bravo?_rsc=y");
    window.history.replaceState(null, "", "/u/ann/g/2-bravo");
    held.arrive();
    await vi.advanceTimersByTimeAsync(HELD_RETRY_MAX_MS);

    expect(refresh).not.toHaveBeenCalled();
  });

  it("tells of the refresh that failed in place of what it held while the visitor waits for the next game", async () => {
    held.watch(
      pageWith({
        refresh: () => {
          refuse({ url: "/u/ann/g/2-bravo?_rsc=z", isWholePage: true });
        },
      })
    );
    refuse({ isWholePage: true });
    await vi.advanceTimersByTimeAsync(0);

    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(held.getSnapshot()).toEqual({ reason: "failed", isRetrying: false });
  });

  /** A request that hangs until it is failed by hand. */
  function hang({ url, isWholePage }: { url: string; isWholePage: boolean }) {
    let fail: () => void = () => undefined;
    const send = vi
      .fn<() => Promise<Response>>()
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          fail = () => reject(new TypeError("Failed to fetch"));
        })
      )
      .mockResolvedValue(answered);
    const sent = outcomeOf(held.send({ url, isWholePage, send }));

    return { send, sent, fail: () => fail() };
  }

  it.each(["the refresh first", "the game first"])(
    "keeps a game's request, tells of it and answers it when it and a refresh from before the visitor opened it fail in one tick, %s",
    async (order) => {
      // The router queues the refresh behind the game's navigation, so it sends nothing yet.
      const refresh = watchRefreshes();
      held.leave({ to: "/u/ann", isWaiting: false });
      const page = hang({ url: "/u/ann?_rsc=y", isWholePage: true });
      held.leave({ to: GAME, isWaiting: true });
      const game = hang({ url: GAME_URL, isWholePage: false });

      if (order === "the refresh first") {
        page.fail();
        game.fail();
      } else {
        game.fail();
        page.fail();
      }
      await vi.advanceTimersByTimeAsync(1);
      expect(held.getSnapshot()).toEqual({
        reason: "failed",
        isRetrying: false,
      });

      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(1);
      expect(game.sent.settled).toBe(true);
      expect(refresh).toHaveBeenCalled();
      expect(held.getSnapshot()).toBeNull();
    }
  );

  it("keeps what it holds when the router asks for a whole page nobody asked it to refresh", async () => {
    refuse();
    await vi.advanceTimersByTimeAsync(0);

    await held.send({
      url: `${GAME}?_rsc=z`,
      isWholePage: true,
      send: async () => answered,
    });

    expect(held.isHolding).toBe(true);
  });

  it("says nothing of a retry that fails after the visitor opened another game", async () => {
    let fail: () => void = () => undefined;
    const send = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          fail = () => resolve(new Response("", { status: 503 }));
        })
      );
    void held.send({ url: GAME_URL, isWholePage: false, send });
    await vi.advanceTimersByTimeAsync(0);
    void held.retry();
    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    hang({ url: "/u/ann/g/2-bravo?_rsc=y", isWholePage: false });
    const listener = vi.fn();
    held.subscribe(listener);

    fail();
    await vi.advanceTimersByTimeAsync(HELD_RETRYING_MIN_MS);

    expect(send).toHaveBeenCalledTimes(2);
    expect(listener).not.toHaveBeenCalled();
    expect(held.getSnapshot()).toBeNull();
  });

  it("leaves the next game's failure told when a retry of an earlier one is answered", async () => {
    let succeed: () => void = () => undefined;
    const send = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          succeed = () => resolve(answered);
        })
      );
    void held.send({ url: GAME_URL, isWholePage: false, send });
    await vi.advanceTimersByTimeAsync(0);
    void held.retry();
    held.leave({ to: "/u/ann/g/2-bravo", isWaiting: true });
    refuse({ url: "/u/ann/g/2-bravo?_rsc=y" });
    await vi.advanceTimersByTimeAsync(0);
    expect(held.getSnapshot()).not.toBeNull();

    succeed();
    await vi.advanceTimersByTimeAsync(0);

    expect(held.getSnapshot()).toEqual({ reason: "failed", isRetrying: false });
  });

  describe("the guard", () => {
    const STRANDED_MS = 6000;

    it("refreshes the page, then loads the game in full, when the visitor waits with nothing on its way", async () => {
      const load = vi.fn();
      const refresh = vi.fn();
      held.watch(pageWith({ load, refresh }));
      held.leave({ to: `${GAME}?sort=year`, isWaiting: true });

      await vi.advanceTimersByTimeAsync(2500);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(load).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(STRANDED_MS);

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledWith(`${GAME}?sort=year`);
    });

    it("refreshes nothing for a game that shows a moment after its answer ends", async () => {
      const refresh = vi.fn();
      let isShown = false;
      held.watch(pageWith({ refresh, isShown: () => isShown }));
      held.leave({ to: GAME, isWaiting: true });
      await vi.advanceTimersByTimeAsync(900);
      await answer(GAME_URL);
      // One look finds nothing on its way, the page still drawing what came.
      await vi.advanceTimersByTimeAsync(300);
      isShown = true;

      await vi.advanceTimersByTimeAsync(STRANDED_MS);

      expect(refresh).not.toHaveBeenCalled();
      expect(held.isWaitingFor(GAME)).toBe(false);
    });

    it("loads the game with the filters the visitor has set since, and no fragment", async () => {
      const load = vi.fn();
      held.watch(pageWith({ load }));
      held.leave({ to: GAME, isWaiting: true });
      window.history.replaceState(null, "", `${GAME}?q=a#main-content`);

      await vi.advanceTimersByTimeAsync(2 * STRANDED_MS);

      expect(load).toHaveBeenCalledWith(`${GAME}?q=a`);
    });

    it("never loads it while a request is in flight, or its answer still streams, however slow", async () => {
      const load = vi.fn();
      vi.spyOn(window, "fetch").mockImplementation(
        () =>
          new Promise((resolve) => {
            // Its body never ends.
            setTimeout(
              () => resolve(new Response(new ReadableStream())),
              60_000
            );
          })
      );
      held.watch(pageWith({ load }));
      held.leave({ to: GAME, isWaiting: true });
      void window.fetch(GAME_URL, { headers: { rsc: "1" } });

      await vi.advanceTimersByTimeAsync(120_000);

      expect(load).not.toHaveBeenCalled();
    });

    it("loads it after one refresh that changed nothing, and never while the page's code is on its way", async () => {
      const load = vi.fn();
      let isCodeLoading = true;
      const refresh = vi.fn(() => {
        void answer("/u/ann/g/13-catan?_rsc=z");
      });
      held.watch(
        pageWith({ load, refresh, isLoadingCode: () => isCodeLoading })
      );
      held.leave({ to: GAME, isWaiting: true });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(refresh).not.toHaveBeenCalled();
      expect(load).not.toHaveBeenCalled();

      isCodeLoading = false;
      await vi.advanceTimersByTimeAsync(2 * STRANDED_MS);

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledTimes(1);
    });

    it("never loads it while a failed request is held and sent again", async () => {
      const load = vi.fn();
      held.watch(pageWith({ load }));
      held.leave({ to: GAME, isWaiting: true });
      refuse();

      await vi.advanceTimersByTimeAsync(5 * HELD_RETRY_MAX_MS);

      expect(load).not.toHaveBeenCalled();
    });

    it("ends the wait, loading nothing, where the game shows after all", async () => {
      const load = vi.fn();
      const refresh = vi.fn();
      held.watch(
        pageWith({ load, refresh, isShown: (pathname) => pathname === GAME })
      );
      held.leave({ to: GAME, isWaiting: true });

      await vi.advanceTimersByTimeAsync(STRANDED_MS);

      expect(load).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
      expect(held.isWaitingFor(GAME)).toBe(false);
    });

    it("stops as the collection leaves the page at the awaited game's address, and goes on once one shows there again", async () => {
      const load = vi.fn();
      const refresh = vi.fn();
      const isLoadingCode = vi.fn(() => false);
      held.watch(pageWith({ load, refresh, isLoadingCode }));
      window.history.replaceState(null, "", GAME);

      held.leave({ to: GAME, isWaiting: false });
      held.show(null);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(2 * STRANDED_MS);
      expect(isLoadingCode).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();

      held.show({ collection: "/u/ann", gameSegment: "13-catan" });
      await vi.advanceTimersByTimeAsync(2 * STRANDED_MS);

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledWith(GAME);
    });

    it("forgets a game awaited on a page that has gone once a collection shows at another address", async () => {
      const load = vi.fn();
      const refresh = vi.fn();
      held.watch(pageWith({ load, refresh }));
      window.history.replaceState(null, "", GAME);
      held.leave({ to: GAME, isWaiting: false });
      held.show(null);

      window.history.replaceState(null, "", "/u/bob");
      held.show({ collection: "/u/bob", gameSegment: null });
      await vi.advanceTimersByTimeAsync(2 * STRANDED_MS);

      expect(held.isWaitingFor(GAME)).toBe(false);
      expect(refresh).not.toHaveBeenCalled();
      expect(load).not.toHaveBeenCalled();
    });
  });

  it("goes on waiting for a failed game its own link asks for again", async () => {
    refuse();
    await vi.advanceTimersByTimeAsync(0);

    held.leave({ to: GAME, isWaiting: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(held.getSnapshot()).not.toBeNull();
  });

  it("sends a request repeated while it fails once, answering each with a body to read", async () => {
    const request = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValue(new Response("payload"));
    const first = held.send({
      url: GAME_URL,
      isWholePage: false,
      send: request,
    });
    const second = held.send({
      url: GAME_URL,
      isWholePage: false,
      send: request,
    });
    await vi.advanceTimersByTimeAsync(0);

    void held.retry();

    expect(await (await first).text()).toBe("payload");
    expect(await (await second).text()).toBe("payload");
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("has an answer name the address the visitor is at by then, which the router loads for another build's", async () => {
    held.noteSearch("?sort=year");
    const request = held.send({
      url: GAME_URL,
      isWholePage: false,
      send: async () => new Response("payload"),
    });
    held.leave({ to: "/u/ann", isWaiting: false });

    expect((await request).url).toBe(
      new URL("/u/ann?sort=year", window.location.href).href
    );
  });

  it("has an answer name the collection shown since, not the page the last one was left for", async () => {
    held.noteSearch(null);
    held.leave({ to: "/", isWaiting: false });
    held.show({ collection: "/u/ann", gameSegment: null });
    window.history.replaceState(null, "", "/u/ann?sort=year");

    const answer = await held.send({
      url: "/u/ann?sort=year&_rsc=x",
      isWholePage: true,
      send: async () => new Response("payload"),
    });

    expect(answer.url).toBe(
      new URL("/u/ann?sort=year", window.location.href).href
    );
  });

  it("has an answer name the shelf the followed link did, until the rail's state changes", async () => {
    held.noteSearch("?q=az");
    held.leave({
      to: `${GAME}?shelf=wishlist`,
      isWaiting: true,
      linkedSearch: "?shelf=wishlist",
    });
    const send = async () => new Response("payload");

    const first = await held.send({ url: GAME_URL, isWholePage: false, send });
    held.noteSearch("?sort=year");
    const second = await held.send({ url: GAME_URL, isWholePage: false, send });
    held.noteSearch("?q=az");
    const third = await held.send({ url: GAME_URL, isWholePage: false, send });

    const { href } = window.location;
    expect(first.url).toBe(new URL(`${GAME}?shelf=wishlist`, href).href);
    expect(second.url).toBe(new URL(`${GAME}?sort=year`, href).href);
    expect(third.url).toBe(new URL(`${GAME}?q=az`, href).href);
  });

  it("leaves the answer for the name a redirect gave the game its own address", async () => {
    held.leave({
      to: GAME_URL.replace("/g/13-catan", "/g/13-old"),
      isWaiting: true,
    });

    const answer = await held.send({
      url: GAME_URL,
      isWholePage: false,
      send: async () => new Response("payload"),
    });

    expect(answer.url).toBe("");
  });

  it("leaves a redirected answer its own address", async () => {
    const redirected = Object.defineProperties(new Response("payload"), {
      redirected: { value: true },
      url: { value: "https://ci.invalid/u/Ann" },
    });

    expect(
      await held.send({
        url: GAME_URL,
        isWholePage: false,
        send: async () => redirected,
      })
    ).toHaveProperty("url", "https://ci.invalid/u/Ann");
  });

  it("ends the wait once the page at the game's address shows it, and not as another page does", async () => {
    void held.send({
      url: GAME_URL,
      isWholePage: false,
      send: async () => new Response("", { status: 500 }),
    });
    await vi.advanceTimersByTimeAsync(0);

    held.arrive();
    expect(held.getSnapshot()).not.toBeNull();

    window.history.replaceState(null, "", `${GAME}?q=a`);
    held.arrive();
    expect(held.getSnapshot()).toBeNull();
  });

  it("holds the requests of the collection the page shows, and leaves Back to another one, which the address already names, to the router", async () => {
    const answers = vi
      .spyOn(window, "fetch")
      .mockResolvedValue(new Response("", { status: 503 }));
    held.watch(pageWith());
    held.show({ collection: "/u/ann", gameSegment: null });
    window.history.replaceState(null, "", "/u/bob");
    const init = { headers: { rsc: "1" } };

    const other = outcomeOf(window.fetch("/u/bob?_rsc=x", init));
    const own = outcomeOf(window.fetch("/u/ann?_rsc=x", init));
    await vi.advanceTimersByTimeAsync(0);

    expect(answers).toHaveBeenCalledTimes(2);
    expect(other.settled).toBe(true);
    expect(own.settled).toBe(false);
  });

  it("passes on a request the router gave up itself", async () => {
    const aborted = new DOMException("Aborted", "AbortError");

    await expect(
      held.send({
        url: GAME_URL,
        isWholePage: false,
        send: () => Promise.reject(aborted),
      })
    ).rejects.toBe(aborted);
    expect(held.getSnapshot()).toBeNull();
  });
});

describe("HeldNavigations' watch", () => {
  /** The router's state tree with the marker for what to fetch at the root, or under it. */
  function treeMarked(place: "root" | "page"): string {
    const page = ["__PAGE__", {}, null, place === "page" ? "refetch" : null];

    return encodeURIComponent(
      JSON.stringify([
        "",
        { children: page },
        null,
        place === "root" ? "refetch" : null,
      ])
    );
  }

  it.each([
    { name: "a whole page", tree: treeMarked("root"), isSentAgain: true },
    { name: "a part of it", tree: treeMarked("page"), isSentAgain: false },
    { name: "an unreadable tree", tree: "%", isSentAgain: false },
  ])(
    "tells $name by the router's state tree",
    async ({ tree, isSentAgain }) => {
      const send = vi
        .spyOn(window, "fetch")
        .mockResolvedValue(new Response("", { status: 503 }));
      held.watch(pageWith());
      void window.fetch(GAME_URL, {
        headers: { rsc: "1", "next-router-state-tree": tree },
      });
      await vi.advanceTimersByTimeAsync(0);

      held.leave({ to: "/u/ann", isWaiting: false });
      await vi.advanceTimersByTimeAsync(0);

      expect(send).toHaveBeenCalledTimes(isSentAgain ? 2 : 1);
    }
  );
});

describe("isCollectionNavigation", () => {
  const init = { headers: { rsc: "1" } };
  const collection = { collection: "/u/ann", gameSegment: null };

  it.each([
    "/u/ann/g/13-catan?_rsc=x",
    "/u/Ann?_rsc=x",
    new URL("/u/ann?_rsc=x", window.location.href),
  ])("is true for the router's request for %s", (input) => {
    expect(isCollectionNavigation({ input, init, collection })).toBe(true);
  });

  it.each<[string, string, RequestInit | undefined]>([
    ["a request that is not the router's", "/u/ann", undefined],
    ["the site's own API", "/api/sync/ann", init],
    ["another collection", "/u/bob?_rsc=x", init],
    ["another page", "/about?_rsc=x", init],
    ["another origin", "https://example.com/u/ann", init],
    ["a post", "/u/ann", { ...init, method: "POST" }],
    [
      "a prefetch",
      "/u/ann/g/13?_rsc=x",
      { headers: { rsc: "1", "next-router-prefetch": "1" } },
    ],
  ])("is false for %s", (_name, input, options) => {
    expect(isCollectionNavigation({ input, init: options, collection })).toBe(
      false
    );
  });

  it("is false on a page that shows no collection", () => {
    expect(
      isCollectionNavigation({
        input: "/u/ann?_rsc=x",
        init,
        collection: null,
      })
    ).toBe(false);
  });
});
