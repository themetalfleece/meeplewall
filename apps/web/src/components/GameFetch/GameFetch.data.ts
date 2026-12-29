import { requestDeadline } from "@/lib/live/request-deadline";
import { externalLinks } from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";
import type { TurnstileAction } from "@/lib/security/turnstile";
import {
  type GameFetchStatusBody,
  gameFetchRefusalSchema,
  gameFetchStatusSchema,
} from "@/lib/sync/game-fetch-status";
import { DEFAULT_UNAVAILABLE_SECONDS } from "./GameFetch.constants";
import type {
  FetchStartResult,
  GameFetchAction,
  GameFetchLink,
  GameFetchView,
  StartState,
} from "./GameFetch.types";

/** Where a waiting page starts: nothing known about the fetch until it asks. */
export const IDLE_GAME_FETCH: GameFetchStatusBody = { state: "idle" };

/** The TanStack Query key for one game's fetch status. */
export function gameFetchQueryKey(bggId: number): [string, number] {
  return ["game-fetch", bggId];
}

/** The key of the requests that start a game's fetch, so a later page sees one still out. */
export function gameFetchStartKey(bggId: number): [string, number] {
  return ["game-fetch-start", bggId];
}

function retryAfterSeconds(response: Response): number {
  const header = response.headers.get("retry-after");
  const seconds = Number(header);
  if (header !== null && Number.isInteger(seconds) && seconds >= 0) {
    return seconds;
  }

  return DEFAULT_UNAVAILABLE_SECONDS;
}

/**
 * Asks the fetch route to fetch the game, sending the visitor's Turnstile token. A 404 for an id
 * BGG has no board game under, a 503 `unavailable` (read as that status, with its `Retry-After`)
 * and a refusal (403, or a 503 naming `busy` or `verify_unavailable`) are normal answers here,
 * not errors.
 */
export async function requestGameFetchStart({
  bggId,
  token,
}: {
  bggId: number;
  token: string;
}): Promise<FetchStartResult> {
  const response = await fetch(routes.gameFetch(bggId), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
    signal: requestDeadline(),
  });
  const body: unknown = await response.json().catch(() => null);
  if (response.status === 403 || response.status === 503) {
    const parsed = gameFetchRefusalSchema.safeParse(body);
    if (parsed.success) {
      const { refusal } = parsed.data;
      if (refusal === "unavailable") {
        return {
          kind: "answered",
          status: {
            state: "unavailable",
            retryAfterSeconds: retryAfterSeconds(response),
          },
        };
      }
      return { kind: "refused", refusal };
    }
  }
  if (!(response.ok || response.status === 404)) {
    throw new Error(`Starting a game fetch answered ${response.status}`);
  }

  return { kind: "answered", status: gameFetchStatusSchema.parse(body) };
}

/**
 * Gets a Turnstile token for the `game` action, then asks for the fetch. A check that fails, or
 * cannot run because the script never loaded, is a `verify_failed` refusal: nothing was sent.
 * Offline it rejects as the request itself would, since the connection is at fault.
 */
export async function startGameFetch({
  bggId,
  getToken,
}: {
  bggId: number;
  getToken: (action: TurnstileAction) => Promise<string>;
}): Promise<FetchStartResult> {
  let token: string;
  try {
    token = await getToken("game");
  } catch (error) {
    if (!navigator.onLine) {
      throw error;
    }
    return { kind: "refused", refusal: "verify_failed" };
  }

  return requestGameFetchStart({ bggId, token });
}

/**
 * Whether the page waits: while the fetch waits or runs, and while a stored game has not shown
 * yet and the page may still re-render for it (`exhausted` once it gave up).
 */
export function isFetchWaiting({
  status,
  exhausted,
}: {
  status: GameFetchStatusBody;
  exhausted: boolean;
}): boolean {
  if (status.state === "stored") {
    return !exhausted;
  }

  return status.state === "queued" || status.state === "running";
}

/**
 * How the page shows a stored game: `refresh` when the address already is its canonical path, so
 * only the content changes, `replace` otherwise, so the visitor lands on the canonical address
 * without a redirect or a new history entry.
 */
export function arrivalNavigation({
  path,
  currentPath,
}: {
  path: string;
  currentPath: string;
}): "refresh" | "replace" {
  if (path === currentPath) {
    return "refresh";
  }

  return "replace";
}

function bggLink(bggId: number): GameFetchLink {
  return {
    href: externalLinks.bggGame(bggId),
    label: "View it on BGG",
    external: true,
  };
}

/** The heading while the game may still arrive. */
export const FETCHING_HEADING = "Fetching this game from BoardGameGeek";

