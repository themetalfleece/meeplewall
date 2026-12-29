import { RenderedSearch } from "./rendered-search";
import {
  type CollectionPath,
  collectionPathOf,
  isSameCollectionPath,
  parseGameId,
} from "./route-params";

/** Why a navigation is held: the browser has no connection, or the server gave no usable answer. */
export type NavigationFailureReason = "offline" | "failed";

/** What the page says of the navigation it holds. */
export interface NavigationFailure {
  reason: NavigationFailureReason;
  /** Whether a retry the visitor asked for is running. */
  isRetrying: boolean;
}

/** One of the router's requests: its address, which its headers' hash is part of, and how to send it. */
interface RouterRequest {
  url: string;
  /** Whether it asks for every part of the page, as a refresh does. */
  isWholePage: boolean;
  send: () => Promise<Response>;
}

/** A request the router sent, and the visitor's navigation it is for, by its count. */
interface SentRequest extends RouterRequest {
  navigation: number;
  /** Whether a refresh of the router's has taken its place, so nothing waits for it any more. */
  isReplaced: boolean;
}

/** A request that failed, with everyone still waiting for its answer. */
interface HeldRequest extends SentRequest {
  answers: ((response: Response) => void)[];
}

/** What the held navigations need of the page. */
export interface WatchedPage {
  /** Has the router refresh the page. */
  refresh: () => void;
  /** Whether the game at a pathname shows, rather than its skeleton or another page. */
  isShown: (pathname: string) => boolean;
  /** Whether any of the page's code is still loading, which what it shows next may wait for. */
  isLoadingCode: () => boolean;
  /** Loads an address in full, in place of the page. */
  load: (address: string) => void;
}

type Attempt =
  | { kind: "answered"; response: Response }
  | { kind: "failed"; reason: NavigationFailureReason };

/** The first wait before a held request is sent again on its own; each later one doubles. */
export const HELD_RETRY_MIN_MS = 10_000;

/** The longest wait between two of those. */
export const HELD_RETRY_MAX_MS = 60_000;

/** The least time a retry the visitor asked for shows as running, so it can be read and spoken. */
export const HELD_RETRYING_MIN_MS = 1000;

/** How often the guard looks, while the visitor waits for a game, that something is on its way. */
const GUARD_MS = 1000;

/**
 * How many looks in a row must find nothing on its way before the page is refreshed: one may fall
 * between an answer's end and the game showing.
 */
const GUARD_REFRESH_LOOKS = 2;

/** How many looks in a row must find nothing on its way before the game is loaded in full. */
const GUARD_LOOKS = 5;

/** The header the router sends with every request for a page's data, which Next's docs name. */
const RSC_HEADER = "rsc";

/** The header that says which parts of the page it asks for, as the router's state tree. */
const STATE_TREE_HEADER = "next-router-state-tree";

/** The headers that mark such a request as a prefetch, whose failure the router ignores. */
const PREFETCH_HEADERS = [
  "next-router-prefetch",
  "next-router-segment-prefetch",
];

/**
 * Holds the router's failed requests while a collection is on the page. The router answers a
 * request that fails, offline or with a server error, by loading the address in full, which
 * replaces the collection with an error page, and it offers no way to stop that. So the failed
 * request is kept unanswered instead, which the router takes for a slow one, and it is sent again:
 * when the visitor asks, when the connection returns, and on its own after a while. The router
 * then gets the answer it was waiting for.
 *
 * The page says so only while the visitor waits for a game (`leave`); a refresh the page asked for
 * itself fails quietly.
 *
 * **What always holds: while the visitor waits for a game, a request is in flight, or one is held
 * with a retry due, or the page says the game failed and Try again sends something.** Two rules
 * keep it, and a guard stands behind them.
 *
 * 1. A held request is dropped only once the router is seen to send its refresh of the whole page.
 *    The router shares what one request fills in with the pages opened after it, and keeps it for
 *    Back and Forward, so a request dropped unanswered would leave those pages waiting for ever.
 *    A refresh asks for every part again and empties what is kept for the history, so it takes
 *    the place of every request before it. Asking for one is not enough: the router queues it
 *    behind a navigation that may itself wait for a held request.
 * 2. What the visitor's latest navigation asked for is always sent again, and its failure told. So
 *    is a held refresh of the whole page while they wait for no game. Anything older is replaced
 *    by a refresh instead (`#replaceHeldSoon`), since its answer may tell the router to load, in
 *    full, a game the visitor has left.
 *
 * The guard (`#look`) runs while the visitor waits for a game with a collection on the page. When it
 * finds nothing on its way it asks for a refresh, and, if that changes nothing for some seconds,
 * loads the game's address in full, as the router itself does for a request that fails.
 *
 * Two answers would have the router load a page in full on a server that works. A request asks for
 * the search the router last rendered (`RenderedSearch`), since an answer for another one, as after
 * a sort change, is a mismatch to it, and it loads the page at the second in a row. An answer from
 * another build it cannot use, so that load stays, but of the page the visitor is at by then
 * (`#namingVisitorsAddress`) rather than of the request's own: a game closed since, or an earlier
 * sort.
 *
 * Only requests within the collection the page shows are held (`isCollectionNavigation`); any
 * other keeps the router's own behaviour.
 */
