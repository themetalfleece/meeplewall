import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { turnstileSiteKey } from "@/lib/config/env.client";
import type { TurnstileAction } from "@/lib/security/turnstile";
import { SCRIPT_LOAD_TIMEOUT_MS } from "./Turnstile.constants";
import {
  isChallengeFocusDue,
  loadTurnstileScript,
  placeFor,
  requestTurnstileToken,
  TurnstileError,
  waitForTurnstile,
} from "./Turnstile.data";
import type {
  GetTurnstileToken,
  TurnstileApi,
  TurnstileLoad,
  TurnstilePlace,
  TurnstilePlaceActions,
  TurnstilePlaces,
} from "./Turnstile.types";

function noProvider(): Promise<string> {
  return Promise.reject(new TurnstileError("no TurnstileProvider above"));
}

export const TurnstileContext = createContext<GetTurnstileToken>(noProvider);

/** The page's places for a challenge, which each adds itself to; null with no provider above. */
export const TurnstilePlacesContext = createContext<TurnstilePlaces | null>(
  null
);

/**
 * A function that gets a fresh Turnstile token for an action, to send with a request that needs
 * the bot check. Its first call loads Cloudflare's script; calling this hook loads nothing. It
 * rejects when the check fails, or the script never loaded.
 */
export function useTurnstileToken(): GetTurnstileToken {
  return useContext(TurnstileContext);
}

/**
 * The provider's state: the places a challenge can show in, and the token getter its context hands
 * out, whose first call loads the script, so a page that never asks for a token never loads it. A
 * load that failed is tried again on the next call. A request whose place leaves the page before
 * it settles is asked again in the place that is left, so a page moved away from still gets its
 * answer; a challenge then takes no focus, on a page that did not ask for it.
 */
export function useTurnstileProvider() {
  // The script's load, once asked for; cleared when it fails or times out, so the next token
  // asks again.
  const loadRef = useRef<TurnstileLoad | null>(null);
  const [places] = useState<TurnstilePlaces>(() => new Set());

  function getToken(action: TurnstileAction): Promise<string> {
    // Noted before the script's wait, during which the visitor may leave the page that asks.
    return askFrom({ action, asker: placeFor({ places, action })?.host });
  }

  async function askFrom({
    action,
    asker,
  }: {
    action: TurnstileAction;
    /** The widget host of the place that asked, the only one whose challenge may take focus. */
    asker: HTMLElement | undefined;
  }): Promise<string> {
    const api = await waitForScript(loadRef);
    const place = placeFor({ places, action });
    if (place === undefined) {
      throw new TurnstileError("no place for the widget is mounted");
    }
    try {
      return await requestTurnstileToken({
        api,
        place,
        siteKey: turnstileSiteKey(),
        action,
        mayTakeFocus: place.host === asker,
      });
    } catch (error) {
      if (place.signal.aborted) {
        return askFrom({ action, asker });
      }
      throw error;
    }
  }

  return { getToken, places };
}

/**
 * Offers a region as the place for the challenges of `actions` while it is on the page. Focus
 * moves to the region when Cloudflare shows a challenge in it, unless the visitor has it somewhere
 * to stay.
 */
export function useTurnstilePlace(actions: TurnstilePlaceActions) {
  const places = useContext(TurnstilePlacesContext);
  const hostRef = useRef<HTMLDivElement>(null);
  const regionRef = useRef<HTMLElement>(null);
  // Two requests can share a place, so it empties only when both have settled.
  const [challengeCount, setChallengeCount] = useState(0);
  const mayTakeFocusRef = useRef(false);
  const challengeShown = challengeCount > 0;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (places === null || host === null) {
      return;
    }
    const leaving = new AbortController();
    const place: TurnstilePlace = {
      actions,
      host,
      onInteractive: ({ mayTakeFocus }) => {
        mayTakeFocusRef.current = mayTakeFocus;
        setChallengeCount((count) => count + 1);
      },
      onInteractiveEnd: () => {
        setChallengeCount((count) => count - 1);
      },
      signal: leaving.signal,
    };
    places.add(place);
    return () => {
      places.delete(place);
      leaving.abort();
    };
  }, [places, actions]);

  useFocusWhenShown({ shown: challengeShown, mayTakeFocusRef, regionRef });

  return { hostRef, regionRef, challengeShown };
}

/**
 * The script's API: at once when it is already on the page, else from the one load under way or
 * a new one, within `SCRIPT_LOAD_TIMEOUT_MS`. A load that fails or times out is dropped, a hung
 * script with it, so the next call starts afresh.
 */
async function waitForScript(
  loadRef: RefObject<TurnstileLoad | null>
): Promise<TurnstileApi> {
  const ready = window.turnstile;
  if (ready !== undefined) {
    return ready;
  }
  const load = loadRef.current ?? loadTurnstileScript();
  loadRef.current = load;
  try {
    return await waitForTurnstile({
      loaded: load.loaded,
      timeoutMs: SCRIPT_LOAD_TIMEOUT_MS,
    });
  } catch (error) {
    if (loadRef.current === load) {
      loadRef.current = null;
      load.abandon();
    }
    throw error;
  }
}

/**
 * Moves keyboard focus to the challenge region when it appears, if focus has nowhere to stay or
 * is on a button (`isChallengeFocusDue`), and back when it closes: to the element
 * that had focus before, if focus is still in the region and that element still exists, else off
 * the region, so focus is not left on an empty section.
 */
function useFocusWhenShown({
  shown,
  mayTakeFocusRef,
  regionRef,
}: {
  shown: boolean;
  mayTakeFocusRef: RefObject<boolean>;
  regionRef: RefObject<HTMLElement | null>;
}): void {
  const focusedBeforeRef = useRef<HTMLElement | null>(null);

  // A page left with its challenge open gives no focus back when it shows again.
  useEffect(() => {
    return () => {
      focusedBeforeRef.current = null;
    };
  }, []);

  useEffect(() => {
    const region = regionRef.current;
    if (region === null) {
      return;
    }
    if (shown) {
      const focused = document.activeElement;
      if (!(mayTakeFocusRef.current && isChallengeFocusDue(focused))) {
        return;
      }
      focusedBeforeRef.current =
        focused instanceof HTMLElement && focused !== document.body
          ? focused
          : null;
      // The least scroll that shows the whole region, where a plain focus may throw the page to it.
      region.focus({ preventScroll: true });
      region.scrollIntoView({ block: "nearest" });
      return;
    }
    const focusedBefore = focusedBeforeRef.current;
    focusedBeforeRef.current = null;
    // Removing the challenge drops focus that was inside Cloudflare's frame to the body.
    const active = document.activeElement;
    const focusWasLost = active === null || active === document.body;
    if (!(focusWasLost || region.contains(active))) {
      return;
    }
    if (focusedBefore?.isConnected) {
      focusedBefore.focus();
      return;
    }
    region.blur();
  }, [shown, mayTakeFocusRef, regionRef]);
}
