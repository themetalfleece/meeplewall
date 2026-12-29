import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { isTitleFocusDue } from "@/components/CollectionSplit/CollectionSplit.hooks";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { preloadTurnstileScript } from "@/components/Turnstile/Turnstile.data";
import { useTurnstileToken } from "@/components/Turnstile/Turnstile.hooks";
import { useStatusPoll } from "@/lib/live/status-poll";
import { whenOnline } from "@/lib/live/when-online";
import { routes } from "@/lib/navigation/route-params";
import { isCrawler } from "@/lib/seo/crawlers";
import {
  type GameFetchStatusBody,
  gameFetchStatusSchema,
} from "@/lib/sync/game-fetch-status";
import {
  ARRIVAL_FOCUS_WINDOW_MS,
  MAX_ARRIVAL_ATTEMPTS,
} from "./GameFetch.constants";
import {
  arrivalNavigation,
  gameFetchQueryKey,
  gameFetchStartKey,
  gameFetchView,
  IDLE_GAME_FETCH,
  isFetchWaiting,
  isSettledWithoutGame,
  startGameFetch,
} from "./GameFetch.data";
import type {
  FetchStartResult,
  GameFetchAction,
  GameFetchView,
  StartState,
} from "./GameFetch.types";

/**
 * The games a waiting page has just sent the visitor on to, with when that stops counting, whose
 * title takes focus once the stored game renders in the waiting page's place. Module state, since
 * the waiting page unmounts as the game arrives; an entry the game never came to claim lapses, so
 * a later opening of the game never takes focus for it.
 */
const arrivingGames = new Map<number, number>();

/**
 * The request that starts the fetch: a fresh Turnstile token, then the fetch route. An answer
 * carrying where the fetch stands replaces the polled status, which starts the polling.
 */
function useStartGameFetch(bggId: number) {
  const queryClient = useQueryClient();
  const getToken = useTurnstileToken();

  return useMutation({
    mutationKey: gameFetchStartKey(bggId),
    mutationFn: () => startGameFetch({ bggId, getToken }),
    onSuccess: async (result: FetchStartResult) => {
      if (result.kind !== "answered") {
        return;
      }
      const queryKey = gameFetchQueryKey(bggId);
      // A poll read before the request committed must not land after its answer.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, result.status);
    },
  });
}

/**
 * Asks for the fetch once, when the page opens or, for a page that opens on a fetch this tab
 * already asked for (its status past `idle`, as after Back or a replaced address), once the poll
 * finds nothing under way. A request an earlier visit of this tab sent, still out when the page
 * opens, is waited for before the page asks. It runs in the browser, after the bot check, so a visit without
 * JavaScript never queues one; a browser whose user agent announces a crawler asks nothing at
 * all, not even for a token. A page that opens offline asks once the connection returns.
 */
function useStartOnVisit({
  status,
  isStartPending,
  start,
}: {
  status: GameFetchStatusBody;
  /** Whether a request that starts this game's fetch is out, from this page or an earlier one. */
  isStartPending: boolean;
  start: () => void;
}): void {
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) {
      return;
    }
    if (isCrawler(navigator.userAgent)) {
      asked.current = true;
      return;
    }
    // A fetch under way, or an answer already given, needs no request: the poll follows it.
    if (status.state !== "idle" || isStartPending) {
      return;
    }
    return whenOnline(() => {
      asked.current = true;
      start();
    });
  }, [status.state, isStartPending, start]);
}

/**
 * Shows the game once the poll or the start request says it is stored: replaces the address with
 * its canonical path, or refreshes the route when the address already is that path, and marks the
 * game so its title takes focus when it renders. Each answer that still finds the waiting page
 * does it again, up to `MAX_ARRIVAL_ATTEMPTS` times; the answer after that gives up, which
 * `exhausted` says.
 */
function useArrival({
  bggId,
  status,
  updatedAt,
  onExhausted,
}: {
  bggId: number;
  status: GameFetchStatusBody;
  updatedAt: number;
  onExhausted: () => void;
}): void {
  const router = useRouter();
  const pathname = usePathname();
  const attemptsRef = useRef(0);
  const handledRef = useRef<number | null>(null);

  // A waiting page that goes without having sent the visitor on, as when it shows again in
  // place of the game or is left, leaves no focus behind for a later opening of the game.
  useEffect(() => {
    return () => {
      if (attemptsRef.current === 0) {
        arrivingGames.delete(bggId);
      }
    };
  }, [bggId]);

  useEffect(() => {
    if (status.state !== "stored" || handledRef.current === updatedAt) {
      return;
    }
    handledRef.current = updatedAt;
    if (attemptsRef.current >= MAX_ARRIVAL_ATTEMPTS) {
      arrivingGames.delete(bggId);
      onExhausted();
      return;
    }
    attemptsRef.current += 1;
    arrivingGames.set(bggId, Date.now() + ARRIVAL_FOCUS_WINDOW_MS);
    if (
      arrivalNavigation({ path: status.path, currentPath: pathname }) ===
      "refresh"
    ) {
      router.refresh();
      return;
    }
    router.replace(status.path);
  }, [bggId, status, updatedAt, pathname, router, onExhausted]);
}

