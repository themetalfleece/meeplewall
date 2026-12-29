import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { turnstileSiteKey } from "@/lib/config/env.client";
import type { TurnstileAction } from "@/lib/security/turnstile";
import { SCRIPT_LOAD_TIMEOUT_MS } from "./Turnstile.constants";
import {
  isChallengeFocusDue,
  loadTurnstileScript,
  requestTurnstileToken,
  TurnstileError,
  waitForTurnstile,
} from "./Turnstile.data";
import type {
  GetTurnstileToken,
  TurnstileApi,
  TurnstileLoad,
} from "./Turnstile.types";

function noProvider(): Promise<string> {
  return Promise.reject(new TurnstileError("no TurnstileProvider above"));
}

export const TurnstileContext = createContext<GetTurnstileToken>(noProvider);

/**
 * A function that gets a fresh Turnstile token for an action, to send with a request that needs
 * the bot check. Its first call loads Cloudflare's script; calling this hook loads nothing. It
 * rejects when the check fails, or the script never loaded.
 */
export function useTurnstileToken(): GetTurnstileToken {
  return useContext(TurnstileContext);
}

/**
 * The provider's state: the challenge region's refs and visibility, and the token getter its
 * context hands out, whose first call loads the script, so a page that never asks for a token
 * never loads it. A load that failed is tried again on the next call. Focus moves to the region
 * when Cloudflare shows a challenge, unless the visitor has it somewhere to stay.
 */
export function useTurnstileProvider() {
  // The script's load, once asked for; cleared when it fails or times out, so the next token
  // asks again.
  const loadRef = useRef<TurnstileLoad | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const [challengeShown, setChallengeShown] = useState(false);

  useFocusWhenShown({ shown: challengeShown, regionRef });

  async function getToken(action: TurnstileAction) {
    const api = await waitForScript(loadRef);
    const host = hostRef.current;
    if (host === null) {
      throw new TurnstileError("the widget host is not mounted");
    }
    return requestTurnstileToken({
      api,
      host,
      siteKey: turnstileSiteKey(),
      action,
      onInteractive: () => {
        setChallengeShown(true);
      },
      onInteractiveEnd: () => {
        setChallengeShown(false);
      },
    });
  }

  return { getToken, hostRef, regionRef, challengeShown };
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
  regionRef,
}: {
  shown: boolean;
  regionRef: RefObject<HTMLDivElement | null>;
}): void {
  const focusedBeforeRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const region = regionRef.current;
    if (region === null) {
      return;
    }
    if (shown) {
      const focused = document.activeElement;
      if (!isChallengeFocusDue(focused)) {
        return;
      }
      focusedBeforeRef.current =
        focused instanceof HTMLElement ? focused : null;
      region.focus();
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
  }, [shown, regionRef]);
}
