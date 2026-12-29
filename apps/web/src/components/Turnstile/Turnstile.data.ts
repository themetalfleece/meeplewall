import { preload } from "react-dom";
import type { TurnstileAction } from "@/lib/security/turnstile";
import { TURNSTILE_SCRIPT_URL } from "./Turnstile.constants";
import type { TurnstileApi, TurnstileLoad } from "./Turnstile.types";

/** Why no token came: the check failed, timed out, or the browser cannot run it. */
export class TurnstileError extends Error {
  constructor(reason: string) {
    super(`Turnstile gave no token: ${reason}`);
    this.name = "TurnstileError";
  }
}

/**
 * Renders a one-off invisible widget into `host`, runs it, and resolves with its token. The widget
 * is removed once it settles, so every call yields a fresh token. `onInteractive` and
 * `onInteractiveEnd` bracket the time Cloudflare shows a challenge the visitor must answer.
 */
export function requestTurnstileToken({
  api,
  host,
  siteKey,
  action,
  onInteractive,
  onInteractiveEnd,
}: {
  api: TurnstileApi;
  host: HTMLElement;
  siteKey: string;
  action: TurnstileAction;
  onInteractive: () => void;
  onInteractiveEnd: () => void;
}): Promise<string> {
  const slot = document.createElement("div");
  host.append(slot);

  return new Promise<string>((resolve, reject) => {
    let widget: string | null | undefined = null;
    function settle() {
      onInteractiveEnd();
      if (widget !== null && widget !== undefined) {
        api.remove(widget);
      }
      slot.remove();
    }
    function fail(reason: string) {
      settle();
      reject(new TurnstileError(reason));
    }

    widget = api.render(slot, {
      sitekey: siteKey,
      action,
      appearance: "interaction-only",
      execution: "execute",
      retry: "never",
      "refresh-expired": "never",
      callback: (token) => {
        settle();
        resolve(token);
      },
      "error-callback": (code) => {
        fail(`error ${code}`);
        return true;
      },
      "timeout-callback": () => {
        fail("the challenge timed out");
      },
      "unsupported-callback": () => {
        fail("this browser is not supported");
      },
      "before-interactive-callback": onInteractive,
      "after-interactive-callback": onInteractiveEnd,
    });
    if (widget === null || widget === undefined) {
      fail("the widget did not render");
      return;
    }
    api.execute(widget);
  });
}

/**
 * Resolves with the Turnstile API once the script has loaded, or rejects when it failed to load
 * or did not load within `timeoutMs`: an ad blocker or Cloudflare being down counts as a failed
 * check.
 */
export function waitForTurnstile({
  loaded,
  timeoutMs,
}: {
  loaded: Promise<TurnstileApi>;
  timeoutMs: number;
}): Promise<TurnstileApi> {
  return new Promise<TurnstileApi>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new TurnstileError("the script did not load"));
    }, timeoutMs);
    loaded.then(
      (api) => {
        clearTimeout(timer);
        resolve(api);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Adds Cloudflare's script to the page: `loaded` resolves with its API once it has run. A script
 * that fails to load, or runs without defining the API, is removed and `loaded` rejects, so a
 * later call loads it afresh. `abandon` drops a script that never settled, as after a timeout, for
 * good: a removed script still runs once it arrives, beside the one a later call loads, but one
 * moved to another document never does.
 */
export function loadTurnstileScript(): TurnstileLoad {
  const script = document.createElement("script");
  const loaded = new Promise<TurnstileApi>((resolve, reject) => {
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.addEventListener("load", () => {
      const api = window.turnstile;
      if (api === undefined) {
        script.remove();
        reject(new TurnstileError("the script defined no API"));
        return;
      }
      resolve(api);
    });
    script.addEventListener("error", () => {
      script.remove();
      reject(new TurnstileError("the script failed to load"));
    });
    document.head.append(script);
  });

  return {
    loaded,
    abandon: () => {
      document.implementation.createHTMLDocument("").adoptNode(script);
    },
  };
}

/**
 * Hints in the page's HTML that Cloudflare's script will be needed, so it downloads while the
 * page loads. Called during the render of a page that asks for a token on its own, never on
 * others.
 */
export function preloadTurnstileScript(): void {
  preload(TURNSTILE_SCRIPT_URL, { as: "script" });
}

/**
 * Whether focus moves to the challenge when Cloudflare shows one: when focus has nowhere to stay,
 * or is on a button, as it is after a press asked for the token. Focus anywhere else, such as in
 * a field the visitor is typing in, stays there.
 */
export function isChallengeFocusDue(focused: Element | null): boolean {
  return (
    focused === null ||
    focused === document.body ||
    focused instanceof HTMLButtonElement
  );
}
