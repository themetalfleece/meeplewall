import {
  type CountedNoun,
  formatCount,
  formatCounted,
} from "@/lib/display/format";
import { requestDeadline } from "@/lib/live/request-deadline";
import { routes } from "@/lib/navigation/route-params";
import {
  type SyncStatus,
  syncRefusalSchema,
  syncStatusSchema,
} from "@/lib/sync/sync-status";
import type { StartKind, StartResult } from "./SyncWatcher.types";

const DEFAULT_RETRY_AFTER_SECONDS = 60;

const REFRESH_LABEL = "Refresh from BGG";
const REFRESHING_LABEL = "Refreshing from BGG";

const GAMES: CountedNoun = { one: "game", other: "games" };
const SECONDS: CountedNoun = { one: "second", other: "seconds" };

const UPDATED_AT_STYLE = {
  dateStyle: "medium",
  timeStyle: "short",
} satisfies Intl.DateTimeFormatOptions;

const utcFormat = new Intl.DateTimeFormat("en-GB", {
  ...UPDATED_AT_STYLE,
  timeZone: "UTC",
});

async function readStatus(response: Response): Promise<SyncStatus> {
  const body: unknown = await response.json();

  return syncStatusSchema.parse(body);
}

function retryAfterSeconds(response: Response): number {
  const seconds = Number(response.headers.get("retry-after"));

  return Number.isFinite(seconds) && seconds > 0
    ? seconds
    : DEFAULT_RETRY_AFTER_SECONDS;
}

function startUrl({
  username,
  kind,
}: {
  username: string;
  kind: StartKind;
}): string {
  if (kind === "sync") {
    return routes.syncStatus(username);
  }
  return routes.refresh(username);
}

/**
 * Asks a start route for a sync, sending the visitor's Turnstile token. A 429, a 404 and a
 * refusal (403, or a 503 naming `busy` or `verify_unavailable`) are normal answers here, not
 * errors.
 */
export async function requestSyncStart({
  username,
  kind,
  token,
}: {
  username: string;
  kind: StartKind;
  token: string;
}): Promise<StartResult> {
  const response = await fetch(startUrl({ username, kind }), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
    signal: requestDeadline(),
  });
  if (response.status === 429) {
    return {
      kind: "throttled",
      status: await readStatus(response),
      retryAfterSeconds: retryAfterSeconds(response),
    };
  }
  if (response.status === 404) {
    return { kind: "not_found", status: await readStatus(response) };
  }
  if (response.status === 403 || response.status === 503) {
    const body: unknown = await response.json();
    const parsed = syncRefusalSchema.safeParse(body);
    if (parsed.success) {
      return { kind: "refused", refusal: parsed.data.refusal };
    }
  }
  if (!response.ok) {
    throw new Error(`Starting a sync answered ${response.status}`);
  }

  return { kind: "accepted", status: await readStatus(response) };
}

/**
 * Gets a Turnstile token for `kind`, then asks for the sync. A check that fails, or cannot run
 * because the script never loaded, is a `verify_failed` refusal: nothing was sent. Offline it
 * rejects as the request itself would, since the connection is at fault and not the check.
 */
export async function startSync({
  username,
  kind,
  getToken,
}: {
  username: string;
  kind: StartKind;
  getToken: (action: StartKind) => Promise<string>;
}): Promise<StartResult> {
  let token: string;
  try {
    token = await getToken(kind);
  } catch (error) {
    if (!navigator.onLine) {
      throw error;
    }
    return { kind: "refused", refusal: "verify_failed" };
  }

  return requestSyncStart({ username, kind, token });
}

/** The TanStack Query key for one user's sync status. */
export function syncStatusQueryKey(username: string): [string, string] {
  return ["sync-status", username];
}

/**
 * The least time between two refreshes of the page while its games or covers arrive. A refresh
 * renders and sends the whole collection, so a large one is refreshed less often: every 3 seconds
 * up to 300 games, and a second more for each further 100.
 */
export function refreshGapMs(gameCount: number): number {
  return Math.max(3_000, gameCount * 10);
}

/**
 * When the copy was fetched, on the reader's own clock, or in UTC and saying so where that clock is
 * not known: on the server, and until the browser has taken the page over.
 */
function updatedAt({
  fetchedAt,
  isReaderClock,
}: {
  fetchedAt: string;
  isReaderClock: boolean;
}): string {
  const date = new Date(fetchedAt);
  if (!isReaderClock) {
    return `${utcFormat.format(date)} UTC`;
  }

  return new Intl.DateTimeFormat("en-GB", UPDATED_AT_STYLE).format(date);
}

/**
 * How far a running sync has got: "20 of 60 games", or, over a stored copy, that BGG is still
 * preparing the list (with no copy `describeSync` says so). Null otherwise before the collection's
 * size is known, and when no sync runs. It sits outside the live region, so a screen reader is not
 * told each batch.
 */
export function describeProgress({
  status,
  fetchedAt,
}: Pick<SyncDescription, "status" | "fetchedAt">): string | null {
  if (status.isBggBuilding && fetchedAt !== null) {
    return "BoardGameGeek is preparing the list.";
  }
  if (
    status.state !== "running" ||
    status.expected === null ||
    status.stored === null
  ) {
    return null;
  }

  return `${formatCount(status.stored)} of ${formatCounted({ count: status.expected, noun: GAMES })}.`;
}