export class HeldNavigations {
  /** What the page's own writes to the history leave the router with. */
  readonly renderedSearch = new RenderedSearch();
  #search: string | null = null;
  /** By address, so a request repeated while it fails is sent once for everyone. */
  #held = new Map<string, HeldRequest>();
  /** The requests sent and neither answered nor failed yet. */
  #inFlight = new Set<SentRequest>();
  #failure: NavigationFailure | null = null;
  #listeners = new Set<() => void>();
  /** The page's own router and pane, or null before the page is watched. */
  #page: WatchedPage | null = null;
  /** The collection the page shows, or null off one. */
  #collection: CollectionPath | null = null;
  /** The address of the game the visitor waits for, or null with none on its way. */
  #opening: URL | null = null;
  /** Where the visitor's latest navigation goes, which the window's address may not name yet. */
  #destination: URL | null = null;
  /** The search the link followed there named, until the rail's own changes. */
  #linkedSearch: string | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #replacementTimer: ReturnType<typeof setTimeout> | null = null;
  #guardTimer: ReturnType<typeof setInterval> | null = null;
  #retryDelayMs = HELD_RETRY_MIN_MS;
  /** Counts the navigations, so a request an earlier one sent is told from the latest's. */
  #navigation = 0;
  /** How many of the router's requests still wait for an answer, or for its body's end. */
  #active = 0;
  /** Whether the router was asked for a refresh whose request it has not sent yet. */
  #isRefreshAsked = false;

  static getServerSnapshot(): NavigationFailure | null {
    return null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);

