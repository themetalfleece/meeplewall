// @vitest-environment jsdom

import { act, type ReactNode, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getByRole, queryByRole } from "@testing-library/dom";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { TurnstileContext } from "@/components/Turnstile/Turnstile.hooks";
import type { GameFetchStatusBody } from "@/lib/sync/game-fetch-status";

const navigation = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  pathname: "/g/99",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: navigation.refresh,
    replace: navigation.replace,
  }),
  usePathname: () => navigation.pathname,
}));

const { GameFetch } = await import("./GameFetch.component");
const { default: styles } = await import("./GameFetch.module.css");
const { GameArrival } = await import("./GameArrival.component");
const { STATUS_POLL_INTERVAL_MS } = await import("@/lib/live/status-poll");
const { MAX_ARRIVAL_ATTEMPTS } = await import("./GameFetch.constants");

const BGG_ID = 99;
const FETCH_URL = "/api/game-fetch/99";
const BROWSER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const getToken = vi.fn(async (action: string) => `token-for-${action}`);

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), init);
}

function status(body: GameFetchStatusBody, code = 200): Response {
  return json(body, { status: code });
}

/** Answers the fetch route's POST and GET in turn: each list is used up, its last kept. */
function answer({
  post,
  get = [],
}: {
  post: (() => Response)[];
  get?: (() => Response)[];
}) {
  const posts = [...post];
  const gets = [...get];
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      if (String(input) !== FETCH_URL) {
        throw new Error(`Unexpected request to ${String(input)}`);
      }
      const queue = init?.method === "POST" ? posts : gets;
      const next = queue.length > 1 ? queue.shift() : queue[0];
      if (next === undefined) {
        throw new Error(`No ${init?.method ?? "GET"} answer left`);
      }
      return next();
    });
}

function postsOf(fetchSpy: ReturnType<typeof answer>): unknown[] {
  return fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST");
}

function getsOf(fetchSpy: ReturnType<typeof answer>): unknown[] {
  return fetchSpy.mock.calls.filter(([, init]) => init?.method !== "POST");
}

function tree(element: ReactNode) {
  return (
    <QueryClientProvider client={queryClient}>
      <TurnstileContext value={getToken}>
        <main id={MAIN_CONTENT_ID}>{element}</main>
      </TurnstileContext>
    </QueryClientProvider>
  );
}

function render(element: ReactNode = <GameFetch bggId={BGG_ID} />) {
  act(() => {
    root.render(tree(element));
  });
}

/** Lets the token, the request and the query's notifications settle. */
async function settle() {
  await act(() => vi.advanceTimersByTimeAsync(10));
}

function statusText(): string {
  return container.querySelector('[role="status"]')?.textContent ?? "";
}

function headingText(): string {
  return container.querySelector("h1")?.textContent ?? "";
}

/**
 * The waiting block: absent once an answer settles the page, else whether the spinner shows or
 * only keeps its room.
 */
function waitingBlock(): "absent" | "spinning" | "spinner room" {
  const intro = [...container.querySelectorAll("p")].find((paragraph) =>
    paragraph.textContent?.includes("as soon as it arrives")
  );
  const spinner = container.querySelector(
    '[role="status"] [aria-hidden="true"]'
  );
  if (intro === undefined && spinner === null) {
    return "absent";
  }
  const hidden = styles.hidden;
  if (intro === undefined || spinner === null || hidden === undefined) {
    throw new Error("The waiting block is half rendered");
  }
  if (spinner.classList.contains(hidden)) {
    return "spinner room";
  }
  return "spinning";
}

function button(): HTMLButtonElement | null {
  return container.querySelector("button");
}

function setUserAgent(userAgent: string) {
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: userAgent,
  });
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  vi.useFakeTimers();
  setUserAgent(BROWSER_AGENT);
  navigation.pathname = "/g/99";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

/** The link to BGG; what computes a name here drops the no-break space a browser keeps. */
const BGG_LINK_NAME = /^View it on BGG\s*\(opens in a new tab\)$/;

