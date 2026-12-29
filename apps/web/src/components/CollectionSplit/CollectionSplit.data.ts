import type { CSSProperties } from "react";
import { PANE_ERROR_TITLE } from "@/components/ErrorPage/ErrorPage.constants";
import { RETRYING_TEXT } from "@/components/RetryStatus/RetryStatus.constants";
import type {
  NavigationFailure,
  NavigationFailureReason,
} from "@/lib/navigation/held-navigations";
import {
  SPLIT_COOKIE,
  SPLIT_MIN_PANE_PX,
  SPLIT_MIN_VIEW_PX,
  SPLIT_SHARE,
} from "./CollectionSplit.constants";
import type { ShareLimits } from "./CollectionSplit.types";

/** The limits before the room is measured, as the server renders them: 30% to 70%. */
export const DEFAULT_SHARE_LIMITS: ShareLimits = {
  min: SPLIT_SHARE.min,
  max: SPLIT_SHARE.max,
};

/**
 * The pane's share that the divider allows in `roomPx` beside the rail: 30% to 70%, narrowed so
 * the pane keeps 420 px and the view 280 px. Where the room is too narrow for both, the share stops
 * at 70%, the widest a stored share may be, and the stylesheet's `clamp()` keeps the pane's
 * 420 px. The default limits while the room is unknown.
 */
export function shareLimitsOf(roomPx: number | null): ShareLimits {
  if (roomPx === null || roomPx <= 0) {
    return DEFAULT_SHARE_LIMITS;
  }

  const min = Math.min(
    SPLIT_SHARE.max,
    Math.max(SPLIT_SHARE.min, (SPLIT_MIN_PANE_PX / roomPx) * 100)
  );
  const max = Math.min(
    SPLIT_SHARE.max,
    ((roomPx - SPLIT_MIN_VIEW_PX) / roomPx) * 100
  );

  // Kept to tenths, inward, so the share the divider says is the share the device keeps.
  const shownMin = Math.ceil(min * 10) / 10;
  const shownMax = Math.floor(max * 10) / 10;

  return { min: shownMin, max: Math.max(shownMin, shownMax) };
}

/** `share` kept within `limits`. */
export function clampShare({
  share,
  limits,
}: {
  share: number;
  limits: ShareLimits;
}): number {
  return Math.min(limits.max, Math.max(limits.min, share));
}

/**
 * The share a key on the divider moves it to, or null for a key it does not take. Left moves the
 * divider left, so the pane on its right widens; Right narrows it; Home and End take it to its
 * narrowest and widest.
 */
export function shareAfterKey({
  key,
  share,
  limits,
}: {
  key: string;
  share: number;
  limits: ShareLimits;
}): number | null {
  if (key === "ArrowLeft") {
    return clampShare({ share: share + SPLIT_SHARE.step, limits });
  }
  if (key === "ArrowRight") {
    return clampShare({ share: share - SPLIT_SHARE.step, limits });
  }
  if (key === "Home") {
    return limits.min;
  }
  if (key === "End") {
    return limits.max;
  }

  return null;
}

/** The share a pane `paneWidthPx` wide takes of `roomPx`, kept within `limits`. */
export function shareOfPaneWidth({
  paneWidthPx,
  roomPx,
  limits,
}: {
  paneWidthPx: number;
  roomPx: number;
  limits: ShareLimits;
}): number {
  if (roomPx <= 0) {
    return clampShare({ share: SPLIT_SHARE.initial, limits });
  }

  return clampShare({ share: (paneWidthPx / roomPx) * 100, limits });
}

/**
 * The share a click on the divider steps to: a click on its left half widens the pane, as Left
 * does, and one on its right half narrows it, as Right does.
 */
export function shareAfterClick({
  clientX,
  middleX,
  share,
  limits,
}: {
  clientX: number;
  middleX: number;
  share: number;
  limits: ShareLimits;
}): number {
  const key = clientX < middleX ? "ArrowLeft" : "ArrowRight";

  return shareAfterKey({ key, share, limits }) ?? share;
}

/** Whether the divider has room to move the pane at all within `limits`. */
export function canMoveShare(limits: ShareLimits): boolean {
  return limits.max > limits.min;
}

