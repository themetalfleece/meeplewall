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
  "after-interactive-callback": () => void;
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

export interface TurnstileProviderProps {
  children: ReactNode;
}
