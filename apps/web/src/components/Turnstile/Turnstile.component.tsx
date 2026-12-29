"use client";

import { useId } from "react";
import { TurnstileContext, useTurnstileProvider } from "./Turnstile.hooks";
import type { TurnstileProviderProps } from "./Turnstile.types";

/**
 * Hands its children a token getter (`useTurnstileToken`) and loads Cloudflare Turnstile on the
 * getter's first call, so only a page that starts a fetch loads it, and again on the next call
 * when a load failed. The widget is invisible; when
 * Cloudflare needs the visitor to answer a challenge, it shows in a labelled region and focus
 * moves to it.
 */
export function TurnstileProvider({ children }: TurnstileProviderProps) {
  const { getToken, hostRef, regionRef, challengeShown } =
    useTurnstileProvider();
  const headingId = useId();

  return (
    <TurnstileContext value={getToken}>
      {children}
      {/* Named, and so a landmark, only while its heading shows a challenge. */}
      <section
        ref={regionRef}
        aria-labelledby={challengeShown ? headingId : undefined}
        tabIndex={-1}
      >
        {challengeShown && (
          <>
            <h2 id={headingId}>Bot check</h2>
            <p>Confirm you are a person to continue.</p>
          </>
        )}
        <div ref={hostRef} />
      </section>
    </TurnstileContext>
  );
}
