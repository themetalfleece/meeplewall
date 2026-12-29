import type { ReactNode } from "react";
import type { TurnstileAction } from "@/lib/security/turnstile";

/** The options of `turnstile.render` this app uses. */
export interface TurnstileRenderOptions {
  sitekey: string;
  action: TurnstileAction;
  appearance: "interaction-only";
  execution: "execute";
  retry: "never";
  "refresh-expired": "never";
  callback: (token: string) => void;
  "error-callback": (code: string) => boolean;
  "timeout-callback": () => void;
  "unsupported-callback": () => void;
  "before-interactive-callback": () => void;
}

/** The part of Cloudflare's `window.turnstile` this app calls. */
export interface TurnstileApi {
  render(
    container: HTMLElement,
    options: TurnstileRenderOptions
  ): string | null | undefined;
  execute(widget: string): void;
  remove(widget: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Gets a fresh, single-use token for `action`; rejects when the check fails or cannot run. */
export type GetTurnstileToken = (action: TurnstileAction) => Promise<string>;

/** A load of Cloudflare's script: its outcome, and a way to drop a load that never settled. */
export interface TurnstileLoad {
  loaded: Promise<TurnstileApi>;
  abandon: () => void;
}

/** The actions whose challenge a place shows; `any` for the page's end, which stands in for all. */
export type TurnstilePlaceActions = readonly TurnstileAction[] | "any";

/** A challenge as it shows. */
export interface ShownChallenge {
  /** Whether it may take focus: not on a page that did not ask for it. */
  mayTakeFocus: boolean;
}

/** A place on the page that can hold the widget and show its challenge. */
export interface TurnstilePlace {
  actions: TurnstilePlaceActions;
  host: HTMLElement;
  /** Bracket the time Cloudflare shows a challenge the visitor must answer. */
  onInteractive: (challenge: ShownChallenge) => void;
  onInteractiveEnd: () => void;
  /** Aborted when the place leaves the page, and its widget with it. */
  signal: AbortSignal;
}

/** The places on the page now. */
export type TurnstilePlaces = Set<TurnstilePlace>;

export interface TurnstileRegionProps {
  actions: TurnstilePlaceActions;
}

export interface BotCheckProps {
  /** The actions asked for beside it. */
  actions: readonly TurnstileAction[];
}

export interface TurnstileProviderProps {
  children: ReactNode;
}
