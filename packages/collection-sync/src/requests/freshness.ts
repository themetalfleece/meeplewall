import type { GameMarkLifetimes } from "@meeplewall/db/repositories/not-found-games";

const MILLISECONDS_PER_SECOND = 1_000;

/** A stored collection older than this is synced again on the next visit. */
export const COLLECTION_MAX_AGE_SECONDS = 24 * 60 * 60;

/** A stored game older than this is fetched again when a sync next includes it. */
export const GAME_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** At most one sync may start per user in this window, manual refreshes included. */
export const SYNC_THROTTLE_SECONDS = 60;

/**
 * How long a sync keeps asking while BGG answers that it is still building the collection,
 * counted from the first request, before it fails.
 */
export const COLLECTION_BUILDING_LIMIT_SECONDS = 30 * 60;

/**
 * How long a username BGG did not know stays answered as unknown, with no new lookup, before a
 * visit may ask BGG again.
 */
export const UNKNOWN_USERNAME_MAX_AGE_SECONDS = 60 * 60;

/**
 * How long a game id BGG could not give stays marked, with no new lookup, by why. A day for an id
 * BGG left out of its answer: BGG hands out new ids in order, so one past the newest may become a
 * game. As long as a stored game's data stands for one BGG lists as another kind of thing. An
 * hour for one BGG served in a form that cannot be stored, or whose fetch spent every attempt.
 */
export const GAME_MARK_MAX_AGE_SECONDS: GameMarkLifetimes = {
  unknown: 24 * 60 * 60,
  not_board_game: GAME_MAX_AGE_SECONDS,
  unavailable: 60 * 60,
};

/** The shortest and longest waits between two asks for a collection BGG is still building. */
const COLLECTION_BUILDING_RETRY_SECONDS = { shortest: 5, longest: 60 };

/** Each wait is this share of the time already waited, between those two. */
const COLLECTION_BUILDING_RETRY_SHARE = 1 / 6;

/**
 * How long a sync waits before asking again for a collection BGG has been building for
 * `buildingSeconds`: 5 seconds at first, so a small collection shows soon, rising to 60 after
 * six minutes, since each ask can download the ready half again and takes the other syncs' turn.
 */
export function collectionBuildingRetrySeconds({
  buildingSeconds,
}: {
  buildingSeconds: number;
}): number {
  return Math.min(
    Math.max(
      buildingSeconds * COLLECTION_BUILDING_RETRY_SHARE,
      COLLECTION_BUILDING_RETRY_SECONDS.shortest
    ),
    COLLECTION_BUILDING_RETRY_SECONDS.longest
  );
}

/** True when `timestamp` is more than `maxAgeSeconds` before `now`. */
export function isOlderThan({
  timestamp,
  now,
  maxAgeSeconds,
}: {
  timestamp: Date;
  now: Date;
  maxAgeSeconds: number;
}): boolean {
  return (
    now.getTime() - timestamp.getTime() >
    maxAgeSeconds * MILLISECONDS_PER_SECOND
  );
}

/**
 * Seconds until another sync may start for a user whose latest sync was queued at
 * `queuedAt`, or 0 when one may start now.
 */
export function secondsUntilNextSync({
  queuedAt,
  now,
}: {
  queuedAt: Date;
  now: Date;
}): number {
  const elapsedSeconds =
    (now.getTime() - queuedAt.getTime()) / MILLISECONDS_PER_SECOND;

  return Math.max(0, Math.ceil(SYNC_THROTTLE_SECONDS - elapsedSeconds));
}
