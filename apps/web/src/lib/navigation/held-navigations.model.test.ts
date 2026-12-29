// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HELD_RETRY_MAX_MS, HeldNavigations } from "./held-navigations";

/*
 * Drives `HeldNavigations` with a small model of Next's router through random orders of what a
 * visitor and a connection do, and holds that nobody is left waiting. The model follows
 * `next/dist/client/components` of Next 16.5:
 *
 * - `app-router-instance.js`, `dispatchAction`: one action runs at a time. A navigation or a
 *   history step takes the place of the one running; a refresh waits for it.
 * - `app-router-state.js`, `navigateToUnknownRoute`: a navigation to a route the router has not
 *   learnt runs until its request is answered. Any other shows its new tree at once.
 * - `render-tree.js`, `updateRenderTreeOnNavigation` and `createRenderTreeForSegment`: a new tree
 *   shares the segments the last one had, still waiting or not, and a history step takes them
 *   from the back and forward cache the same way. The first page is in that cache from its load. `spawnDynamicRequests` asks for the rest.
 * - `reducers/refresh-reducer.js`: a refresh empties that cache and asks for every segment.
 * - `reducers/restore-reducer.js`: a history step never waits for its request.
 */

/** Fixed, so a failure is repeated by its seed. */
const SEEDS = Array.from({ length: 1500 }, (_, index) => index + 1);
const STEPS = 14;
const COLLECTION = "/u/ann";
const GAMES = ["/u/ann/g/1-a", "/u/ann/g/2-b", "/u/ann/g/3-c"];

type ServerState = "up" | "down" | "offline";

interface Segment {
  isFilled: boolean;
}

interface Action {
  run: () => Promise<void> | null;
  isDiscarded: boolean;
}