describe("GameFetch on the server", () => {
  it("heads the page as fetching the game, says it shows on arrival, links to it on BGG and says fetching needs JavaScript", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(tree(<GameFetch bggId={BGG_ID} />));

    expect(
      getByRole(rendered, "heading", {
        level: 1,
        name: "Fetching this game from BoardGameGeek",
      }).getAttribute("tabindex")
    ).toBe("-1");
    expect(rendered.textContent).toContain(
      "It is not on Meeplewall yet. This page shows it as soon as it arrives."
    );
    expect(
      getByRole(rendered, "link", {
        name: BGG_LINK_NAME,
      }).getAttribute("href")
    ).toBe("https://boardgamegeek.com/boardgame/99");
    expect(rendered.querySelector("noscript")?.innerHTML).toContain(
      "Fetching this game needs JavaScript."
    );
    expect(getToken).not.toHaveBeenCalled();
  });

  it("hints Cloudflare's script in the page's HTML, since the page asks for a token on its own", () => {
    const html = renderToString(tree(<GameFetch bggId={BGG_ID} />));

    expect(html).toContain(
      '<link rel="preload" href="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" as="script"/>'
    );
  });

  it("shows a still spinner hidden from assistive technology in a polite live region", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(tree(<GameFetch bggId={BGG_ID} />));
    const region = rendered.querySelector('[role="status"]');

    expect(region?.getAttribute("aria-live")).toBe("polite");
    expect(region?.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe("GameFetch", () => {
  it("asks for the fetch once on a visit, with a token for the game action", async () => {
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "queued" })],
    });

    act(() => {
      root.render(
        <StrictMode>{tree(<GameFetch bggId={BGG_ID} />)}</StrictMode>
      );
    });
    await settle();

    expect(getToken).toHaveBeenCalledTimes(1);
    expect(getToken).toHaveBeenCalledWith("game");
    expect(postsOf(fetchSpy)).toEqual([
      [
        FETCH_URL,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: "token-for-game" }),
          signal: expect.any(AbortSignal),
        },
      ],
    ]);
  });

  it("says it is offline and asks for nothing until the connection returns, then asks once", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "queued" })],
    });
    act(() => {
      root.render(tree(<GameFetch bggId={BGG_ID} />));
    });
    await settle();
    expect(statusText()).toBe(
      "You are offline. The fetch starts once the connection returns."
    );
    expect(getToken).not.toHaveBeenCalled();

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await settle();

    expect(getToken).toHaveBeenCalledTimes(1);
    expect(postsOf(fetchSpy)).toHaveLength(1);
  });

  it("asks for no token and no fetch, and polls nothing, when the browser announces a crawler", async () => {
    setUserAgent(
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36"
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render();
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));

    expect(getToken).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(statusText()).toBe("");
  });

  it("announces the start and the wait, and polls every 2 seconds while the fetch waits or runs", async () => {
    let resolveToken: (token: string) => void = () => undefined;
    getToken.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveToken = resolve;
        })
    );
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [
        () => status({ state: "queued" }),
        () => status({ state: "running" }),
      ],
    });

    render();
    await settle();
    expect(statusText()).toBe("Starting the fetch.");

    act(() => resolveToken("the-token"));
    await settle();
    expect(statusText()).toBe(
      "Waiting for BoardGameGeek. Requests go one at a time, so this can take a few minutes."
    );
    expect(getsOf(fetchSpy)).toHaveLength(0);

    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));
    expect(getsOf(fetchSpy)).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));
    expect(getsOf(fetchSpy)).toHaveLength(2);
    expect(statusText()).toBe("Fetching it from BoardGameGeek now.");
    expect(headingText()).toBe("Fetching this game from BoardGameGeek");
    expect(waitingBlock()).toBe("spinning");
    expect(button()).toBeNull();
  });

  it("replaces the address with the game's canonical path when it arrives at another", async () => {
    answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "stored", path: "/g/99-new-game" })],
    });

    render();
    await settle();
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));

    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith("/g/99-new-game");
    expect(navigation.refresh).not.toHaveBeenCalled();
    expect(statusText()).toBe("The game has arrived.");
  });

  it("refreshes the route when the game arrives at the address already canonical", async () => {
    navigation.pathname = "/g/99-new-game";
    answer({
      post: [() => status({ state: "stored", path: "/g/99-new-game" })],
    });

    render();
    await settle();

    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("shows the game again on each answer that still finds the waiting page, five times, then offers a reload, stops polling and leaves no focus behind", async () => {
    const fetchSpy = answer({
      post: [() => status({ state: "stored", path: "/g/99-new-game" })],
      get: [() => status({ state: "stored", path: "/g/99-new-game" })],
    });
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });

    render();
    await settle();
    await act(() =>
      vi.advanceTimersByTimeAsync(
        STATUS_POLL_INTERVAL_MS * (MAX_ARRIVAL_ATTEMPTS - 1)
      )
    );
    expect(navigation.replace).toHaveBeenCalledTimes(MAX_ARRIVAL_ATTEMPTS);
    expect(button()).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));
    expect(navigation.replace).toHaveBeenCalledTimes(MAX_ARRIVAL_ATTEMPTS);
    expect(headingText()).toBe("The game is ready");
    expect(statusText()).toBe("Reload the page to see it.");
    expect(button()?.textContent).toBe("Reload");
    const polls = getsOf(fetchSpy).length;

    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));
    expect(getsOf(fetchSpy)).toHaveLength(polls);
    act(() => button()?.click());
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();

    // Given up, it leaves no focus behind for a later opening of the game.
    act(() => root.render(tree(null)));
    act(() => {
      root.render(
        tree(
          <>
            <h1>New Game</h1>
            <GameArrival bggId={BGG_ID} />
          </>
        )
      );
    });
    expect(document.activeElement).toBe(document.body);
  });

  it("says BGG has no board game with the id, links home, and stops polling", async () => {
    const fetchSpy = answer({
      post: [() => status({ state: "not_found", kind: "unknown" }, 404)],
    });

    render();
    await settle();
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));

    expect(headingText()).toBe("BoardGameGeek has no game with this id");
    expect(statusText()).toBe(
      "The id 99 may be mistyped, or BoardGameGeek has not given it out yet."
    );
    expect(
      getByRole(container, "link", {
        name: "Back to the home page",
      }).getAttribute("href")
    ).toBe("/");
    expect(
      queryByRole(container, "link", {
        name: BGG_LINK_NAME,
      })
    ).toBeNull();
    expect(waitingBlock()).toBe("absent");
    expect(button()).toBeNull();
    expect(getsOf(fetchSpy)).toHaveLength(0);
  });

  it("says BGG lists the id as another kind of thing, and links to it on BGG", async () => {
    answer({
      post: [() => status({ state: "not_found", kind: "not_board_game" }, 404)],
    });

    render();
    await settle();

    expect(headingText()).toBe("This is not a board game");
    expect(waitingBlock()).toBe("absent");
    expect(statusText()).toBe(
      "BoardGameGeek lists 99 as another kind of item, such as an accessory."
    );
    expect(
      getByRole(container, "link", {
        name: BGG_LINK_NAME,
      }).getAttribute("href")
    ).toBe("https://boardgamegeek.com/thing/99");
    expect(button()).toBeNull();
  });

  it("says the game could not be fetched, to try in about an hour, with no button, when BGG could not give it", async () => {
    answer({
      post: [
        () =>
          json(
            { refusal: "unavailable" },
            { status: 503, headers: { "retry-after": "1800" } }
          ),
      ],
    });

    render();
    await settle();

    expect(headingText()).toBe("This game could not be fetched right now");
    expect(statusText()).toBe(
      "BoardGameGeek could not give it. Try again in about an hour."
    );
    expect(button()).toBeNull();
    expect(
      getByRole(container, "link", {
        name: BGG_LINK_NAME,
      }).getAttribute("href")
    ).toBe("https://boardgamegeek.com/boardgame/99");
  });

  it("says busy, try again in a few minutes, when a cap refuses the fetch, and asks again on Try again", async () => {
    const fetchSpy = answer({
      post: [
        () =>
          json(
            { refusal: "busy" },
            { status: 503, headers: { "retry-after": "60" } }
          ),
        () => status({ state: "queued" }, 202),
      ],
      get: [() => status({ state: "queued" })],
    });

    render();
    await settle();
    expect(statusText()).toBe("Busy, try again in a few minutes.");
    expect(headingText()).toBe("Fetching this game from BoardGameGeek");
    expect(waitingBlock()).toBe("spinner room");
    expect(button()?.textContent).toBe("Try again");
    expect(button()?.hasAttribute("aria-disabled")).toBe(false);

    act(() => button()?.click());
    await settle();

    expect(postsOf(fetchSpy)).toHaveLength(2);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(statusText()).toContain("Waiting for BoardGameGeek.");
  });

  it("offers to verify and try again when the bot check fails, having sent nothing", async () => {
    getToken.mockRejectedValueOnce(new Error("Turnstile gave no token"));
    const fetchSpy = answer({ post: [() => status({ state: "queued" }, 202)] });

    render();
    await settle();

    expect(statusText()).toBe(
      "The bot check did not pass, so nothing was fetched."
    );
    expect(button()?.textContent).toBe("Verify and try again");
    expect(postsOf(fetchSpy)).toHaveLength(0);
  });

  it("says the bot check is unavailable, nothing was fetched, and to try again shortly", async () => {
    answer({
      post: [() => json({ refusal: "verify_unavailable" }, { status: 503 })],
    });

    render();
    await settle();

    expect(statusText()).toBe(
      "The bot check is unavailable right now, so nothing was fetched. Try again shortly."
    );
    expect(button()?.textContent).toBe("Try again");
  });

  it("says the fetch request failed, with Try again, when the request fails outright", async () => {
    answer({ post: [() => json({}, { status: 500 })] });

    render();
    await settle();

    expect(statusText()).toBe("The fetch request failed.");
    expect(button()?.textContent).toBe("Try again");
  });

  it("reads a fetch that leaves nothing behind as failed, with Try again", async () => {
    answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "idle" })],
    });

    render();
    await settle();
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));

    expect(headingText()).toBe("This game could not be fetched");
    expect(statusText()).toBe("BoardGameGeek gave nothing back for it.");
    expect(button()?.textContent).toBe("Try again");
  });

  it("keeps Try again mounted, focused and disabled while its request is out and the fetch waits", async () => {
    let resolveToken: (token: string) => void = () => undefined;
    const fetchSpy = answer({
      post: [
        () => json({ refusal: "busy" }, { status: 503 }),
        () => status({ state: "queued" }, 202),
      ],
      get: [() => status({ state: "queued" })],
    });

    render();
    await settle();
    button()?.focus();
    getToken.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveToken = resolve;
        })
    );
    act(() => button()?.click());
    await settle();

    expect(document.activeElement).toBe(button());
    expect(button()?.getAttribute("aria-disabled")).toBe("true");
    act(() => button()?.click());
    expect(getToken).toHaveBeenCalledTimes(2);

    act(() => resolveToken("the-token"));
    await settle();
    expect(postsOf(fetchSpy)).toHaveLength(2);
    expect(document.activeElement).toBe(button());
    expect(button()?.getAttribute("aria-disabled")).toBe("true");
  });

  it("moves focus to the heading when a state with nothing to retry takes the focused button away", async () => {
    answer({
      post: [
        () => json({ refusal: "busy" }, { status: 503 }),
        () => status({ state: "not_found", kind: "unknown" }, 404),
      ],
    });

    render();
    await settle();
    button()?.focus();
    act(() => button()?.click());
    await settle();

    expect(button()).toBeNull();
    expect(document.activeElement).toBe(container.querySelector("h1"));
  });

  it("leaves focus where the page put it when a state with nothing to retry comes first", async () => {
    answer({
      post: [() => status({ state: "not_found", kind: "unknown" }, 404)],
    });

    render();
    await settle();

    expect(document.activeElement).toBe(document.body);
  });

  it("keeps focus on the link as it changes from the game on BGG to the home page", async () => {
    let answerPost: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          answerPost = resolve;
        })
    );

    render();
    await settle();
    const link = getByRole(container, "link", {
      name: BGG_LINK_NAME,
    });
    link.focus();
    answerPost(status({ state: "not_found", kind: "unknown" }, 404));
    await settle();

    expect(document.activeElement).toBe(
      getByRole(container, "link", { name: "Back to the home page" })
    );
  });

  it("does not ask again when it mounts once more for a fetch this tab already asked for", async () => {
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "queued" })],
    });

    render();
    await settle();
    act(() => root.render(tree(null)));
    render();
    await settle();

    expect(postsOf(fetchSpy)).toHaveLength(1);
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(statusText()).toContain("Waiting for BoardGameGeek.");
  });

  it("waits for the request an earlier visit left out, instead of asking twice, and follows its answer", async () => {
    let handToken = (_token: string) => {};
    getToken.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          handToken = resolve;
        })
    );
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "queued" })],
    });

    render();
    await settle();
    act(() => root.render(tree(null)));
    render();
    await settle();
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(statusText()).toContain("Starting the fetch.");

    handToken("late-token");
    await settle();

    expect(getToken).toHaveBeenCalledTimes(1);
    expect(postsOf(fetchSpy)).toHaveLength(1);
    expect(statusText()).toContain("Waiting for BoardGameGeek.");
  });

  it("asks for itself once the request an earlier visit left out has failed", async () => {
    let failToken = (_error: Error) => {};
    getToken.mockImplementationOnce(
      () =>
        new Promise<string>((_resolve, reject) => {
          failToken = reject;
        })
    );
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: "queued" })],
    });

    render();
    await settle();
    act(() => root.render(tree(null)));
    render();
    await settle();
    failToken(new Error("no token"));
    await settle();

    expect(getToken).toHaveBeenCalledTimes(2);
    expect(postsOf(fetchSpy)).toHaveLength(1);
    expect(statusText()).toContain("Waiting for BoardGameGeek.");
  });

  it("asks again when the visitor comes back to a fetch that ended with nothing, instead of spinning", async () => {
    let fetchState: "queued" | "idle" = "queued";
    const fetchSpy = answer({
      post: [() => status({ state: "queued" }, 202)],
      get: [() => status({ state: fetchState })],
    });

    render();
    await settle();
    act(() => root.render(tree(null)));
    fetchState = "idle";
    render();
    await settle();
    expect(postsOf(fetchSpy)).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));
    await settle();

    expect(postsOf(fetchSpy)).toHaveLength(2);
    expect(statusText()).toContain("Waiting for BoardGameGeek.");
  });

  it("keeps the queued answer when a poll read before it lands after it", async () => {
    let resolveToken: (token: string) => void = () => undefined;
    getToken.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveToken = resolve;
        })
    );
    let answerGet: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      if (init?.method === "POST") {
        return status({ state: "queued" }, 202);
      }
      return new Promise((resolve) => {
        answerGet = resolve;
      });
    });

    render();
    await settle();
    act(() => {
      queryClient.refetchQueries({ queryKey: ["game-fetch", BGG_ID] });
    });
    await settle();
    act(() => resolveToken("the-token"));
    await settle();
    answerGet(status({ state: "idle" }));
    await settle();

    expect(statusText()).toContain("Waiting for BoardGameGeek.");
  });
});

