import type { CollectionShelf } from "@meeplewall/db/shelves";
import { cardTokensFor } from "@/components/GameBoxViewer/GameBoxViewer.data";
import type { CardTokens } from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionBadge } from "@/lib/collection/collection-badges";
import type {
  CollectionBox,
  CollectionFront,
} from "@/lib/collection/collection-box";
import type { CollectionEntry } from "@/lib/collection/collection-state";
import type { CollectionCard } from "@/lib/collection/collections";
import { chosenShelfOf, shelfLabel } from "@/lib/collection/shelves";
import { PLACEHOLDER_COVER_PATH } from "@/lib/game/game-view";
import { SPINE_PX_PER_MM } from "./CollectionViews.constants";
import type {
  EntryRoom,
  FrontImage,
  SpinePanelPlacement,
  ViewScale,
} from "./CollectionViews.types";

const SHELF_ALTERNATIVES = new Intl.ListFormat("en", {
  style: "long",
  type: "disjunction",
});

const PLURALS = new Intl.PluralRules("en");

/** A ratio written into CSS, short enough to read, exact enough not to move a pixel. */
function cssNumber(value: number): string {
  return String(Math.round(value * 10_000) / 10_000);
}

/**
 * The scale every box of a view is drawn at: the widest front and the longest front side of the
 * collection's base games. A collection with no box measures against 1 mm, which no view draws.
 */
export function viewScaleOf(items: readonly CollectionCard[]): ViewScale {
  let widestFrontMm = 0;
  let longestFrontSideMm = 0;
  for (const item of items) {
    if (!item.isExpansion) {
      widestFrontMm = Math.max(widestFrontMm, item.box.frontWidthMm);
      longestFrontSideMm = Math.max(
        longestFrontSideMm,
        item.box.frontWidthMm,
        item.box.frontHeightMm
      );
    }
  }

  return {
    widestFrontMm: widestFrontMm === 0 ? 1 : widestFrontMm,
    longestFrontSideMm: longestFrontSideMm === 0 ? 1 : longestFrontSideMm,
  };
}

/** The colours of a game's title card and spine in the views. */
export function entryTokensOf({
  card,
  shelves,
}: {
  card: Pick<CollectionCard, "flags">;
  shelves: readonly CollectionShelf[];
}): CardTokens {
  return cardTokensFor(chosenShelfOf({ card, shelves }));
}

/**
 * The line a context entry shows in place of its shelf badges: `Not on Owned`, `Not on Owned or
 * Wishlist`.
 */
export function contextLineOf(shelves: readonly CollectionShelf[]): string {
  return `Not on ${SHELF_ALTERNATIVES.format(shelves.map(shelfLabel))}`;
}

/** A game's shelf badges alone, without the owner's rating. */
export function shelfBadgesOf(
  badges: readonly CollectionBadge[]
): CollectionBadge[] {
  return badges.filter((badge) => badge.kind !== "rating");
}

/**
 * The shelf badges an expansion shows on its line: none where they read the same as its base
 * game's own, a wishlist's priority included, since a pill repeated down the list says nothing new. Under a context
 * entry, which shows no shelf badges, it always shows its own.
 */
export function expansionBadgesOf({
  expansion,
  entry,
}: {
  expansion: Pick<CollectionCard, "badges">;
  entry: Pick<CollectionEntry<CollectionCard>, "record" | "isContext">;
}): CollectionBadge[] {
  const own = shelfBadgesOf(expansion.badges);
  const shown = new Set(
    shelfBadgesOf(entryBadgesOf(entry)).map((badge) => badge.label)
  );
  const isSame =
    own.length === shown.size && own.every((badge) => shown.has(badge.label));

  return isSame ? [] : own;
}

/**
 * The badges an entry shows: all of them for a game on a chosen shelf; for a context entry only
 * the rating, since its line says which shelves it is not on in place of its shelf badges.
 */
export function entryBadgesOf(
  entry: Pick<CollectionEntry<CollectionCard>, "record" | "isContext">
): CollectionBadge[] {
  if (!entry.isContext) {
    return entry.record.badges;
  }

  return entry.record.badges.filter((badge) => badge.kind === "rating");
}

/** Counts as people read them, runs joined: `4`, `3–4`, `2, 4–6`. */
function formatPlayerCounts(counts: readonly number[]): string {
  const runs: { from: number; to: number }[] = [];
  for (const count of counts.toSorted((first, second) => first - second)) {
    const last = runs.at(-1);
    if (last !== undefined && count <= last.to + 1) {
      last.to = count;
    } else {
      runs.push({ from: count, to: count });
    }
  }

  return runs
    .map(({ from, to }) => (from === to ? String(from) : `${from}–${to}`))
    .join(", ");
}

/** `1 player`, `2–4 players`, or null when BGG gives neither end. */
function describePlayers({
  minPlayers,
  maxPlayers,
}: Pick<CollectionCard, "minPlayers" | "maxPlayers">): string | null {
  const ends = [minPlayers, maxPlayers].filter((end) => end !== null);
  if (ends.length === 0) {
    return null;
  }
  const from = Math.min(...ends);
  const to = Math.max(...ends);
  if (from === to) {
    return PLURALS.select(to) === "one" ? `${to} player` : `${to} players`;
  }

  return `${from}–${to} players`;
}

/**
 * What the column and the grid say of how a game plays: `3–4 players`, `Optimal 4`,
 * `Weight 2.3`, leaving out what BGG does not know.
 */
