import {
  SHEET_BOX_PERCENT,
  SHEET_CLOSE_PULL_PX,
  SHEET_FLICK_PX_PER_MS,
  SHEET_HEIGHTS,
  SHEET_RUBBER_BAND,
  SHEET_SETTLE_MIN_MS,
  SHEET_TURN_BACK_PX_PER_MS,
  SHEET_VELOCITY_WINDOW_MS,
} from "./GameSheet.constants";
import type { PointerSample, SheetIndex, SheetSettle } from "./GameSheet.types";

const SHEET_INDEXES: readonly SheetIndex[] = [0, 1, 2];

/** The sheet's height at `index`, in pixels of a window `viewportPx` tall. */
export function sheetHeightPx({
  index,
  viewportPx,
}: {
  index: SheetIndex;
  viewportPx: number;
}): number {
  return (SHEET_HEIGHTS[index] * viewportPx) / 100;
}

/**
 * How much of the sheet shows, in pixels, while a drag that started with `startShownPx` showing has
 * moved the pointer `dragPx` down (up is negative). Past the top height it follows a fifth of the
 * pull, a drag that starts there included, and never past its box, so no gap opens under it.
 */
export function draggedSheetPx({
  startShownPx,
  dragPx,
  viewportPx,
}: {
  startShownPx: number;
  dragPx: number;
  viewportPx: number;
}): number {
  const top = sheetHeightPx({ index: 2, viewportPx });
  const pulledPastTop = Math.max(0, startShownPx - top) / SHEET_RUBBER_BAND;
  const shown = Math.min(startShownPx, top) + pulledPastTop - dragPx;
  if (shown <= top) {
    return Math.max(0, shown);
  }
  const box = (SHEET_BOX_PERCENT * viewportPx) / 100;

  return Math.min(box, top + (shown - top) * SHEET_RUBBER_BAND);
}

/** The translation, in pixels down from its box's top, that shows `shownPx` of the sheet. */
export function sheetOffsetPx({
  shownPx,
  viewportPx,
}: {
  shownPx: number;
  viewportPx: number;
}): number {
  return (SHEET_BOX_PERCENT * viewportPx) / 100 - shownPx;
}

/** How much of the sheet shows with its box translated `offsetPx` down: `sheetOffsetPx` undone. */
export function sheetShownPx({
  offsetPx,
  viewportPx,
}: {
  offsetPx: number;
  viewportPx: number;
}): number {
  return (SHEET_BOX_PERCENT * viewportPx) / 100 - offsetPx;
}

/**
 * The pointer's speed at release, in pixels per millisecond, down positive, from the moves of the
 * last `SHEET_VELOCITY_WINDOW_MS`; 0 with fewer than two.
 */
export function releaseVelocity(samples: readonly PointerSample[]): number {
  const last = samples.at(-1);
  if (last === undefined) {
    return 0;
  }
  const recent = samples.filter(
    (sample) => sample.time >= last.time - SHEET_VELOCITY_WINDOW_MS
  );
  const first = recent[0];
  if (first === undefined || last.time === first.time) {
    return 0;
  }

  return (last.y - first.y) / (last.time - first.time);
}

/**
 * Where a released drag leaves the sheet. A pull more than `SHEET_CLOSE_PULL_PX` below the
 * lowest height closes it, or below where the drag began when that caught the sheet lower still,
 * and so does a pull off the window's foot, unless the pointer was on its way back up. A flick carries it to the next height past where it is, in the
 * flick's direction, the top at most, and closes it from at or below the lowest. Anything slower
 * settles at the nearest height.
 */