/** A small seeded generator (mulberry32), so every run of a seed is the same. */
function randomFrom(seed: number): () => number {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The segments of a page, from the root down. A game sits in a part all games share. */
function segmentsOf(path: string): string[] {
  return path === COLLECTION
    ? ["root", "collection", "list"]
    : ["root", "collection", "game", path];
}

/** The pathname with no query, which the held requests are told apart by. */
function pathOf(address: string): string {
  return new URL(address, window.location.origin).pathname;
}

class Server {
  state: ServerState = "up";
  readonly #random: () => number;

  constructor(random: () => number) {
    this.#random = random;
  }

  /** Answers after a random time, by the state the server is in then. */
  async answer(): Promise<Response> {
    const isSlow = this.#random() < 0.2;
    const ms = Math.floor(this.#random() * (isSlow ? 20_000 : 300));
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (this.state === "offline") {
      throw new TypeError("Failed to fetch");
    }

    return new Response("payload", {
      status: this.state === "up" ? 200 : 503,
    });
  }
}

class RouterModel {
  /** The address the router's state is at, which the window's follows once the page shows. */
  address = COLLECTION;
  #tree = new Map<string, Segment>();
  #cache = new Map<string, Segment>();
  #learnt = new Set<string>();
  #running: Action | null = null;
  #waiting: Action[] = [];
  #history = [COLLECTION];
  #index = 0;
  #isPush = false;
  #requests = 0;
  /** The pathname of the page that shows in full, or null while its skeleton does. */
  #shown: string | null = COLLECTION;
  readonly #random: () => number;
  readonly #onShown: () => void;

  constructor({
    random,
    onShown,
  }: {
    random: () => number;
    onShown: () => void;
  }) {
    this.#random = random;
    this.#onShown = onShown;
    for (const name of segmentsOf(COLLECTION)) {
      this.#segment(name).isFilled = true;
    }
  }

  /** Whether the page at the router's address shows, with nothing left to arrive. */
  get isSettled(): boolean {
    return (
      this.#running === null &&
      [...this.#tree.values()].every((segment) => segment.isFilled)
    );
  }

  /** Whether the page at `path` shows in full, as the page itself can tell. */
  isShown(path: string): boolean {
    return this.#shown === path;
  }

  navigate({ to, isReplace }: { to: string; isReplace: boolean }): void {
    const isKnown = this.#learnt.has(to) || this.#random() < 0.5;
    this.#start(
      {
        isDiscarded: false,
        run: () => {
          if (isKnown) {
            this.#show({ address: to, isPush: !isReplace, isFull: false });
            return null;
          }

          return this.#ask({ address: to, isWholePage: false }).then(() => {
            this.#learnt.add(to);
          });
        },
      },
      () => this.#show({ address: to, isPush: !isReplace, isFull: true })
    );
  }

  refresh(): void {
    const action: Action = {
      isDiscarded: false,
      run: () => {
        this.#cache.clear();
        this.#tree.clear();
        const names = segmentsOf(pathOf(this.address));
        const segments = names.map((name) => this.#segment(name));
        void this.#ask({ address: this.address, isWholePage: true }).then(() =>
          this.#fill(segments)
        );
        return null;
      },
    };
    if (this.#running !== null) {
      this.#waiting.push(action);
      return;
    }
    action.run();
  }

  /** Back or Forward, or null at the history's end. */
  step(by: number): string | null {
    const address = this.#history[this.#index + by];
    if (address === undefined) {
      return null;
    }
    this.#index += by;
    window.history.replaceState(null, "", address);
    this.#start({
      isDiscarded: false,
      run: () => {
        this.address = address;
        this.#isPush = false;
        this.#build({ address, from: this.#cache });
        return null;
      },
    });

    return address;
  }

  #start(action: Action, finish?: () => void): void {
    if (this.#running !== null) {
      this.#running.isDiscarded = true;
    }
    this.#running = action;
    const end = () => {
      if (this.#running !== action) {
        return;
      }
      this.#running = null;
      const waiting = this.#waiting;
      this.#waiting = [];
      for (const next of waiting) {
        next.run();
      }
      this.#commit();
    };
    const running = action.run();
    if (running === null) {
      end();
      return;
    }
    void running.then(() => {
      if (!action.isDiscarded) {
        finish?.();
      }
      end();
    });
  }

  #show({
    address,
    isPush,
    isFull,
  }: {
    address: string;
    isPush: boolean;
    /** Whether the answer that made the tree brought its new segments with it. */
    isFull: boolean;
  }): void {
    this.address = address;
    this.#isPush = isPush;
    this.#build({ address, from: this.#tree, isFull });
  }

  #build({
    address,
    from,
    isFull = false,
  }: {
    address: string;
    from: Map<string, Segment>;
    isFull?: boolean;
  }): void {
    const shared = new Map(from);
    this.#tree = new Map();
    const missing: Segment[] = [];
    for (const name of segmentsOf(pathOf(address))) {
      const segment = shared.get(name);
      if (segment === undefined) {
        const added = this.#segment(name);
        added.isFilled = isFull;
        missing.push(added);
      } else {
        this.#tree.set(name, segment);
      }
    }
    if (missing.some((segment) => !segment.isFilled)) {
      // A page the router had prefetched in full asks for nothing.
      if (this.#random() < 0.2) {
        this.#fill(missing);
        return;
      }
      void this.#ask({ address, isWholePage: false }).then(() =>
        this.#fill(missing)
      );
    }
  }

  #segment(name: string): Segment {
    const segment = { isFilled: false };
    this.#tree.set(name, segment);
    this.#cache.set(name, segment);

    return segment;
  }

  #fill(segments: Segment[]): void {
    for (const segment of segments) {
      segment.isFilled = true;
    }
    this.#commit();
  }

  /** The window's address follows once the parts above the page are there, as React shows them. */
  #commit(): void {
    if (
      this.#running !== null ||
      this.#tree.get("root")?.isFilled !== true ||
      this.#tree.get("collection")?.isFilled !== true
    ) {
      return;
    }
    if (this.#history[this.#index] !== this.address) {
      if (this.#isPush) {
        this.#index += 1;
        this.#history.length = this.#index;
      }
      this.#history[this.#index] = this.address;
      this.#isPush = false;
      window.history.replaceState(null, "", this.address);
    }
    const path = pathOf(this.address);
    if (!this.isSettled) {
      // The page above stays until the skeleton takes its place.
      this.#shown = this.#shown === path ? path : null;
      return;
    }
    if (this.#shown !== path) {
      this.#shown = path;
      this.#onShown();
    }
  }

  /** One request of the router's, through the window's fetch, which the page may hold. */
  async #ask({
    address,
    isWholePage,
  }: {
    address: string;
    isWholePage: boolean;
  }): Promise<void> {
    this.#requests += 1;
    const url = new URL(address, window.location.origin);
    url.searchParams.set("_rsc", String(this.#requests));
    const tree = ["", {}, null, isWholePage ? "refetch" : null];
    const response = await window.fetch(url, {
      headers: {
        rsc: "1",
        "next-router-state-tree": encodeURIComponent(JSON.stringify(tree)),
      },
    });
    if (!response.ok) {
      throw new Error("The router was handed a failure it answers by a load");
    }
  }
}

let nativeFetch: typeof window.fetch;

beforeEach(() => {
  vi.useFakeTimers();
  nativeFetch = window.fetch;
});

afterEach(() => {
  window.fetch = nativeFetch;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Plays one seeded run, and returns what was wrong at its end, or null. */
async function play(seed: number): Promise<string | null> {
  const random = randomFrom(seed);
  const pick = <Item>(items: readonly Item[]): Item | undefined =>
    items[Math.floor(random() * items.length)];
  window.history.replaceState(null, "", COLLECTION);
  const server = new Server(random);
  const online = vi
    .spyOn(navigator, "onLine", "get")
    .mockImplementation(() => server.state !== "offline");
  window.fetch = () => server.answer();
  const held = new HeldNavigations();
  const removeOnline = captureOnline();
  const loads: string[] = [];
  const log: string[] = [];
  const router = new RouterModel({
    random,
    onShown: () => held.arrive(),
  });
  held.watch({
    refresh: () => router.refresh(),
    isShown: (path) => router.isShown(path),
    isLoadingCode: () => false,
    load: (address: string) => {
      loads.push(address);
    },
  });
  held.show({ collection: COLLECTION, gameSegment: null });

  const isGame = (path: string) => path !== COLLECTION;
  const leave = (to: string) =>
    held.leave({ to, isWaiting: isGame(to) && !router.isShown(to) });
  const steps: Record<string, () => void> = {
    open: () => {
      const game = pick(GAMES) ?? COLLECTION;
      if (game === window.location.pathname) {
        return;
      }
      log.push(game);
      leave(game);
      router.navigate({ to: game, isReplace: false });
    },
    close: () => {
      const isOpen = isGame(window.location.pathname);
      leave(COLLECTION);
      router.navigate({ to: COLLECTION, isReplace: !isOpen });
    },
    back: () => {
      const address = router.step(-1);
      if (address !== null) {
        leave(pathOf(address));
      }
    },
    forward: () => {
      const address = router.step(1);
      if (address !== null) {
        leave(pathOf(address));
      }
    },
    rail: () => {
      const path = window.location.pathname;
      if (!isGame(path)) {
        // A game on its way is given up.
        leave(COLLECTION);
      }
      const isAwaited = isGame(path) && held.isWaitingFor(path);
      if (isGame(path) && !isAwaited) {
        // Another game on its way is given up for the one the address names.
        leave(path);
      }
      router.navigate({ to: `${path}?q=${log.length}`, isReplace: true });
      if (isAwaited) {
        void held.retry();
      }
    },
    "background refresh": () => router.refresh(),
    retry: () => {
      if (held.getSnapshot() !== null) {
        void held.retry();
      }
    },
    offline: () => {
      server.state = "offline";
    },
    down: () => {
      server.state = "down";
    },
    up: () => {
      const wasOffline = server.state === "offline";
      server.state = "up";
      if (wasOffline) {
        window.dispatchEvent(new Event("online"));
      }
    },
  };
  const names = Object.keys(steps);
  for (let step = 0; step < STEPS; step += 1) {
    const name = pick(names) ?? "up";
    log.push(name);
    steps[name]?.();
    const isAtOnce = random() < 0.3;
    const ms = isAtOnce ? 0 : Math.floor(random() ** 3 * 15_000);
    log.push(`${ms} ms`);
    await vi.advanceTimersByTimeAsync(ms);
  }

  steps.up?.();
  await vi.advanceTimersByTimeAsync(2 * HELD_RETRY_MAX_MS + 25_000);

  const wrong = [
    router.isSettled ? null : "the page still waits",
    router.isShown(window.location.pathname)
      ? null
      : `${window.location.pathname} never showed`,
    held.getSnapshot() === null ? null : "a failure still shows",
    loads.length === 0 ? null : "the last resort was needed",
  ].filter((problem) => problem !== null);
  online.mockRestore();
  removeOnline();
  vi.clearAllTimers();

  return wrong.length === 0
    ? null
    : `seed ${seed}: ${wrong.join(", ")} (${log.join(", ")})`;
}

/** Takes the listener a run adds to the window off again, so runs do not hear each other. */
function captureOnline(): () => void {
  const added: EventListenerOrEventListenerObject[] = [];
  const add = window.addEventListener.bind(window);
  const spy = vi
    .spyOn(window, "addEventListener")
    .mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject) => {
        added.push(listener);
        add(type, listener);
      }
    );

  return () => {
    spy.mockRestore();
    for (const listener of added) {
      window.removeEventListener("online", listener);
    }
  };
}

it("leaves no visitor waiting, whatever order they and the connection act in", async () => {
  const failures: string[] = [];
  for (const seed of SEEDS) {
    const failure = await play(seed);
    if (failure !== null) {
      failures.push(failure);
    }
  }

  expect(failures.slice(0, 5), `${failures.length} seeds failed`).toEqual([]);
}, 60_000);
