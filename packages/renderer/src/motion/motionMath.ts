import type { CameraPosition, ViewKey } from "../types.js";

/** How far the box swings either side of its front: 60 degrees. */
export const SWING_AMPLITUDE = Math.PI / 3;
/** One full swing, out to one side, across and back. */
export const SWING_PERIOD_MS = 15_400;
/** How long after the last interaction ends the box swings again. */
export const RESUME_DELAY_MS = 5_000;
/** How long the camera takes to ease back to the default view before the swing starts. */
export const RETURN_DURATION_MS = 1_000;
/** How long one keyboard step eases. */
export const STEP_DURATION_MS = 200;
/** One keyboard turn or tilt: 15 degrees. */
export const ANGLE_STEP = Math.PI / 12;
/** How far above or below the horizon a keyboard tilt may take the camera: 60 degrees. */
export const TILT_LIMIT = Math.PI / 3;
/** One keyboard zoom step changes the distance by 15%. */
export const ZOOM_STEP = 0.15;
/** The closest the camera comes to the box, in world units. */
export const MIN_DISTANCE = 3.5;
/** The farthest the camera goes from the box, in world units. */
export const MAX_DISTANCE = 11;

/** How long the swing takes to come up to its full speed, so it starts from still. */
export const SWING_RAMP_MS = 1_000;

/**
 * The turntable yaw at `elapsedMs` into the swing: a sine about `centre`, so it
 * starts at the centre and eases at each end. A sine started at full speed would
 * leave the centre at its fastest, a jump from still, so the sine's own speed
 * comes up from nothing over the first `SWING_RAMP_MS` (`swingPhase`).
 */
export function swingYaw({
  centre,
  elapsedMs,
}: {
  centre: number;
  elapsedMs: number;
}): number {
  return centre + SWING_AMPLITUDE * Math.sin(swingPhase(elapsedMs));
}

/**
 * How far round the swing's sine is at `elapsedMs`, in radians. Its rate grows
 * from 0 to the full swing's along a smoothstep over `SWING_RAMP_MS`, so the box
 * neither jumps to speed nor turns faster than the full swing on the way; after
 * that it runs at the full rate, half the ramp behind a sine that never ramped.
 */
function swingPhase(elapsedMs: number): number {
  const rate = (2 * Math.PI) / SWING_PERIOD_MS;
  if (elapsedMs >= SWING_RAMP_MS) return rate * (elapsedMs - SWING_RAMP_MS / 2);

  const progress = Math.max(0, elapsedMs) / SWING_RAMP_MS;
  // The integral of the smoothstep 3p^2 - 2p^3, from 0 to `progress`.
  return rate * SWING_RAMP_MS * (progress ** 3 - progress ** 4 / 2);
}

/** The turntable yaw that turns the box's front, which faces +z, straight at a camera at `position`. */
export function frontFacingYaw(position: CameraPosition): number {
  return Math.atan2(position.x, position.z);
}

/** Whether the swing is due again: nothing held, and the last interaction ended long enough ago. */
export function isResumeDue({
  now,
  held,
  lastInteractionEnd,
}: {
  now: number;
  held: boolean;
  lastInteractionEnd: number | null;
}): boolean {
  if (held || lastInteractionEnd === null) return false;

  return now - lastInteractionEnd >= RESUME_DELAY_MS;
}

/** A camera position around the box at the origin, as angles and a distance. */
export interface ViewAngles {
  /** Around the vertical axis, 0 on +z and growing towards +x. */
  azimuth: number;
  /** Above the horizon, negative below it. */
  elevation: number;
  distance: number;
}

/** The angles of a camera position around the origin. */
export function viewOf(position: CameraPosition): ViewAngles {
  const distance = Math.hypot(position.x, position.y, position.z);
  if (distance === 0) return { azimuth: 0, elevation: 0, distance: 0 };

  return {
    azimuth: Math.atan2(position.x, position.z),
    elevation: Math.asin(
      clamp({ value: position.y / distance, min: -1, max: 1 })
    ),
    distance,
  };
}

/** The camera position for a set of view angles. */
export function positionOf(view: ViewAngles): CameraPosition {
  const horizontal = view.distance * Math.cos(view.elevation);
  return {
    x: horizontal * Math.sin(view.azimuth),
    y: view.distance * Math.sin(view.elevation),
    z: horizontal * Math.cos(view.azimuth),
  };
}

/**
 * The view action for a key, or null for a key the box leaves alone. A key
 * pressed with Control, Meta or Alt is left to the browser, so its own zoom
 * and shortcuts keep working. Plus is also read from `=`, its unshifted key.
 */
export function viewKeyFor({
  key,
  ctrlKey,
  metaKey,
  altKey,
}: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): ViewKey | null {
  if (ctrlKey || metaKey || altKey) return null;

  if (key === "ArrowLeft") return "turn-left";
  if (key === "ArrowRight") return "turn-right";
  if (key === "ArrowUp") return "tilt-up";
  if (key === "ArrowDown") return "tilt-down";
  if (key === "+" || key === "=") return "zoom-in";
  if (key === "-") return "zoom-out";
  if (key === "Home") return "reset";

  return null;
}

/**
 * The view one key step away. The arrows move the box the way a drag in that
 * direction would: Right turns its front to the right, Up tilts its front up.
 * The camera moves the other way round the box to do it. A tilt stops at
 * `TILT_LIMIT`.
 */
export function stepView({
  view,
  action,
}: {
  view: ViewAngles;
  action: Exclude<ViewKey, "reset">;
}): ViewAngles {
  if (action === "turn-left")
    return { ...view, azimuth: view.azimuth + ANGLE_STEP };
  if (action === "turn-right")
    return { ...view, azimuth: view.azimuth - ANGLE_STEP };
  if (action === "tilt-up")
    return {
      ...view,
      elevation: tiltBy({ elevation: view.elevation, delta: -ANGLE_STEP }),
    };
  if (action === "tilt-down")
    return {
      ...view,
      elevation: tiltBy({ elevation: view.elevation, delta: ANGLE_STEP }),
    };
  if (action === "zoom-in")
    return { ...view, distance: zoomTo(view.distance * (1 - ZOOM_STEP)) };
  if (action === "zoom-out")
    return { ...view, distance: zoomTo(view.distance / (1 - ZOOM_STEP)) };

  const unreachable: never = action;
  throw new Error(`Unhandled view key: ${String(unreachable)}`);
}

function tiltBy({
  elevation,
  delta,
}: {
  elevation: number;
  delta: number;
}): number {
  return clamp({ value: elevation + delta, min: -TILT_LIMIT, max: TILT_LIMIT });
}

function zoomTo(distance: number): number {
  return clamp({ value: distance, min: MIN_DISTANCE, max: MAX_DISTANCE });
}

function clamp({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}): number {
  return Math.min(Math.max(value, min), max);
}