function describeFailure({
  status,
  fetchedAt,
  isReaderClock,
}: SyncDescription): string {
  if (fetchedAt !== null) {
    return `BoardGameGeek is unavailable. Showing the copy from ${updatedAt({ fetchedAt, isReaderClock })}.`;
  }
  if (status.reason === "bgg_unavailable") {
    return "BoardGameGeek is unavailable, so this collection could not be fetched.";
  }

  return "This collection could not be fetched from BoardGameGeek.";
}

/** What the status line is worded from. */
interface SyncDescription {
  status: SyncStatus;
  fetchedAt: string | null;
  /** Whether times read on the reader's own clock, once the browser has taken the page over. */
  isReaderClock: boolean;
}

/**
 * The status line above the grid, announced through the live region: one line when a sync starts,
 * waits on BGG with nothing stored yet, ends, fails or is refused, never one per batch (`describeProgress` counts those).
 * Over a stored copy the line stays short while a sync waits or runs, so on a phone it takes the
 * one line it takes at rest and the games under it stay where they are.
 */
export function describeSync({
  status,
  fetchedAt,
  isReaderClock,
}: SyncDescription): string {
  if (status.state === "checking") {
    if (fetchedAt === null) {
      return "Checking BoardGameGeek for this collection.";
    }
    return `Checking. Updated ${updatedAt({ fetchedAt, isReaderClock })}.`;
  }
  if (status.state === "running") {
    if (fetchedAt === null) {
      if (status.isBggBuilding) {
        return "BoardGameGeek is preparing this collection. A large one can take several minutes.";
      }
      return "Syncing from BoardGameGeek.";
    }
    return `Syncing. Updated ${updatedAt({ fetchedAt, isReaderClock })}.`;
  }
  if (status.state === "not_found") {
    return "No BGG user has that name.";
  }
  if (status.state === "failed") {
    return describeFailure({ status, fetchedAt, isReaderClock });
  }
  if (fetchedAt === null) {
    return "This collection has not been fetched yet.";
  }

  return `Updated ${updatedAt({ fetchedAt, isReaderClock })}.`;
}

/**
 * Whether a collection with nothing stored has nothing on its way either: its sync failed or the
 * name is unknown, or the last request for one started nothing. A visit about to ask by itself
 * (`needsSync`) still waits.
 */
export function hasSyncStopped({
  status,
  fetchedAt,
  isBusy,
  isAskDue,
  hasStartedNothing,
}: {
  status: SyncStatus;
  fetchedAt: string | null;
  isBusy: boolean;
  isAskDue: boolean;
  hasStartedNothing: boolean;
}): boolean {
  if (fetchedAt !== null || isBusy || isAskDue) {
    return false;
  }

  return (
    hasStartedNothing ||
    status.state === "failed" ||
    status.state === "not_found"
  );
}

function describeThrottle({
  startKind,
  retryAfterSeconds,
}: {
  startKind: StartKind | undefined;
  retryAfterSeconds: number;
}): string {
  const wait = formatCounted({ count: retryAfterSeconds, noun: SECONDS });
  if (startKind === "sync") {
    return `A sync for this collection ran under a minute ago. Try again in ${wait}.`;
  }
  return `Refresh is available again in ${wait}.`;
}

/**
 * The line under the status that says why the last request started nothing, or null.
 * `startKind` is what that request asked for, which words the throttle.
 */
export function describeStartResult({
  result,
  startKind,
}: {
  result: StartResult | undefined;
  startKind: StartKind | undefined;
}): string | null {
  if (result === undefined) {
    return null;
  }
  if (result.kind === "throttled") {
    return describeThrottle({
      startKind,
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
  if (result.kind === "refused") {
    if (result.refusal === "busy") {
      return "Busy, try again in a few minutes.";
    }
    if (result.refusal === "verify_failed") {
      return "The bot check did not pass, so no sync started.";
    }
    if (result.refusal === "verify_unavailable") {
      return "The bot check is unavailable right now, so no sync started. Try again shortly.";
    }
    const unknownRefusal: never = result.refusal;
    throw new Error(`Unknown refusal ${String(unknownRefusal)}`);
  }

  return null;
}

/** What the sync button says. */
export function syncButtonLabel({
  status,
  result,
  isBusy,
}: {
  status: SyncStatus;
  result: StartResult | undefined;
  isBusy: boolean;
}): string {
  if (isBusy) {
    return REFRESHING_LABEL;
  }
  if (result?.kind === "refused") {
    if (result.refusal === "verify_failed") {
      return "Verify and try again";
    }
    return "Try again";
  }
  if (status.state === "failed") {
    return "Try again";
  }

  return REFRESH_LABEL;
}

/** Whether the button's label offers a retry, which its icon alone would not say. */
export function isRetryLabel(label: string): boolean {
  return label !== REFRESH_LABEL && label !== REFRESHING_LABEL;
}

/**
 * Whether a start request answered with a finished sync newer than the copy this page shows:
 * another visitor's sync ended after the page rendered, so the page should re-render.
 */
export function finishedAfterPage({
  result,
  fetchedAt,
}: {
  result: StartResult;
  fetchedAt: string | null;
}): boolean {
  if (result.kind !== "accepted" || result.status.state !== "succeeded") {
    return false;
  }
  const { finishedAt } = result.status;
  if (finishedAt === null) {
    return false;
  }
  if (fetchedAt === null) {
    return true;
  }
  return Date.parse(finishedAt) > Date.parse(fetchedAt);
}

/**
 * Which route a press of the button asks: the sync route while no copy is stored, so a "try
 * again" after a failed first sync passes the caps; the refresh route over a stored copy.
 */
export function buttonStartKind(fetchedAt: string | null): StartKind {
  if (fetchedAt === null) {
    return "sync";
  }
  return "refresh";
}
