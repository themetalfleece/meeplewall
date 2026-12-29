import type { PackageLayout } from "../model/packageLayout.js";
import type { WallView } from "../types.js";
import { WALL_FOV_DEGREES } from "./wallFraming.js";

/** A package's turn on a wall, in radians, applied roll first, then yaw, then pitch. */
export interface WallPose {
  pitch: number;
  yaw: number;
  roll: number;
}

/** The face a box shows on a wall, in world units: its size and how far it stands in front of the centre. */
export interface FacingFace {
  width: number;
  height: number;
  halfDepth: number;
}

/** The room a box needs on each side of its slot to turn into, as shares of the slot's width and height. */
export interface TurnRoom {
  x: number;
  y: number;
}

/**
 * Room every box keeps whatever its turn, for the perspective that widens a turned
 * box's near edge and for the antialiased edge, as a share of its slot.
 */
export const TURN_ROOM_SLACK = 0.06;

/** How far the column turns its boxes to the side at the middle of the screen, showing a sliver of the spine. */
export const COLUMN_YAW = -0.32;
/** How far the column tilts its boxes back, showing a sliver of the top. */
export const COLUMN_PITCH = 0.1;
/** How much more, or less, a column box turns at the top or the bottom of the screen than at its middle. */
export const COLUMN_DRIFT = 0.22;
/** How far a lifted grid box turns. */
export const GRID_LIFT_YAW = -0.38;
/** How much further than its place on the screen turns it a lifted column box turns. */
export const COLUMN_LIFT_YAW = -0.3;
/** How long a box takes to turn all the way as it is lifted or let down. */
export const LIFT_MS = 385;

/** Turns the +x long edge face, the spine, towards the camera. */
const SPINE_OUT_YAW = -Math.PI / 2;
const STILL: WallPose = { pitch: 0, yaw: 0, roll: 0 };

/** A box or a rectangular tin, which the spine view stands spine out. */
function standsSpineOut(
  layout: PackageLayout
): layout is Extract<PackageLayout, { kind: "box" | "rect-tin" }> {
  return layout.kind === "box" || layout.kind === "rect-tin";
}

/**
 * Whether the spine view stands the package spine out: a box or a rectangular
 * tin. A round tin, a tube, a foil bag and a pouch stand front out.
 */
export function showsSpine({
  view,
  layout,
}: {
  view: WallView;
  layout: PackageLayout;
}): boolean {
  return view === "spine" && standsSpineOut(layout);
}

/** Whether a view turns its boxes by where they sit on the screen, so a scroll turns them. */
export function driftsWithScroll(view: WallView): boolean {
  return view === "column";
}

/**
 * How a box stands on a wall. The column turns it a little to the side and back,
 * by less near the top of the screen and more near the bottom, so the boxes drift
 * as the page scrolls, and further by `lift` (0 to 1) while it is lifted; the grid
 * faces it front, turned by `lift` alone; the spine view stands a box spine out, upright on its short side,
 * so a landscape box is rolled onto its end first. Under reduced motion nothing
 * drifts or lifts: the column keeps its middle turn and a grid box stays front on.
 */
export function wallPose({
  view,
  layout,
  screenOffset,
  lift,
  reducedMotion,
}: {
  view: WallView;
  layout: PackageLayout;
  /**
   * Where the slot's middle sits on the screen: -1 at the top edge, 0 in the
   * middle, 1 at the bottom edge, beyond them off screen.
   */
  screenOffset: number;
  /** How far the box is lifted, 0 to 1. */
  lift: number;
  reducedMotion: boolean;
}): WallPose {
  if (view === "column") {
    if (reducedMotion) return { pitch: COLUMN_PITCH, yaw: COLUMN_YAW, roll: 0 };

    const offset = Math.max(-1, Math.min(1, screenOffset));
    return {
      pitch: COLUMN_PITCH,
      yaw: COLUMN_YAW - COLUMN_DRIFT * offset + COLUMN_LIFT_YAW * lift,
      roll: 0,
    };
  }
  if (view === "grid") {
    if (reducedMotion || lift === 0) return STILL;

    return { pitch: 0, yaw: GRID_LIFT_YAW * lift, roll: 0 };
  }
  if (view === "spine") {
    if (!standsSpineOut(layout)) return STILL;

    const { box } = layout;
    // A landscape box rolls onto its end, so its longest side stands upright and
    // its top face, which then faces +x, turns out with the spine's turn.
    const roll = box.width > box.height ? -Math.PI / 2 : 0;
    return { pitch: 0, yaw: SPINE_OUT_YAW, roll };
  }

  const unknownView: never = view;
  throw new Error(`Unknown wall view: ${String(unknownView)}`);
}

/**
 * The face a package shows on a wall and its distance in front of the package's
 * centre, before any drift or lift: the front, or for a box standing spine out
 * its thinnest side wide and its longest side tall.
 */
