"use client";

import { useId } from "react";
import {
  TurnstileContext,
  TurnstilePlacesContext,
  useTurnstilePlace,
  useTurnstileProvider,
} from "./Turnstile.hooks";
import styles from "./Turnstile.module.css";
import type {
  BotCheckProps,
  TurnstileProviderProps,
  TurnstileRegionProps,
} from "./Turnstile.types";

/**
 * Hands its children a token getter (`useTurnstileToken`) and loads Cloudflare Turnstile on the
 * getter's first call, so only a page that starts a fetch loads it, and again on the next call
 * when a load failed. The widget is invisible; when Cloudflare needs the visitor to answer a
 * challenge, it shows in the `BotCheck` of the action that asked, or, where the page renders
 * none, in a region at the page's end.
 */
export function TurnstileProvider({ children }: TurnstileProviderProps) {
  const { getToken, places } = useTurnstileProvider();

  return (
    <TurnstileContext value={getToken}>
      <TurnstilePlacesContext value={places}>
        {children}
        <TurnstileRegion actions="any" />
      </TurnstilePlacesContext>
    </TurnstileContext>
  );
}

/**
 * Where a challenge for `actions` shows: put it right under the control or the line that asks for
 * the token. It takes no room until a challenge shows.
 */
export function BotCheck({ actions }: BotCheckProps) {
  return <TurnstileRegion actions={actions} />;
}

/** A labelled region that holds the widget, and takes focus when a challenge shows in it. */
function TurnstileRegion({ actions }: TurnstileRegionProps) {
  const { hostRef, regionRef, challengeShown } = useTurnstilePlace(actions);
  const headingId = useId();

  return (
    // Named, and so a landmark, only while its heading shows a challenge.
    <section
      ref={regionRef}
      className={challengeShown ? styles.shown : styles.idle}
      aria-labelledby={challengeShown ? headingId : undefined}
      tabIndex={-1}
    >
      {challengeShown && (
        <div>
          <h2 id={headingId} className={styles.title}>
            Bot check
          </h2>
          <p className={styles.text}>Confirm you are a person to continue.</p>
        </div>
      )}
      <div ref={hostRef} className={styles.host} />
    </section>
  );
}
