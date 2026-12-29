import type { FacingFace, TurnRoom } from "./wallPose.js";

/** The wall camera's vertical field of view, narrow so a box keeps its flat front's proportions. */
export const WALL_FOV_DEGREES = 20;

/** How far the canvas reaches past the window above and below, as a share of the window's height. */
const CANVAS_OVERSCAN = 0.25;
/** The most it reaches past either edge, in pixels, so a tall window's canvas stays affordable. */
const MAX_CANVAS_OVERSCAN = 240;

/** The part of the page the canvas covers, in CSS pixels from the page's top. */
export interface CanvasBand {
  top: number;
  height: number;
}

/**
 * The part of the page the canvas covers: the window and some of the page above
 * and below it, so the page can scroll a little before anything undrawn shows.
 * The band stays where it is while the window is well inside it, so a scroll
 * moves the canvas with the page and not on its own, and never reaches past the
 * page, which would make it taller. Its edges are whole pixels of the page, so
 * its pixels meet the screen's as the page's do.
 */
export function canvasBand({
  windowTop,
  windowHeight,
  pageHeight,
  current,
}: {
  /** How far the page is scrolled. */
  windowTop: number;
  windowHeight: number;
  pageHeight: number;
  current: CanvasBand | null;
}): CanvasBand {
  const overscan = Math.min(
    windowHeight * CANVAS_OVERSCAN,
    MAX_CANVAS_OVERSCAN
  );
  const page = Math.floor(Math.max(pageHeight, windowHeight));
  const height = Math.min(Math.round(windowHeight + 2 * overscan), page);
  const lowest = page - height;
  if (current?.height === height && current.top <= lowest) {
    const above = windowTop - current.top;
    const below = current.top + height - (windowTop + windowHeight);
    const coversAbove = current.top === 0 || above >= overscan / 2;
    const coversBelow = current.top === lowest || below >= overscan / 2;
    if (coversAbove && coversBelow) return current;
  }

  const top = Math.min(Math.max(Math.round(windowTop - overscan), 0), lowest);
  return { top, height };
}

/** A rectangle in CSS pixels from the canvas's top left. */
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A rectangle in CSS pixels from the canvas's bottom left, as WebGL's viewport and scissor take it. */
export interface GlRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where one box draws on the wall's canvas, and where its camera stands. */
export interface SlotFrame {
  /** The slot grown by the turning room, which the camera's view fills; it may run off the canvas. */
  viewport: GlRect;
  /** The part of the viewport on the canvas, the only pixels the box may touch. */
  scissor: GlRect;
  /** The camera's distance from the package's centre along +z. */
  cameraZ: number;
  /** The viewport's width over its height. */
  aspect: number;
}

/**
 * Frames one box over its slot: the slot grown by the room it may turn into
 * (`turnRoom`, shares of the slot's width and height on each side), the
 * part of that on the canvas, and the camera distance at which the face the box
 * shows fills the slot exactly. Null when the slot is empty or entirely off the
 * canvas, so the box is not drawn.
 */
export function frameSlot({
  slot,
  canvas,
  face,
  room,
}: {
  slot: ScreenRect;
  canvas: { width: number; height: number };
  face: FacingFace;
  room: TurnRoom;
}): SlotFrame | null {
  if (slot.width <= 0 || slot.height <= 0) return null;
  if (face.width <= 0 || face.height <= 0) return null;

  const marginX = room.x * slot.width;
  const marginY = room.y * slot.height;
  const left = slot.left - marginX;
  const top = slot.top - marginY;
  const width = slot.width + 2 * marginX;
  const height = slot.height + 2 * marginY;
  const viewport: GlRect = {
    x: left,
    y: canvas.height - (top + height),
    width,
    height,
  };

  const scissorLeft = Math.max(0, left);
  const scissorRight = Math.min(canvas.width, left + width);
  const scissorBottom = Math.max(0, viewport.y);
  const scissorTop = Math.min(canvas.height, viewport.y + height);
  if (scissorRight <= scissorLeft || scissorTop <= scissorBottom) return null;

  // Pixels per world unit at which the face fills the slot; the slot was drawn at
  // the face's own proportions, so either side gives about the same scale.
  const scale = Math.min(slot.width / face.width, slot.height / face.height);
  const visibleHeight = height / scale;
  const halfFov = (WALL_FOV_DEGREES * Math.PI) / 360;
  const distance = visibleHeight / (2 * Math.tan(halfFov));

  return {
    viewport,
    scissor: {
      x: scissorLeft,
      y: scissorBottom,
      width: scissorRight - scissorLeft,
      height: scissorTop - scissorBottom,
    },
    cameraZ: face.halfDepth + distance,
    aspect: width / height,
  };
}

/**
 * Where the middle of a slot, given in the window's pixels, sits on a screen `screenHeight` tall: -1 at the top edge,
 * 0 in the middle and 1 at the bottom edge.
 */
export function screenOffsetOf({
  slot,
  screenHeight,
}: {
  slot: ScreenRect;
  screenHeight: number;
}): number {
  if (screenHeight <= 0) return 0;

  const middle = slot.top + slot.height / 2;
  return (middle - screenHeight / 2) / (screenHeight / 2);
}
