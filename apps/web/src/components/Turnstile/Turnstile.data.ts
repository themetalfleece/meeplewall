import { preload } from "react-dom";
import type { TurnstileAction } from "@/lib/security/turnstile";
import { TURNSTILE_SCRIPT_URL } from "./Turnstile.constants";
import type {
  TurnstileApi,
  TurnstileLoad,
  TurnstilePlace,
  TurnstilePlaces,
} from "./Turnstile.types";

/** Why no token came: the check failed, timed out, or the browser cannot run it. */
export class TurnstileError extends Error {
  constructor(reason: string) {
    super(`Turnstile gave no token: ${reason}`);
    this.name = "TurnstileError";
  }
}

/**
 * Where a challenge for `action` shows: the place put on the page for that action, if it is
 * rendered, since a widget runs only in an element that is; else the page's end. Undefined
 * when neither is mounted.
 */
export function placeFor({
  places,
  action,
}: {
  places: TurnstilePlaces;
  action: TurnstileAction;
}): TurnstilePlace | undefined {
  const all = [...places];
  const own = all.findLast(
    ({ actions, host }) =>
      actions !== "any" &&
      actions.includes(action) &&
      host.getClientRects().length > 0
  );
  if (own !== undefined) {
    return own;
  }

  return all.find(({ actions }) => actions === "any");
}

/**
 * Renders a one-off invisible widget into the place, runs it, and resolves with its token. The
 * widget is removed once it settles, so every call yields a fresh token. The place is told when
 * Cloudflare starts and stops showing a challenge the visitor must answer. A place that leaves the
 * page takes its widget along, which would never settle, so the request fails then.
 */
export function requestTurnstileToken({
  api,
  place,
  siteKey,
  action,
  mayTakeFocus,
}: {
  api: TurnstileApi;
  place: TurnstilePlace;
  siteKey: string;
  action: TurnstileAction;
  mayTakeFocus: boolean;
}): Promise<string> {
  const { host, onInteractive, onInteractiveEnd, signal } = place;
  const slot = document.createElement("div");
  host.append(slot);

  return new Promise<string>((resolve, reject) => {
    let widget: string | null | undefined = null;
    function handlePlaceGone() {
      fail("its place left the page");
    }
    let isChallengeShown = false;
    function handleInteractive() {
      if (!isChallengeShown) {
        isChallengeShown = true;
        onInteractive({ mayTakeFocus });
      }
    }
    function settle() {
      signal.removeEventListener("abort", handlePlaceGone);
      // Only now, not when the visitor has answered: Cloudflare's box still shows until the end.
      if (isChallengeShown) {
        onInteractiveEnd();
      }
      if (widget !== null && widget !== undefined) {
        api.remove(widget);
      }
      slot.remove();
    }
    function fail(reason: string) {
      settle();
      reject(new TurnstileError(reason));
    }

    signal.addEventListener("abort", handlePlaceGone);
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
      "before-interactive-callback": handleInteractive,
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