    return () => this.#listeners.delete(listener);
  };

  readonly getSnapshot = (): NavigationFailure | null => this.#failure;

  /**
   * The query of the collection's state as the visitor sees it, or null with no collection on the
   * page. The window's address has it only once the router lands a write made with a game open, and
   * a link once the list or the pane is drawn again, so what the visitor does right after a change
   * reads it here.
   */
  get search(): string | null {
    return this.#search;
  }

  /** Notes the query of the state the collection shows, or null as it leaves the page. */
  noteSearch(search: string | null): void {
    if (search !== this.#search) {
      this.#linkedSearch = null;
    }
    this.#search = search;
  }

  /** Whether any failed request is held. */
  get isHolding(): boolean {
    return this.#held.size > 0;
  }

  /** Starts holding the failed navigations, for the rest of the page's life. */
  watch(page: WatchedPage): void {
    const isWatching = this.#page !== null;
    this.#page = page;
    if (isWatching) {
      return;
    }
    const sendRequest = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (input instanceof Request || !isRouterRequest(init)) {
        return sendRequest(input, init);
      }
      const isWholePage = isWholePageRequest(init);
      const sentTo = isPrefetch(init)
        ? input
        : this.renderedSearch.requestUrl(input);
      const request = () => sendRequest(sentTo, init);
      if (
        !isCollectionNavigation({ input, init, collection: this.#collection })
      ) {
        if (isWholePage) {
          this.#noteWholePageSent();
        }

        return this.#track(request);
      }

      return this.send({ url: String(input), isWholePage, send: request });
    };
    window.addEventListener("online", () => {
      void this.#sendHeld();
    });
  }

  /**
   * Says which collection the page now shows, or null as it goes, whose requests are held. A wait
   * for the game the address names outlives the page, as on Back to another collection's game, but
   * the guard stands only while a collection shows.
   */
  show(collection: CollectionPath | null): void {
    this.#collection = collection;
    if (collection !== null) {
      // From before this collection, by links nothing here saw: the address says where it is.
      this.#destination = null;
      if (!this.isWaitingFor(window.location.pathname)) {
        this.#endWait();
      }
    }
    this.#guard();
  }

  /** Sends one router request, settling only once it is answered by a server that works. */
  async send(request: RouterRequest): Promise<Response> {
    if (request.isWholePage) {
      this.#noteWholePageSent();
    }
    const sent: SentRequest = {
      ...request,
      navigation: this.#navigation,
      isReplaced: false,
    };
    this.#inFlight.add(sent);
    const attempt = await this.#attempt(sent).finally(() =>
      this.#inFlight.delete(sent)
    );
    if (attempt.kind === "answered") {
      this.#noteAnswered();
      return this.#namingVisitorsAddress({
        response: attempt.response,
        askedAt: sent.url,
      });
    }

    return new Promise((resolve) => {
      // Nothing waits for it, so it is neither sent again nor told of.
      if (sent.isReplaced) {
        return;
      }
      this.#hold({
        sent,
        answer: (response) =>
          resolve(this.#namingVisitorsAddress({ response, askedAt: sent.url })),
      });
      this.#raise({ sent, reason: attempt.reason });
      if (this.#opening !== null && !this.#isPageAskedFor()) {
        this.#replaceHeldSoon();
      }
    });
  }

  /** Sends the held requests again at once, saying so where the page tells of a failure. */
  readonly retry = async (): Promise<void> => {
    const failure = this.#failure;
    if (failure === null) {
      await this.#sendHeld();
      return;
    }
    if (failure.isRetrying) {
      return;
    }
    const navigation = this.#navigation;
    this.#setFailure({ ...failure, isRetrying: true });
    await Promise.all([this.#sendHeld(), delay(HELD_RETRYING_MIN_MS)]);
    if (navigation === this.#navigation && this.#failure !== null) {
      this.#setFailure({ ...this.#failure, isRetrying: false });
    }
  };

  /**
   * Notes that the visitor goes to the address `to`, waiting there for a game or for nothing: what
   * failed before is no longer told, and what is still held is taken up as the class says.
   */
  leave({
    to,
    isWaiting,
    linkedSearch = null,
  }: {
    to: string;
    isWaiting: boolean;
    /** The state a followed link names, which the rail takes up as its page shows. */
    linkedSearch?: string | null;
  }): void {
    const address = new URL(to, window.location.href);
    this.#navigation += 1;
    this.#destination = address;
    this.#linkedSearch = linkedSearch;
    this.renderedSearch.forget();
    // A game asked for again before it arrived, as by its own link, is still waited for.
    const isOpening = isWaiting || this.isWaitingFor(address.pathname);
    this.#opening = isOpening ? address : null;
    this.#guard();
    this.#settle();
    // The router may have sent the request already, as it does for Back and Forward.
    for (const request of [...this.#held.values(), ...this.#inFlight]) {
      const { pathname } = new URL(request.url, window.location.href);
      if (pathname === address.pathname) {
        request.navigation = this.#navigation;
      }
    }
    // Every page after a held refresh waits for it too, so that is replaced at once.
    if (
      (isOpening || !this.#isWithinCollection(address.pathname)) &&
      [...this.#held.values()].some((request) => request.isWholePage)
    ) {
      this.#replaceHeldSoon();
    }
    if (this.#heldForPage().length > 0) {
      void this.#sendHeld();
    }
  }

  /** Whether the visitor waits for the game at `pathname`. */
  isWaitingFor(pathname: string): boolean {
    return (
      this.#opening !== null &&
      isSameGamePath({ first: this.#opening.pathname, second: pathname })
    );
  }

  /** Ends the wait for the game the visitor opened, once the page at its address shows it. */
  arrive(): void {
    if (this.isWaitingFor(window.location.pathname)) {
      this.#endWait();
    }
  }

  #endWait(): void {
    this.#opening = null;
    this.#guard();
    this.#setFailure(null);
  }

  /**
   * Runs the guard while the visitor waits for a game and a collection shows, counting its looks
   * from the latest.
   */
  #guard(): void {
    if (this.#guardTimer !== null) {
      clearInterval(this.#guardTimer);
      this.#guardTimer = null;
    }
    if (
      this.#opening === null ||
      this.#page === null ||
      this.#collection === null
    ) {
      return;
    }
    let idleLooks = 0;
    // Once for each wait, so refreshes that do not help never put the load off.
    let isRefreshed = false;
    this.#guardTimer = setInterval(() => {
      idleLooks = this.#isStranded() ? idleLooks + 1 : 0;
      if (idleLooks >= GUARD_REFRESH_LOOKS) {
        this.#look({ idleLooks, isRefreshed });
        isRefreshed = true;
      }
    }, GUARD_MS);
  }

  /** Whether the visitor waits with nothing on its way: see what always holds, above. */
  #isStranded(): boolean {
    if (
      this.#active > 0 ||
      this.#replacementTimer !== null ||
      this.#page?.isLoadingCode() === true
    ) {
      return false;
    }

    return this.#heldForPage().length === 0 || this.#timer === null;
  }

  #look({
    idleLooks,
    isRefreshed,
  }: {
    idleLooks: number;
    isRefreshed: boolean;
  }): void {
    if (this.#opening === null || this.#page === null) {
      return;
    }
    if (this.#page.isShown(this.#opening.pathname)) {
      this.#endWait();
      return;
    }
    if (!isRefreshed) {
      this.#replaceHeldSoon();
      return;
    }
    if (idleLooks >= GUARD_LOOKS) {
      const address = this.#addressAt(this.#opening);
      this.#endWait();
      this.#page.load(address);
    }
  }

  /**
   * Notes that the server answers, which is when what earlier navigations left held is worth
   * replacing: asked for sooner, the refresh would fail too and hold up the page.
   */
  #noteAnswered(): void {
    const isAnyOlder = [...this.#held.values()].some(
      (held) => held.navigation !== this.#navigation
    );
    if (this.#opening !== null && isAnyOlder) {
      this.#replaceHeldSoon();
    }
  }

  /**
   * Notes that the router sends a request for the whole page. After a refresh was asked for, it
   * has run it, so no request before this one is waited for. One it sends on its own, as for a
   * page whose parts have changed, leaves what it keeps for the history waiting.
   */
  #noteWholePageSent(): void {
    if (!this.#isRefreshAsked) {
      return;
    }
    this.#isRefreshAsked = false;
    for (const request of [...this.#held.values(), ...this.#inFlight]) {
      request.isReplaced = true;
    }
    this.#held.clear();
    this.#clearTimer();
  }

  /**
   * Has `response` name the address the visitor is at, where the router would load a page in full
   * for it: one from another build than the page's own. The address it was asked at may be a game
   * the visitor has closed since. One that was redirected keeps its own, which the router shows,
   * and so does the router's second request, for the spelling a redirect named.
   */
  #namingVisitorsAddress({
    response,
    askedAt,
  }: {
    response: Response;
    askedAt: string;
  }): Response {
    const destination = this.#destination ?? new URL(window.location.href);
    const asked = new URL(askedAt, window.location.href);
    if (
      response.redirected ||
      isOtherSpelling({ first: asked.pathname, second: destination.pathname })
    ) {
      return response;
    }
    const { href } = new URL(
      this.#addressAt(destination),
      window.location.href
    );

    return Object.defineProperty(response, "url", {
      value: href,
      configurable: true,
    });
  }

  /**
   * The address to load a page the visitor went to at, with the filters they have set since, and
   * without the fragment, which would only move within the page it is on already.
   */
  #addressAt({ pathname, search }: URL): string {
    if (this.search !== null && this.#isWithinCollection(pathname)) {
      return `${pathname}${this.#linkedSearch ?? this.search}`;
    }
    const isHere =
      pathname === window.location.pathname ||
      this.isWaitingFor(window.location.pathname);

    return isHere
      ? `${window.location.pathname}${window.location.search}`
      : `${pathname}${search}`;
  }

  #isWithinCollection(pathname: string): boolean {
    const path = collectionPathOf(pathname);

    return (
      path !== null &&
      this.#collection !== null &&
      isSameCollectionPath({ first: path, second: this.#collection })
    );
  }

  #hold({
    sent,
    answer,
  }: {
    sent: SentRequest;
    answer: (response: Response) => void;
  }): void {
    const held = this.#held.get(sent.url);
    this.#held.set(sent.url, {
      ...sent,
      answers: held === undefined ? [answer] : [...held.answers, answer],
    });
    this.#schedule();
  }

  /**
   * What is sent again: the latest navigation's own requests, and, while the visitor waits for no
   * game, a refresh of the whole page, whichever page it was for.
   */
  #heldForPage(): HeldRequest[] {
    return [...this.#held.values()].filter(
      (held) =>
        held.navigation === this.#navigation ||
        (held.isWholePage && this.#opening === null)
    );
  }

  /** Whether a request of the latest navigation is on its way or held, to say how it ends. */
  #isPageAskedFor(): boolean {
    return (
      this.#heldForPage().length > 0 ||
      [...this.#inFlight].some(
        (request) => request.navigation === this.#navigation
      )
    );
  }

  /**
   * Has the router refresh the page, after the event being handled, in which the router takes the
   * visitor's navigation. What is held stays, and goes on being sent, until the router sends the
   * refresh's request (`#noteWholePageSent`).
   */
  #replaceHeldSoon(): void {
    if (this.#replacementTimer !== null || this.#page === null) {
      return;
    }
    this.#replacementTimer = setTimeout(() => {
      this.#replacementTimer = null;
      this.#isRefreshAsked = true;
      this.#page?.refresh();
    }, 0);
  }

  /** Sends what is held for the page again, once, telling of what fails again. */
  async #sendHeld(): Promise<void> {
    this.#clearTimer();
    const navigation = this.#navigation;
    await Promise.all(
      this.#heldForPage().map(async (held) => {
        const attempt = await this.#attempt(held).catch(
          (): Attempt => ({ kind: "failed", reason: "failed" })
        );
        if (this.#held.get(held.url) !== held) {
          return;
        }
        if (attempt.kind === "answered") {
          this.#held.delete(held.url);
          answerAll({ held, response: attempt.response });
          this.#noteAnswered();
          return;
        }
        this.#raise({ sent: held, reason: attempt.reason });
      })
    );
    if (this.#heldForPage().length > 0) {
      this.#schedule();
      return;
    }
    // Once the visitor has moved on, what is told is the next navigation's.
    if (navigation === this.#navigation) {
      this.#settle();
    }
  }

  /** Sends one request, telling an answer from a server that works from a failure. */
  #attempt(request: RouterRequest): Promise<Attempt> {
    return attemptOf(() => this.#track(request.send));
  }

  /**
   * Counts a request while it waits for its answer, and, while the visitor waits for a game, until
   * the answer's body has come in full, which the page may show only then.
   */
  async #track(send: () => Promise<Response>): Promise<Response> {
    this.#active += 1;
    try {
      const response = await send();
      if (this.#opening !== null && response.body !== null) {
        this.#active += 1;
        void readToEnd(response.clone()).finally(() => {
          this.#active -= 1;
        });
      }

      return response;
    } finally {
      this.#active -= 1;
    }
  }

  /** Sends the held requests again later, for a failure the browser never says has passed. */
  #schedule(): void {
    if (this.#timer !== null) {
      return;
    }
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#sendHeld();
    }, this.#retryDelayMs);
    this.#retryDelayMs = Math.min(this.#retryDelayMs * 2, HELD_RETRY_MAX_MS);
  }

  #settle(): void {
    this.#clearTimer();
    this.#retryDelayMs = HELD_RETRY_MIN_MS;
    this.#setFailure(null);
  }

  #clearTimer(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }

  /** Tells of a failed request of the latest navigation, while the visitor waits for its game. */
  #raise({
    sent,
    reason,
  }: {
    sent: SentRequest;
    reason: NavigationFailureReason;
  }): void {
    if (this.#opening === null || sent.navigation !== this.#navigation) {
      return;
    }
    this.#setFailure({
      reason,
      isRetrying: this.#failure?.isRetrying === true,
    });
  }

  #setFailure(failure: NavigationFailure | null): void {
    if (
      this.#failure?.reason === failure?.reason &&
      this.#failure?.isRetrying === failure?.isRetrying
    ) {
      return;
    }
    this.#failure = failure;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