function waiting({
  bggId,
  line,
}: {
  bggId: number;
  line: string;
}): GameFetchView {
  return {
    heading: FETCHING_HEADING,
    line,
    intro: true,
    spinner: true,
    action: null,
    link: bggLink(bggId),
  };
}

function retry({
  bggId,
  heading = FETCHING_HEADING,
  line,
  action,
}: {
  bggId: number;
  heading?: string;
  line: string;
  action: GameFetchAction;
}): GameFetchView {
  return {
    heading,
    line,
    intro: true,
    spinner: false,
    action,
    link: bggLink(bggId),
  };
}

/** The view while nothing is stored, marked or queued: by where the start request stands. */
function idleView({
  bggId,
  start,
}: {
  bggId: number;
  start: StartState;
}): GameFetchView {
  if (start.kind === "not_asked") {
    return waiting({ bggId, line: "" });
  }
  if (start.kind === "offline") {
    return waiting({
      bggId,
      line: "You are offline. The fetch starts once the connection returns.",
    });
  }
  if (start.kind === "pending") {
    return waiting({ bggId, line: "Starting the fetch." });
  }
  if (start.kind === "failed") {
    return retry({
      bggId,
      line: "The fetch request failed.",
      action: "Try again",
    });
  }
  const { result } = start;
  if (result.kind === "answered") {
    // The fetch was queued and nothing came of it: no game, no mark and no job left.
    return retry({
      bggId,
      heading: "This game could not be fetched",
      line: "BoardGameGeek gave nothing back for it.",
      action: "Try again",
    });
  }
  if (result.refusal === "busy") {
    return retry({
      bggId,
      line: "Busy, try again in a few minutes.",
      action: "Try again",
    });
  }
  if (result.refusal === "verify_failed") {
    return retry({
      bggId,
      line: "The bot check did not pass, so nothing was fetched.",
      action: "Verify and try again",
    });
  }
  if (result.refusal === "verify_unavailable") {
    return retry({
      bggId,
      line: "The bot check is unavailable right now, so nothing was fetched. Try again shortly.",
      action: "Try again",
    });
  }
  const unknownRefusal: never = result.refusal;
  throw new Error(`Unknown refusal ${String(unknownRefusal)}`);
}

/**
 * What the waiting page says and offers for where the fetch stands (`status`), where the start
 * request stands (`start`), and whether the page gave up re-rendering for a stored game
 * (`exhausted`): the heading, which names a state that ended the wait, and the line announced
 * through the page's live region.
 */
export function gameFetchView({
  bggId,
  status,
  start,
  exhausted,
}: {
  bggId: number;
  status: GameFetchStatusBody;
  start: StartState;
  exhausted: boolean;
}): GameFetchView {
  if (status.state === "stored") {
    if (exhausted) {
      return {
        heading: "The game is ready",
        line: "Reload the page to see it.",
        intro: false,
        spinner: false,
        action: "Reload",
        link: bggLink(bggId),
      };
    }
    return waiting({ bggId, line: "The game has arrived." });
  }
  if (status.state === "not_found") {
    if (status.kind === "unknown") {
      return {
        heading: "BoardGameGeek has no game with this id",
        line: `The id ${bggId} may be mistyped, or BoardGameGeek has not given it out yet.`,
        intro: false,
        spinner: false,
        action: null,
        link: {
          href: routes.home(),
          label: "Back to the home page",
          external: false,
        },
      };
    }
    return {
      heading: "This is not a board game",
      line: `BoardGameGeek lists ${bggId} as another kind of item, such as an accessory.`,
      intro: false,
      spinner: false,
      action: null,
      link: {
        href: externalLinks.bggThing(bggId),
        label: "View it on BGG",
        external: true,
      },
    };
  }
  if (status.state === "unavailable") {
    return {
      heading: "This game could not be fetched right now",
      line: "BoardGameGeek could not give it. Try again in about an hour.",
      intro: false,
      spinner: false,
      action: null,
      link: bggLink(bggId),
    };
  }
  if (status.state === "queued") {
    return waiting({
      bggId,
      line: "Waiting for BoardGameGeek. Requests go one at a time, so this can take a few minutes.",
    });
  }
  if (status.state === "running") {
    return waiting({ bggId, line: "Fetching it from BoardGameGeek now." });
  }
  if (status.state === "idle") {
    return idleView({ bggId, start });
  }
  const unknownStatus: never = status;
  throw new Error(`Unknown fetch status ${JSON.stringify(unknownStatus)}`);
}

/** A state that ends the wait with nothing to retry: BGG has no board game, or cannot give it. */
export function isSettledWithoutGame(view: GameFetchView): boolean {
  return view.action === null && !view.spinner;
}