export function playFactsOf(
  card: Pick<
    CollectionCard,
    "minPlayers" | "maxPlayers" | "bestPlayerCounts" | "weight"
  >
): string[] {
  const { bestPlayerCounts, weight } = card;
  const players = describePlayers(card);
  const optimal =
    bestPlayerCounts === null || bestPlayerCounts.length === 0
      ? null
      : `Optimal ${formatPlayerCounts(bestPlayerCounts)}`;

  return [
    players,
    optimal,
    weight === null ? null : `Weight ${weight.toFixed(1)}`,
  ].filter((fact) => fact !== null);
}

/**
 * The image a front shows, or null for the title card. A cover still pending once the wait is
 * over shows the title card too, as the game page settles on it.
 */
export function frontImageOf({
  front,
  hasWaitEnded,
}: {
  front: CollectionFront;
  hasWaitEnded: boolean;
}): FrontImage | null {
  if (front.kind === "cover") {
    return { src: front.url, srcSet: front.srcSet };
  }
  if (front.kind === "pending") {
    if (hasWaitEnded) {
      return null;
    }

    return { src: PLACEHOLDER_COVER_PATH, srcSet: undefined };
  }
  if (front.kind === "card") {
    return null;
  }

  const unknownFront: never = front;
  throw new Error(`Unknown front: ${String(unknownFront)}`);
}

/** A front's proportions as CSS, width over height. */
function aspectOf(box: CollectionBox): string {
  return `${cssNumber(box.frontWidthMm)} / ${cssNumber(box.frontHeightMm)}`;
}

/**
 * A box's front in the column: its share of the column's slot as the widest front of the
 * collection fills it, at its own proportions.
 */
export function columnFrontSize({
  box,
  scale,
}: {
  box: CollectionBox;
  scale: ViewScale;
}): { width: string; aspectRatio: string } {
  const share = box.frontWidthMm / scale.widestFrontMm;

  return {
    width: `calc(var(--column-box-inline-size) * ${cssNumber(share)})`,
    aspectRatio: aspectOf(box),
  };
}

/**
 * What the stylesheet guesses an undrawn column entry's height from: its box's height over the
 * column's slot width, and its lines of expansions.
 */
export function columnEntryRoom({
  box,
  scale,
  expansionCount,
}: {
  box: CollectionBox;
  scale: ViewScale;
  expansionCount: number;
}): EntryRoom {
  return {
    "--entry-box-share": cssNumber(box.frontHeightMm / scale.widestFrontMm),
    "--entry-expansions": expansionCount,
  };
}

/**
 * A box's front in a grid cell, a square size container: its share of the cell as the longest
 * front side of the collection fills it, at its own proportions.
 */
export function gridFrontSize({
  box,
  scale,
}: {
  box: CollectionBox;
  scale: ViewScale;
}): { width: string; aspectRatio: string } {
  const share = box.frontWidthMm / scale.longestFrontSideMm;

  return {
    width: `${cssNumber(share * 100)}cqi`,
    aspectRatio: aspectOf(box),
  };
}

/**
 * A box in the spine view, spine out at 1 px for every 0.5 mm: its shortest side wide and its
 * longest side tall. The height follows the width through the ratio, so where the stylesheet caps
 * the width at the list's, a thick box keeps its shape on a phone.
 */
export function spineSizeOf(box: CollectionBox): {
  width: string;
  aspectRatio: string;
} {
  return {
    width: `${cssNumber(box.spineWidthMm * SPINE_PX_PER_MM)}px`,
    aspectRatio: `${cssNumber(box.spineWidthMm)} / ${cssNumber(box.spineHeightMm)}`,
  };
}

/**
 * What a spine's link says of the shelves the game is on, which its colour shows: `Owned,
 * Wishlist`. Empty for a context entry, whose line says which shelves it is not on.
 */
export function spineShelfTextOf(
  entry: Pick<CollectionEntry<CollectionCard>, "record" | "isContext">
): string {
  return shelfBadgesOf(entryBadgesOf(entry))
    .map((badge) => badge.label)
    .join(", ");
}

/** What the spine's expansion count button is called: `2 expansions of CATAN`. */
export function expansionCountLabel({
  count,
  name,
}: {
  count: number;
  name: string;
}): string {
  const noun = PLURALS.select(count) === "one" ? "expansion" : "expansions";

  return `${count} ${noun} of ${name}`;
}

/** Where a spine's list opens before it is measured: from the spine's start edge. */
export const START_PLACEMENT: SpinePanelPlacement = {
  side: "start",
  roomPx: null,
};

/** The edges of a laid-out box, in pixels from the viewport's left. */
interface InlineBox {
  left: number;
  right: number;
  width: number;
}

/**
 * Where a spine's list opens so it stays inside the list of spines: toward the row's far side,
 * from the spine's start edge in the row's start half and from its end edge in the end half, as
 * wide as the room the list leaves that way. Read in the reading direction, so a right-to-left
 * page mirrors it. A list not laid out yet opens from the start edge, unmeasured.
 */
export function panelPlacementOf({
  entry,
  list,
  isRightToLeft,
}: {
  entry: InlineBox;
  list: InlineBox;
  isRightToLeft: boolean;
}): SpinePanelPlacement {
  if (list.width === 0) {
    return START_PLACEMENT;
  }
  const fromStart = isRightToLeft
    ? list.right - entry.right
    : entry.left - list.left;
  const entryCentre = fromStart + entry.width / 2;
  if (entryCentre <= list.width / 2) {
    return { side: "start", roomPx: list.width - fromStart };
  }

  return { side: "end", roomPx: fromStart + entry.width };
}

/**
 * The first of `count` indexes that `isPast` holds for, or `count` where it holds for none. It must
 * hold for every index after the first it holds for, so only a few are asked.
 */
export function firstIndexWhere({
  count,
  isPast,
}: {
  count: number;
  isPast: (index: number) => boolean;
}): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (isPast(middle)) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  return low;
}