/** Whether a request is the router's for a page's data, a prefetch included. */
function isRouterRequest(init: RequestInit | undefined): boolean {
  return new Headers(init?.headers).get(RSC_HEADER) === "1";
}

/** Whether a request of the router's is a prefetch. */
function isPrefetch(init: RequestInit | undefined): boolean {
  const headers = new Headers(init?.headers);

  return PREFETCH_HEADERS.some((name) => headers.has(name));
}

/** Whether two pathnames name one game of one collection, whatever the slug or the name's case. */
function isSameGamePath({
  first,
  second,
}: {
  first: string;
  second: string;
}): boolean {
  if (first === second) {
    return true;
  }
  const one = collectionPathOf(first);
  const other = collectionPathOf(second);
  if (
    one === null ||
    other === null ||
    one.gameSegment === null ||
    other.gameSegment === null
  ) {
    return false;
  }
  const bggId = parseGameId(one.gameSegment);

  return (
    bggId !== null &&
    bggId === parseGameId(other.gameSegment) &&
    isSameCollectionPath({ first: one, second: other })
  );
}

/** Reads a copied answer to its end, or to where it breaks. */
async function readToEnd(response: Response): Promise<void> {
  try {
    await response.arrayBuffer();
  } catch {
    // A body that breaks is the router's to handle: it has the answer already.
  }
}