/** Where the start request stands, from TanStack's mutation state. */
function startStateOf({
  isPending,
  isError,
  isOnline,
  data,
}: {
  isPending: boolean;
  isError: boolean;
  isOnline: boolean;
  data: FetchStartResult | undefined;
}): StartState {
  if (isPending) {
    return { kind: "pending" };
  }
  if (isError) {
    return { kind: "failed" };
  }
  if (data !== undefined) {
    return { kind: "settled", result: data };
  }

  if (!isOnline) {
    return { kind: "offline" };
  }

  return { kind: "not_asked" };
}

/**
 * The button the page shows: the one the view offers, or, once one was offered, that one kept
 * mounted while a new request is out or the fetch it started waits, so focus never drops to the
 * page. A state that ends the wait with nothing to retry shows none.
 */
function useShownAction(view: GameFetchView): GameFetchAction | null {
  const [offered, setOffered] = useState<GameFetchAction | null>(null);
  if (view.action !== null && view.action !== offered) {
    setOffered(view.action);
  }
  if (isSettledWithoutGame(view)) {
    return null;
  }

  return view.action ?? offered;
}

/**
 * Moves focus to the heading when a state with nothing to retry takes away the button the
 * visitor was on, so focus does not fall to the page. Returns the ref for the button.
 */
function useFocusWhenButtonGone({
  view,
  headingRef,
}: {
  view: GameFetchView;
  headingRef: RefObject<HTMLHeadingElement | null>;
}): RefObject<HTMLButtonElement | null> {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Whether the button had focus last: a removed element takes focus away without a focus event.
  const buttonFocusedRef = useRef(false);
  const settled = isSettledWithoutGame(view);

  useEffect(() => {
    function handleFocusIn(event: FocusEvent) {
      buttonFocusedRef.current =
        buttonRef.current !== null && event.target === buttonRef.current;
    }
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, []);

  useLayoutEffect(() => {
    if (!settled || !buttonFocusedRef.current) {
      return;
    }
    buttonFocusedRef.current = false;
    headingRef.current?.focus();
  }, [settled, headingRef]);

  return buttonRef;
}

function subscribeToConnection(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);

  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function readIsOnline(): boolean {
  return navigator.onLine;
}

function assumeOnline(): boolean {
  return true;
}

/**
 * The waiting page's behaviour: asks for the fetch once on a visit (never for a crawler), follows
 * where it stands through the shared status poll while it waits, shows the game once it is
 * stored, and offers the button the state calls for. A press asks again, or reloads the page when
 * the stored game would not show; it does nothing while a request is out or the fetch waits.
 */
export function useGameFetch(bggId: number) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [exhausted, setExhausted] = useState(false);
  const { status, updatedAt } = useStatusPoll({
    queryKey: gameFetchQueryKey(bggId),
    url: routes.gameFetch(bggId),
    eventsUrl: routes.gameFetchEvents(bggId),
    schema: gameFetchStatusSchema,
    initialStatus: IDLE_GAME_FETCH,
    isWaiting: (polled) => isFetchWaiting({ status: polled, exhausted }),
  });
  const startRequest = useStartGameFetch(bggId);
  const { mutate } = startRequest;
  // An earlier page's request counts too: its answer replaces the polled status all the same.
  const isStartPending =
    useIsMutating({ mutationKey: gameFetchStartKey(bggId) }) > 0;
  const isOnline = useSyncExternalStore(
    subscribeToConnection,
    readIsOnline,
    assumeOnline
  );
  // The page asks for a token on its own, so its HTML hints the script in.
  preloadTurnstileScript();
  useStartOnVisit({ status, isStartPending, start: mutate });
  useArrival({ bggId, status, updatedAt, onExhausted: handleExhausted });
  const view = gameFetchView({
    bggId,
    status,
    start: startStateOf({
      isPending: isStartPending,
      isError: startRequest.isError,
      isOnline,
      data: startRequest.data,
    }),
    exhausted,
  });
  const action = useShownAction(view);
  const isBusy = isStartPending || view.action === null;
  const buttonRef = useFocusWhenButtonGone({ view, headingRef });

  function handleExhausted() {
    setExhausted(true);
  }

  function handleActionClick() {
    if (isBusy) {
      return;
    }
    if (view.action === "Reload") {
      window.location.reload();
      return;
    }
    mutate();
  }

  return {
    view,
    action,
    isBusy,
    headingRef,
    buttonRef,
    handleActionClick,
  };
}

/**
 * Once a game a waiting page sent the visitor on to renders, moves focus to its title, by the
 * rule a game's arrival in a collection's pane follows with the page's main as the pane: when
 * focus has nowhere to stay or is inside the main, and not when the visitor put it elsewhere,
 * such as in a field in the header. A game opened any other way is left alone. The title takes
 * focus from script only, as the collection's pane titles do.
 */
export function useArrivalFocus(bggId: number): void {
  useLayoutEffect(() => {
    const lapsesAt = arrivingGames.get(bggId);
    arrivingGames.delete(bggId);
    if (lapsesAt === undefined || Date.now() > lapsesAt) {
      return;
    }
    const main = document.getElementById(MAIN_CONTENT_ID);
    const title = main?.querySelector("h1");
    if (main === null || title === null || title === undefined) {
      return;
    }
    const isDue = isTitleFocusDue({
      focused: document.activeElement,
      pane: main,
      source: "pane",
      openedFrom: null,
    });
    if (!isDue) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
  }, [bggId]);
}
