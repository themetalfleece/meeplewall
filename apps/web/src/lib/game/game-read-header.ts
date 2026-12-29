/**
 * The request header in which `proxy.ts` hands a game page what its own read of the game found,
 * so the page reads nothing for a game not stored here and caches no miss. The proxy sets or
 * removes it on every request it matches, so a value a client sends never reaches the page.
 */
export const GAME_READ_HEADER = "x-meeplewall-game";

/**
 * What the proxy found: the game stored, no game stored under the id (a fresh mark the page may
 * show included), or a read that failed, after which the page reads the game itself: at once
 * (`unread`), or by running out the database's whole bound (`unanswered`), after which the page's
 * own read gets a short grace alone (`withinReadGrace`).
 */
export type GameReadState = "stored" | "missing" | "unread" | "unanswered";

const GAME_READ_STATES: readonly GameReadState[] = [
  "stored",
  "missing",
  "unread",
  "unanswered",
];

/**
 * The state the proxy set in `headers`. A request the proxy did not set it on reads as `unread`,
 * so the page then makes its own read rather than taking the game for missing.
 */
export function gameReadStateOf(headers: Headers): GameReadState {
  const value = headers.get(GAME_READ_HEADER);

  return GAME_READ_STATES.find((state) => state === value) ?? "unread";
}