/**
 * Whether a request is the router's own for a page of `collection`, the one the page shows: one
 * that carries its data header, is no prefetch, and stays within that collection. The window's
 * address does not say which that is: on Back or Forward it already names where the visitor goes.
 */
export function isCollectionNavigation({
  input,
  init,
  collection,
}: {
  input: string | URL;
  init: RequestInit | undefined;
  collection: CollectionPath | null;
}): boolean {
  const headers = new Headers(init?.headers);
  const method = init?.method ?? "GET";
  if (
    collection === null ||
    method !== "GET" ||
    !isRouterRequest(init) ||
    PREFETCH_HEADERS.some((name) => headers.has(name))
  ) {
    return false;
  }
  const target = new URL(input, window.location.href);
  const path = collectionPathOf(target.pathname);

  return (
    target.origin === window.location.origin &&
    path !== null &&
    isSameCollectionPath({ first: path, second: collection })
  );
}

/**
 * Whether the router asks for every part of a page: its state tree marks the topmost part to
 * fetch, which is then the root. A tree that cannot be read counts as less than that.
 */
function isWholePageRequest(init: RequestInit | undefined): boolean {
  const tree = new Headers(init?.headers).get(STATE_TREE_HEADER);
  if (tree === null) {
    return false;
  }
  try {
    const root: unknown = JSON.parse(decodeURIComponent(tree));

    return Array.isArray(root) && root[3] === "refetch";
  } catch {
    return false;
  }
}

