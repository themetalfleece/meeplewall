"use client";

import Link from "next/link";
import { NEW_TAB_ATTRIBUTES } from "@meeplewall/ui/atoms/LinkExternal/constants";
import { NewTabMark } from "@meeplewall/ui/atoms/NewTabMark";
import { Button } from "@meeplewall/ui/molecules/Button";
import { clsx } from "clsx";
import { BotCheck } from "@/components/Turnstile/Turnstile.component";
import { BOT_CHECK_ACTIONS } from "./GameFetch.constants";
import { useGameFetch } from "./GameFetch.hooks";
import styles from "./GameFetch.module.css";
import type { GameFetchProps } from "./GameFetch.types";

/**
 * The game page's place for a game not stored here: says the game is being fetched from
 * BoardGameGeek, asks for the fetch once after the bot check, and shows the game in its place,
 * at its canonical address, once it arrives. Each state's line is announced through one live
 * region; without JavaScript a line says fetching needs it. The link to the game on BGG stays in
 * every state but the ones that name a better place.
 */
export function GameFetch({ bggId }: GameFetchProps) {
  const { view, action, isBusy, headingRef, buttonRef, handleActionClick } =
    useGameFetch(bggId);

  return (
    <div className={styles.fetch}>
      <h1 ref={headingRef} className={styles.title} tabIndex={-1}>
        {view.heading}
      </h1>
      {/* A settled answer replaces the waiting block; between waiting states the spinner keeps its room. */}
      {view.intro && (
        <p className={clsx(styles.text, styles.intro)}>
          It is not on Meeplewall yet. This page shows it as soon as it arrives.
        </p>
      )}
      <div className={styles.status} role="status" aria-live="polite">
        {view.intro && (
          <span
            className={clsx(styles.spinner, !view.spinner && styles.hidden)}
            aria-hidden="true"
          />
        )}
        <p className={styles.line}>{view.line}</p>
      </div>
      <noscript>
        <p className={styles.text}>Fetching this game needs JavaScript.</p>
      </noscript>
      <div className={styles.actions}>
        {action !== null && (
          <Button
            ref={buttonRef}
            onClick={handleActionClick}
            aria-disabled={isBusy ? "true" : undefined}
          >
            {action}
          </Button>
        )}
        {/* One element in every state, so a focused link keeps focus as its target changes. */}
        <Link
          href={view.link.href}
          prefetch={false}
          target={view.link.external ? NEW_TAB_ATTRIBUTES.target : undefined}
          rel={view.link.external ? NEW_TAB_ATTRIBUTES.rel : undefined}
        >
          {view.link.label}
          {view.link.external && <NewTabMark isInText />}
        </Link>
      </div>
      <BotCheck actions={BOT_CHECK_ACTIONS} />
    </div>
  );
}
