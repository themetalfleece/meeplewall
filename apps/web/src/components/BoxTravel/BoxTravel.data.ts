import {
  clampShare,
  shareLimitsOf,
} from "@/components/CollectionSplit/CollectionSplit.data";
import {
  FRONT_LONG_SIDE,
  FRONT_MARGIN_PX,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";
import {
  ESTIMATED_PANE_SQUARE_TOP_PX,
  ESTIMATED_SHEET_SQUARE_TOP_PX,
  SHEET_BAR_PX,
  SHEET_COLUMN_GAP_PX,
  SHEET_SIDE_BY_SIDE_MAX_VIEWPORT_PX,
} from "./BoxTravel.constants";
import type { ScreenBox, StageEstimateInput } from "./BoxTravel.types";

/** How much of the window's height the box's square may take in a pane, beside or as a sheet. */
const PANE_SQUARE_SHARE = 0.55;
/** The box's column's part of the phone sheet's content, beside the title, 2 of 5. */
const SHEET_BOX_COLUMN_SHARE = 2 / 5;

/**
 * Where the box's flat front stands in its square, as `FlatBox` lays it out: its long side 60% of
 * the square's width, kept 24 px clear of the square's top and bottom in all, centred.
 */
export function frontInSquare({
  square,
  aspect,
}: {
  square: ScreenBox;
  /** The front's width over its height. */
  aspect: number;
}): ScreenBox {
  const longSide = (square.width * FRONT_LONG_SIDE) / 100;
  const room = square.height - FRONT_MARGIN_PX;
  const size = frontSize({ longSide, room, aspect });

  return {
    left: square.left + (square.width - size.width) / 2,
    top: square.top + (square.height - size.height) / 2,
    width: size.width,
    height: size.height,
  };
}

/**
 * How a still of the whole stage lies over a front of `aspect`, in percent of the front's sides,
 * so the still's box covers the front as the stage's box covers the flat one.
 */
export function pictureOverFront(aspect: number): ScreenBox {
  const side = 1000;
  const front = frontInSquare({
    square: { left: 0, top: 0, width: side, height: side },
    aspect,
  });

  return {
    left: (-front.left / front.width) * 100,
    top: (-front.top / front.height) * 100,
    width: (side / front.width) * 100,
    height: (side / front.height) * 100,
  };
}

function frontSize({
  longSide,
  room,
  aspect,
}: {
  longSide: number;
  room: number;
  aspect: number;
}): { width: number; height: number } {
  if (aspect >= 1) {
    const width = Math.min(longSide, room * aspect);
    return { width, height: width / aspect };
  }

  const height = Math.min(longSide, room);
  return { width: height * aspect, height };
}

/**
 * The transform that takes a copy laid out at `from`, its origin at its top left, onto `to`: a
 * translation and a scale on each axis, so it moves on the compositor alone.
 */
export function transformBetween({
  from,
  to,
}: {
  from: ScreenBox;
  to: ScreenBox;
}): string {
  const scaleX = from.width === 0 ? 1 : to.width / from.width;
  const scaleY = from.height === 0 ? 1 : to.height / from.height;

  return `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scaleX}, ${scaleY})`;
}

/** Whether any of `box` shows in a window of the given size, and it has a size at all. */
export function isOnScreen({
  box,
  viewportWidth,
  viewportHeight,
}: {
  box: ScreenBox;
  viewportWidth: number;
  viewportHeight: number;
}): boolean {
  return (
    box.width > 0 &&
    box.height > 0 &&
    box.left < viewportWidth &&
    box.top < viewportHeight &&
    box.left + box.width > 0 &&
    box.top + box.height > 0
  );
}

/**
 * The vertical translation a computed `transform` holds: its matrix's last row, or 0 for none or
 * a value it cannot read.
 */
export function translateYOf(transform: string): number {
  const values = /^matrix(3d)?\((.*)\)$/.exec(transform.trim());
  if (values === null) {
    return 0;
  }
  const parts = (values[2] ?? "").split(",").map((part) => Number(part));
  const index = values[1] === undefined ? 5 : 13;

  return parts[index] ?? 0;
}

/** Whether two boxes stand in the same place at the same size, to within a pixel. */
export function isSameBox({
  first,
  second,
}: {
  first: ScreenBox;
  second: ScreenBox;
}): boolean {
  return (
    Math.abs(first.left - second.left) < 1 &&
    Math.abs(first.top - second.top) < 1 &&
    Math.abs(first.width - second.width) < 1 &&
    Math.abs(first.height - second.height) < 1
  );
}

/**
 * Where the box's square will stand once a game first opens and before anything of its pane is on
 * the page, from the layout's own rules: in the sheet, under its handle bar at the height it
 * settles at, in the box's column; beside the collection, at the top of the pane's share of the
 * split's room. The square's top under the nav is a guess, which the travel corrects once the
 * square is on the page.
 */
export function estimatedSquare(input: StageEstimateInput): ScreenBox {
  const { viewportHeight, sheetPercent, split } = input;
  if (sheetPercent !== null || split === null) {
    const percent = sheetPercent ?? 100;
    const sheetTop = viewportHeight * (1 - percent / 100);
    const width = sheetSquareWidth(input);
    return {
      left: input.pagePaddingPx,
      top: sheetTop + SHEET_BAR_PX + ESTIMATED_SHEET_SQUARE_TOP_PX,
      width,
      height: width,
    };
  }

  const share = clampShare({
    share: split.share,
    limits: shareLimitsOf(split.roomPx),
  });
  const paneWidth = (split.roomPx * share) / 100;
  const contentWidth = paneWidth - split.panePaddingPx - split.paneEndPaddingPx;
  const width = Math.min(contentWidth, viewportHeight * PANE_SQUARE_SHARE);
  return {
    left: split.right - paneWidth + split.panePaddingPx,
    top: Math.max(0, split.top) + ESTIMATED_PANE_SQUARE_TOP_PX,
    width,
    height: width,
  };
}

/** The square's width in the sheet, as `GameDetail` lays the box out there. */
function sheetSquareWidth({
  viewportWidth,
  viewportHeight,
  pagePaddingPx,
}: StageEstimateInput): number {
  const contentWidth = viewportWidth - 2 * pagePaddingPx;
  if (viewportWidth > SHEET_SIDE_BY_SIDE_MAX_VIEWPORT_PX) {
    return Math.min(contentWidth, viewportHeight * PANE_SQUARE_SHARE);
  }

  return (contentWidth - SHEET_COLUMN_GAP_PX) * SHEET_BOX_COLUMN_SHARE;
}
