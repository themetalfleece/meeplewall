import type {
  GameFetchRefusal,
  GameFetchStatusBody,
} from "@/lib/sync/game-fetch-status";

export interface GameFetchProps {
  /** The well-formed id of the game not stored here. */
  bggId: number;
}

export interface GameArrivalProps {
  /** The stored game the page now shows. */
  bggId: number;
}

/** A refusal about the visitor's request rather than the game: the caps, or the bot check. */
export type StartRefusal = Exclude<GameFetchRefusal, "unavailable">;

/**
 * What asking for a game's fetch came back with: where the fetch stands, BGG having been unable
 * to give the game within the hour included, or a refusal that queued nothing. Only a network
 * failure or an unexpected answer is thrown.
 */
export type FetchStartResult =
  | { kind: "answered"; status: GameFetchStatusBody }
  | { kind: "refused"; refusal: StartRefusal };

/** The button a state offers: a new request, a new request after the bot check, or a reload. */
export type GameFetchAction = "Try again" | "Verify and try again" | "Reload";

/** A link a state offers in place of the game on BGG. */
export interface GameFetchLink {
  href: string;
  label: string;
  /** True for a link off the site, to BGG; false for one within it. */
  external: boolean;
}

/**
 * What the waiting page shows: its heading, the line in its live region, whether the intro and
 * the spinner show, the button it offers, and its link out.
 */
export interface GameFetchView {
  heading: string;
  line: string;
  /**
   * Whether the waiting block shows: the intro that the page shows the game when it arrives, and
   * the spinner's room. True while the game still may arrive; false once an answer settles it.
   */
  intro: boolean;
  spinner: boolean;
  action: GameFetchAction | null;
  link: GameFetchLink;
}

/** Where the start request stands, as the view reads it. */
export type StartState =
  | { kind: "not_asked" }
  | { kind: "offline" }
  | { kind: "pending" }
  | { kind: "failed" }
  | { kind: "settled"; result: FetchStartResult };