/** What the divider says its value is: the pane's share, rounded. */
export function dividerValueText(share: number): string {
  return `Game panel ${Math.round(share)}%`;
}

/** A share as the divider says it and the device keeps it: to a tenth of a point. */
export function roundShare(share: number): number {
  return Math.round(share * 10) / 10;
}

/** A share kept on the device, or null where none is kept or it is not a share 30 to 70. */
export function parseStoredShare(value: string | null): number | null {
  if (value === null || value.trim() === "") {
    return null;
  }
  const share = Number(value);
  if (
    !Number.isFinite(share) ||
    share < SPLIT_SHARE.min ||
    share > SPLIT_SHARE.max
  ) {
    return null;
  }

  return share;
}

/** The share a `Cookie` header or `document.cookie` holds, or null where it holds none. */
export function parseSplitCookie(cookies: string): number | null {
  for (const pair of cookies.split(";")) {
    const separator = pair.indexOf("=");
    if (
      separator !== -1 &&
      pair.slice(0, separator).trim() === SPLIT_COOKIE.name
    ) {
      return parseStoredShare(pair.slice(separator + 1).trim());
    }
  }

  return null;
}

/** The `document.cookie` assignment that keeps `share` for a year, on every path of the site. */
export function splitCookieOf(share: number): string {
  return `${SPLIT_COOKIE.name}=${roundShare(share)}; Path=/; Max-Age=${SPLIT_COOKIE.maxAgeSeconds}; SameSite=Lax`;
}

/**
 * The style rule the server streams for a share the cookie holds: the property the split's
 * stylesheet sizes the pane from, on the page's root, where the split inherits it.
 */
export function splitShareRule(share: number): string {
  return `:root{--split-share:${roundShare(share)}}`;
}

/** The split's style: the share the stylesheet sizes the pane from. */
export function splitStyle(
  share: number
): CSSProperties & Record<"--split-share", string> {
  return { "--split-share": String(roundShare(share)) };
}

/**
 * The id of a game's title in the collection's pane, which labels the pane. It names the game, so
 * a pane the router keeps hidden for another game never lends its title.
 */
export function gameTitleId(bggId: number): string {
  return `game-title-${bggId}`;
}

/**
 * The window's scroll that puts an entry in the middle of what shows under a bar covering the top
 * `coveredTop` pixels, its own top first where it is taller than that. It is kept from 0 to where the split's end meets
 * the window's foot, so the pane that sticks to the window's top never scrolls above it. Boxes are
 * as `getBoundingClientRect` gives them, at the scroll `scrollY`; with no split, only from 0.
 */
export function centredScrollTop({
  scrollY,
  viewportHeight,
  coveredTop,
  entryTop,
  entryHeight,
  splitBottom,
}: {
  scrollY: number;
  viewportHeight: number;
  coveredTop: number;
  entryTop: number;
  entryHeight: number;
  splitBottom: number | null;
}): number {
  const spare = viewportHeight - coveredTop - entryHeight;
  const centred = scrollY + entryTop - coveredTop - Math.max(0, spare / 2);
  if (splitBottom === null) {
    return Math.max(0, centred);
  }
  const lowest = Math.max(0, scrollY + splitBottom - viewportHeight);

  return Math.min(lowest, Math.max(0, centred));
}

/** Why a game could not be loaded, in the pane and in the status line. */
export const FAILURE_TEXTS: Record<NavigationFailureReason, string> = {
  offline: "You are offline. Collections and games need a connection.",
  failed: "Meeplewall did not answer.",
};

/**
 * The split's status line: the game on its way by `name`, why it could not be loaded, or that it
 * is tried again; empty with none on its way.
 */
export function describeLoading({
  name,
  failure,
}: {
  name: string | null;
  failure: NavigationFailure | null;
}): string {
  if (failure?.isRetrying === true) {
    return RETRYING_TEXT;
  }
  if (failure !== null) {
    return `${PANE_ERROR_TITLE}. ${FAILURE_TEXTS[failure.reason]}`;
  }

  return name === null ? "" : `Loading ${name}\u2026`;
}