/** Answers everyone waiting for one request, each with a body of their own to read. */
function answerAll({
  held,
  response,
}: {
  held: HeldRequest;
  response: Response;
}): void {
  const [first, ...others] = held.answers;
  // Copied before the first reads the body, which can be copied only while unread.
  const copies = others.map((answer) => ({ answer, copy: response.clone() }));
  first?.(response);
  for (const { answer, copy } of copies) {
    answer(copy);
  }
}

async function attemptOf(request: () => Promise<Response>): Promise<Attempt> {
  try {
    const response = await request();
    if (response.status >= 500) {
      return { kind: "failed", reason: "failed" };
    }

    return { kind: "answered", response };
  } catch (error) {
    // The router or the browser gave the request up itself.
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }

    return {
      kind: "failed",
      reason: navigator.onLine ? "failed" : "offline",
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Whether two pathnames spell one page of a collection two ways, as an outdated name does. */
function isOtherSpelling({
  first,
  second,
}: {
  first: string;
  second: string;
}): boolean {
  const firstPath = collectionPathOf(first);
  const secondPath = collectionPathOf(second);

  return (
    first !== second &&
    firstPath !== null &&
    secondPath !== null &&
    isSameCollectionPath({ first: firstPath, second: secondPath }) &&
    gameIdOf(firstPath) === gameIdOf(secondPath)
  );
}

function gameIdOf({ gameSegment }: CollectionPath): number | null {
  return gameSegment === null ? null : parseGameId(gameSegment);
}