export function facingFace({
  view,
  layout,
}: {
  view: WallView;
  layout: PackageLayout;
}): FacingFace {
  if (standsSpineOut(layout)) {
    const { box } = layout;
    if (view !== "spine") {
      return { width: box.width, height: box.height, halfDepth: box.depth / 2 };
    }
    if (box.width > box.height) {
      return { width: box.depth, height: box.width, halfDepth: box.height / 2 };
    }

    return { width: box.depth, height: box.height, halfDepth: box.width / 2 };
  }
  if (layout.kind === "round-tin") {
    const diameter = 2 * layout.radius;
    return { width: diameter, height: diameter, halfDepth: layout.height / 2 };
  }
  if (layout.kind === "tube") {
    return {
      width: 2 * layout.radius,
      height: layout.height,
      halfDepth: layout.radius,
    };
  }
  if (layout.kind === "foil-bag" || layout.kind === "pouch") {
    return {
      width: layout.width,
      height: layout.height,
      halfDepth: layout.puff,
    };
  }

  const unreachable: never = layout;
  throw new Error(`Unhandled package layout: ${String(unreachable)}`);
}

/** The lift after `deltaMs` more of turning towards `lifted`, linear in time. */
export function stepLift({
  lift,
  lifted,
  deltaMs,
}: {
  lift: number;
  lifted: boolean;
  deltaMs: number;
}): number {
  const step = deltaMs / LIFT_MS;
  if (lifted) return Math.min(1, lift + step);

  return Math.max(0, lift - step);
}

/** The largest turn a view gives a box, to the side and back, in radians. */
function largestTurn(view: WallView): { yaw: number; pitch: number } {
  if (view === "column") {
    return {
      yaw: Math.abs(COLUMN_YAW) + COLUMN_DRIFT + Math.abs(COLUMN_LIFT_YAW),
      pitch: Math.abs(COLUMN_PITCH),
    };
  }
  if (view === "grid") return { yaw: Math.abs(GRID_LIFT_YAW), pitch: 0 };
  if (view === "spine") return { yaw: 0, pitch: 0 };

  const unreachable: never = view;
  throw new Error(`Unhandled wall view: ${String(unreachable)}`);
}

/**
 * The most of the way to the camera a corner is taken to stand. Only a front some
 * four times as wide as tall comes nearer, and counting that in full would
 * ask for room without end.
 */
const MAX_NEARNESS = 0.5;

/**
 * Half the height a turned box spans on the face's own plane, as the wall's
 * camera sees it. The pitch comes after the yaw, so it tips up the depth the yaw
 * has already turned towards the camera: half the width's share as well as the
 * depth's. The corner tipped towards the camera then looks larger the nearer it
 * stands. The camera is taken where the bare face fills the view, which is never
 * further than it stands, so the span errs on the large side.
 */
function seenHalfHeight({
  face,
  yaw,
  pitch,
}: {
  face: FacingFace;
  yaw: number;
  pitch: number;
}): number {
  const halfHeight = face.height / 2;
  const turnedDepth =
    (face.width / 2) * Math.sin(yaw) + face.halfDepth * Math.cos(yaw);
  const distance = halfHeight / Math.tan((WALL_FOV_DEGREES * Math.PI) / 360);

  // The near edge's two ends: the one the pitch tips away from the middle, and the other.
  const spans = [-1, 1].map((end) => {
    const offset = Math.abs(
      end * halfHeight * Math.cos(pitch) - turnedDepth * Math.sin(pitch)
    );
    const nearness =
      end * halfHeight * Math.sin(pitch) +
      turnedDepth * Math.cos(pitch) -
      face.halfDepth;

    return (
      (offset * distance) /
      (distance - Math.min(nearness, distance * MAX_NEARNESS))
    );
  });

  return Math.max(...spans);
}

/**
 * The room a box needs around its slot to turn as far as its view turns it: a
 * face `width` wide and `2 * halfDepth` deep turned by `yaw` spans
 * `width / 2 * cos(yaw) + halfDepth * sin(yaw)` either side of its centre, and
 * `seenHalfHeight` above and below it. A near cube at the column's largest turn
 * spans about 0.69 of its width each side.
 */
export function turnRoom({
  view,
  face,
}: {
  view: WallView;
  face: FacingFace;
}): TurnRoom {
  const { yaw, pitch } = largestTurn(view);
  const halfWidth = face.width / 2;
  const halfHeight = face.height / 2;
  const spanX = halfWidth * Math.cos(yaw) + face.halfDepth * Math.sin(yaw);
  const spanY = seenHalfHeight({ face, yaw, pitch });

  return {
    x: Math.max(0, spanX - halfWidth) / face.width + TURN_ROOM_SLACK,
    y: Math.max(0, spanY - halfHeight) / face.height + TURN_ROOM_SLACK,
  };
}