export function sheetSettleOf({
  startShownPx,
  shownPx,
  velocity,
  viewportPx,
}: {
  startShownPx: number;
  shownPx: number;
  /** Down positive, in pixels per millisecond. */
  velocity: number;
  viewportPx: number;
}): SheetSettle {
  const heights = SHEET_INDEXES.map((index) => ({
    index,
    px: sheetHeightPx({ index, viewportPx }),
  }));
  const lowest = sheetHeightPx({ index: 0, viewportPx });
  const closesBelow = Math.min(startShownPx, lowest) - SHEET_CLOSE_PULL_PX;
  const isTurningBack = velocity <= -SHEET_TURN_BACK_PX_PER_MS;
  if (!isTurningBack && (shownPx <= 0 || shownPx < closesBelow)) {
    return { kind: "close" };
  }
  if (velocity >= SHEET_FLICK_PX_PER_MS) {
    const below = heights.filter((height) => height.px < shownPx).at(-1);
    if (below === undefined) {
      return { kind: "close" };
    }
    return { kind: "height", index: below.index };
  }
  if (velocity <= -SHEET_FLICK_PX_PER_MS) {
    const above = heights.find((height) => height.px > shownPx);
    return { kind: "height", index: above === undefined ? 2 : above.index };
  }

  return { kind: "height", index: nearestIndex({ heights, shownPx }) };
}

/** The curve's first control point, along its time: the design system's own curve starts there. */
const SETTLE_CURVE_START = 0.2;

/**
 * The transition that takes a released sheet over `distancePx` to where it settles, leaving at the
 * speed the pointer let go of it, or null to leave the sheet to its own, which starts from rest: for
 * a pointer held still or moving away, and under reduced motion, where `settleMs` is 0. It never
 * overshoots. Where the pointer was too fast for the token's time, it takes less.
 */
export function settleTransition({
  towardPxPerMs,
  distancePx,
  settleMs,
}: {
  /** The pointer's speed toward where the sheet settles; negative when it moved away. */
  towardPxPerMs: number;
  distancePx: number;
  settleMs: number;
}): string | null {
  if (towardPxPerMs <= 0 || distancePx <= 0 || settleMs === 0) {
    return null;
  }
  // The curve's slope at its start is its first point's height over its time.
  const slopeRise =
    (SETTLE_CURVE_START * towardPxPerMs * settleMs) / distancePx;
  const rise = Math.min(1, slopeRise);
  const time = Math.max(SHEET_SETTLE_MIN_MS, (settleMs * rise) / slopeRise);

  return `transform ${Math.round(time)}ms cubic-bezier(${SETTLE_CURVE_START}, ${rise.toFixed(3)}, 0, 1)`;
}

function nearestIndex({
  heights,
  shownPx,
}: {
  heights: readonly { index: SheetIndex; px: number }[];
  shownPx: number;
}): SheetIndex {
  let nearest: SheetIndex = 0;
  let distance = Number.POSITIVE_INFINITY;
  for (const height of heights) {
    const away = Math.abs(height.px - shownPx);
    if (away < distance) {
      nearest = height.index;
      distance = away;
    }
  }

  return nearest;
}

/** The height Up or Down steps to from `index`, or null for any other key. */
export function sheetIndexAfterKey({
  key,
  index,
}: {
  key: string;
  index: SheetIndex;
}): SheetIndex | null {
  if (key === "ArrowUp") {
    return higherIndex(index);
  }
  if (key === "ArrowDown") {
    return lowerIndex(index);
  }

  return null;
}

/** The height activating the handle steps to: one up, and from the top back to the lowest. */
export function sheetIndexAfterTap(index: SheetIndex): SheetIndex {
  if (index === 2) {
    return 0;
  }

  return higherIndex(index);
}

function higherIndex(index: SheetIndex): SheetIndex {
  if (index === 0) {
    return 1;
  }

  return 2;
}

function lowerIndex(index: SheetIndex): SheetIndex {
  if (index === 2) {
    return 1;
  }

  return 0;
}

/** What the handle says of the sheet's height, for the handle's description. */
export function sheetHeightText(index: SheetIndex): string {
  return `Game sheet at ${SHEET_HEIGHTS[index]}% of the screen`;
}

/** A CSS time such as `0.32s` or `320ms`, in milliseconds; 0 for anything else. */
export function durationMs(time: string): number {
  const first = time.split(",")[0]?.trim() ?? "";
  if (first.endsWith("ms")) {
    return Number.parseFloat(first) || 0;
  }
  if (first.endsWith("s")) {
    return (Number.parseFloat(first) || 0) * 1000;
  }

  return 0;
}