describe("GameArrival", () => {
  function renderArrival() {
    act(() => {
      root.render(
        tree(
          <>
            <h1>New Game</h1>
            <GameArrival bggId={BGG_ID} />
          </>
        )
      );
    });
  }

  async function arriveFromWaitingPage() {
    answer({
      post: [() => status({ state: "stored", path: "/g/99-new-game" })],
    });
    render();
    await settle();
    expect(navigation.replace).toHaveBeenCalledWith("/g/99-new-game");
  }

  it("moves focus to the game's title once the waiting page has sent the visitor to it", async () => {
    await arriveFromWaitingPage();

    renderArrival();

    const title = container.querySelector("h1");
    expect(document.activeElement).toBe(title);
    expect(title?.getAttribute("tabindex")).toBe("-1");
  });

  it("leaves focus alone on a game opened any other way", () => {
    renderArrival();

    expect(document.activeElement).toBe(document.body);
    expect(container.querySelector("h1")?.hasAttribute("tabindex")).toBe(false);
  });

  it("leaves focus in a field outside the page's main that the visitor is typing in", async () => {
    await arriveFromWaitingPage();
    // jsdom lays nothing out: every element counts as shown.
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() =>
      Object.assign([new DOMRect(0, 0, 1, 1)], { item: () => null })
    );
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();

    renderArrival();

    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("leaves focus alone once the arrival has lapsed", async () => {
    await arriveFromWaitingPage();
    act(() => root.render(tree(null)));
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    renderArrival();

    expect(document.activeElement).toBe(document.body);
  });

  it("leaves focus alone for a game whose waiting page showed again instead of the game", async () => {
    await arriveFromWaitingPage();
    act(() => root.render(tree(null)));
    queryClient.setQueryData(["game-fetch", BGG_ID], { state: "queued" });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      status({ state: "queued" })
    );
    render();
    await settle();
    act(() => root.render(tree(null)));

    renderArrival();

    expect(document.activeElement).toBe(document.body);
  });

  it("moves focus only once, for the arrival that marked the game", async () => {
    await arriveFromWaitingPage();
    renderArrival();
    act(() => root.render(tree(null)));
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    renderArrival();

    expect(document.activeElement).toBe(document.body);
  });
});
