import {
  Matrix4,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import type { ViewKey } from "../types.js";
import { EASE } from "./easing.js";
import {
  isResumeDue,
  MAX_DISTANCE,
  MIN_DISTANCE,
  positionOf,
  RESUME_DELAY_MS,
  RETURN_DURATION_MS,
  STEP_DURATION_MS,
  stepView,
  swingYaw,
  TILT_LIMIT,
  type ViewAngles,
  viewOf,
} from "./motionMath.js";

/** The part of the trackball the motion drives. */
export interface MotionControls {
  /** One step of its own movement covering `deltaMs`, the drift after a drag included. */
  advance(deltaMs: number): void;
  /** Drops the drift a drag left behind, so a step lands where it was aimed. */
  stopMomentum(): void;
}

/**
 * A camera and turntable move eased from one state to another. The camera looks
 * at the box throughout, so its orientation and its distance place it.
 */
interface Tween {
  fromOrientation: Quaternion;
  toOrientation: Quaternion;
  fromDistance: number;
  toView: ViewAngles;
  fromYaw: number;
  toYaw: number;
  start: number;
  duration: number;
  /** Starts the swing from its centre when the tween ends. */
  thenSwing: boolean;
  /** The `now` of the last frame that drew it, or null before its first. */
  drawnAt: number | null;
  /**
   * How far into it, in ms, the pose a cancelled touch paused it at was, or
   * null for a tween running on its own clock. The next frame sets `start` so
   * it moves on from there by that frame's time.
   */
  resumeFrom: number | null;
}

/** What the motion was doing when a gesture's first pointer went down. */
interface BeforeGesture {
  swinging: boolean;
  /** The tween the press paused, holding the pose last drawn in `resumeFrom`. */
  tween: Tween | null;
  lastInteractionEnd: number | null;
}

const WORLD_UP = new Vector3(0, 1, 0);
const ORIGIN = new Vector3(0, 0, 0);
/** Squared world units under which a camera counts as not having moved between frames. */
const STILL_EPSILON = 1e-10;

/**
 * Everything that moves the box: the swing on the turntable, and the camera
 * under the trackball, keyboard steps and the ease back to the default view.
 * Interaction stops the swing; it comes back `RESUME_DELAY_MS` after the last
 * one ends. Under reduced motion nothing moves by itself and steps are instant.
 */
export class BoxMotion {
  readonly #camera: PerspectiveCamera;
  readonly #turntable: Object3D;
  readonly #controls: MotionControls | null;
  readonly #defaultView: ViewAngles;
  readonly #restYaw: number;
  readonly #autoSwing: boolean;
  readonly #requestWake: (delayMs: number) => void;
  readonly #heldPointers = new Set<number>();
  readonly #lastPosition = new Vector3();
  readonly #lastUp = new Vector3();
  readonly #orientation = new Quaternion();
  #reducedMotion: boolean;
  #swinging: boolean;
  #swingElapsed = 0;
  #lastInteractionEnd: number | null = null;
  #tween: Tween | null = null;
  #beforeGesture: BeforeGesture | null = null;

  constructor({
    camera,
    turntable,
    controls,
    restYaw,
    autoSwing,
    reducedMotion,
    requestWake,
  }: {
    /**
     * Already at the default view, looking at the origin with world up. Its
     * distance is held to `MIN_DISTANCE` to `MAX_DISTANCE`, as the trackball holds it.
     */
    camera: PerspectiveCamera;
    turntable: Object3D;
    controls: MotionControls | null;
    /** The turntable yaw at rest and at the centre of the swing. */
    restYaw: number;
    /** Whether the box swings by itself when motion is allowed. */
    autoSwing: boolean;
    reducedMotion: boolean;
    /** Asks for a frame after `delayMs`, for a swing that is due while the loop sleeps. */
    requestWake: (delayMs: number) => void;
  }) {
    this.#camera = camera;
    this.#turntable = turntable;
    this.#controls = controls;
    this.#defaultView = withinReach(viewOf(camera.position));
    this.#restYaw = restYaw;
    this.#autoSwing = autoSwing;
    this.#reducedMotion = reducedMotion;
    this.#requestWake = requestWake;
    this.#swinging = this.#swingAllowed;
    turntable.rotation.y = restYaw;
    this.#remember();
  }

  get swinging(): boolean {
    return this.#swinging;
  }

  /**
   * Starts the swing over from its centre, the front facing the camera, coming up from still as
   * a box that has just appeared does: for a box shown in one step after something covered it.
   * A swing stopped by an interaction or reduced motion stays as it is.
   */
  restartSwing(): void {
    if (!this.#swinging) return;

    this.#swingElapsed = 0;
    this.#turntable.rotation.y = this.#restYaw;
  }

  /** A pointer pressed on the box: it stops the swing and any ease. */
  pointerDown({ pointerId }: { pointerId: number }): void {
    if (this.#heldPointers.size === 0) {
      const tween = this.#tween;
      this.#beforeGesture = {
        swinging: this.#swinging,
        tween: tween ? { ...tween, resumeFrom: pausedElapsed(tween) } : null,
        lastInteractionEnd: this.#lastInteractionEnd,
      };
    }
    this.#heldPointers.add(pointerId);
    this.#interrupt();
  }

  /**
   * A pointer released or cancelled. The last one ends the interaction. Returns
   * whether it was a pointer pressed on the box, so a release anywhere else on
   * the page changes nothing and needs no frame.
   */
  pointerUp({ pointerId, now }: { pointerId: number; now: number }): boolean {
    if (!this.#heldPointers.delete(pointerId)) return false;
    // A lifted pointer makes the gesture an interaction, so a later cancel of
    // its last pointer no longer undoes it.
    this.#beforeGesture = null;
    if (this.#heldPointers.size === 0) this.#endInteraction(now);
    return true;
  }

  /**
   * A touch the browser cancelled to scroll the page. When it is the last
   * pointer held and none of the gesture's pointers was lifted, the gesture
   * counts as no interaction: the swing, an ease and a pending resume carry on
   * as they were when its first pointer went down. An ease resumes from the
   * pose the last frame before the press drew, moving on from it with the next
   * frame, so neither the time the touch was held nor the gap between that
   * frame and the press is skipped.
   * Returns whether it was a pointer pressed on the box, as `pointerUp` does.
   */
  pointerCancel({
    pointerId,
    now,
  }: {
    pointerId: number;
    now: number;
  }): boolean {
    if (!this.#heldPointers.delete(pointerId)) return false;
    if (this.#heldPointers.size > 0) return true;

    const before = this.#beforeGesture;
    this.#beforeGesture = null;
    if (!before) {
      this.#endInteraction(now);
      return true;
    }

    this.#swinging = before.swinging && this.#swingAllowed;
    this.#tween = before.tween;
    if (this.#tween && this.#reducedMotion) this.#finishTween();
    this.#lastInteractionEnd = before.lastInteractionEnd;
    this.#resumeWhenIdle(now);
    return true;
  }

  /** A wheel zoom: an interaction that ends as it happens. */
  wheel(now: number): void {
    this.#interrupt();
    this.#endInteraction(now);
  }

  /**
   * A view key: one eased step, instant under reduced motion. Ignored while a
   * pointer is held: the trackball keeps tracking the drag under a step, and its
   * pending move would land in one jump once the step ended.
   */
  key({ action, now }: { action: ViewKey; now: number }): void {
    if (this.#heldPointers.size > 0) return;

    const pending = this.#tween;
    const baseView = pending ? pending.toView : this.#currentView();
    const baseYaw = pending ? pending.toYaw : this.#turntable.rotation.y;
    this.#interrupt();

    const toView =
      action === "reset"
        ? this.#defaultView
        : stepFrom({ view: baseView, action });
    this.#startTween({
      toView,
      toYaw: action === "reset" ? this.#restYaw : baseYaw,
      now,
      duration: STEP_DURATION_MS,
      thenSwing: false,
    });
    this.#endInteraction(now);
  }

  /**
   * Follows a change of the reduced-motion preference. Turned on, a swing snaps
   * to the rest yaw and a running ease lands at once. Turned off, the swing comes
   * back when it would have: at once when no interaction is pending, otherwise
   * once `RESUME_DELAY_MS` has passed since the last one ended.
   */
  setReducedMotion({ reduced, now }: { reduced: boolean; now: number }): void {
    this.#reducedMotion = reduced;
    if (reduced) {
      if (this.#swinging) this.#turntable.rotation.y = this.#restYaw;
      this.#swinging = false;
      if (this.#tween) this.#finishTween();
      return;
    }

    this.#resumeWhenIdle(now);
  }

  /**
   * Moves everything one frame on. `deltaMs` is the time since the last drawn
   * frame, 0 on the first frame after the loop wakes. Returns whether anything
   * is moving or held, so the loop knows the box is not at rest.
   */
  frame({ now, deltaMs }: { now: number; deltaMs: number }): boolean {
    if (this.#swinging) {
      this.#swingElapsed += deltaMs;
      this.#turntable.rotation.y = swingYaw({
        centre: this.#restYaw,
        elapsedMs: this.#swingElapsed,
      });
    } else if (this.#swingAllowed && this.#isResumeDue(now)) {
      this.#lastInteractionEnd = null;
      this.#startReturn(now);
    }

    const tween = this.#tween;
    if (tween) {
      resumeTween({ tween, now, deltaMs });
      this.#applyTween(now);
    } else {
      this.#controls?.advance(deltaMs);
    }

    const moved = this.#remember();
    return (
      this.#swinging ||
      this.#tween !== null ||
      this.#heldPointers.size > 0 ||
      moved
    );
  }

  get #swingAllowed(): boolean {
    return this.#autoSwing && !this.#reducedMotion;
  }

  #isResumeDue(now: number): boolean {
    return isResumeDue({
      now,
      held: this.#heldPointers.size > 0,
      lastInteractionEnd: this.#lastInteractionEnd,
    });
  }

  /**
   * With nothing held or easing and the swing allowed but stopped, brings the
   * swing back: at once when no interaction is pending, otherwise once
   * `RESUME_DELAY_MS` has passed since the last one ended.
   */
  #resumeWhenIdle(now: number): void {
    const idle = this.#heldPointers.size === 0 && this.#tween === null;
    if (!this.#swingAllowed || this.#swinging || !idle) return;

    const lastEnd = this.#lastInteractionEnd;
    if (lastEnd === null || this.#isResumeDue(now)) {
      this.#lastInteractionEnd = null;
      this.#startReturn(now);
      return;
    }
    this.#requestWake(RESUME_DELAY_MS - (now - lastEnd));
  }

  #interrupt(): void {
    this.#swinging = false;
    this.#tween = null;
  }

  #endInteraction(now: number): void {
    this.#lastInteractionEnd = now;
    if (this.#swingAllowed) this.#requestWake(RESUME_DELAY_MS);
  }

  #startReturn(now: number): void {
    this.#startTween({
      toView: this.#defaultView,
      toYaw: this.#restYaw,
      now,
      duration: RETURN_DURATION_MS,
      thenSwing: true,
    });
  }

  #startTween({
    toView,
    toYaw,
    now,
    duration,
    thenSwing,
  }: {
    toView: ViewAngles;
    toYaw: number;
    now: number;
    duration: number;
    thenSwing: boolean;
  }): void {
    this.#controls?.stopMomentum();
    const fromView = this.#currentView();
    this.#tween = {
      fromOrientation: orientationOf({
        view: fromView,
        up: this.#currentUp(),
      }),
      toOrientation: orientationOf({ view: toView, up: WORLD_UP }),
      fromDistance: fromView.distance,
      toView,
      fromYaw: this.#turntable.rotation.y,
      toYaw,
      start: now,
      duration: this.#reducedMotion ? 0 : duration,
      thenSwing,
      drawnAt: null,
      resumeFrom: null,
    };
    // An instant step lands now, so the frame drawn for it already shows it.
    if (this.#reducedMotion) this.#applyTween(now);
  }

  #finishTween(): void {
    const tween = this.#tween;
    if (tween) this.#applyTween(tween.start + tween.duration);
  }

  /**
   * Turns the whole camera, its up included, the shortest way towards the end
   * pose. Easing its angles and its up apart whipped the roll round for a camera
   * dragged over the top. Between two level views at one height the shortest way
   * is a turn about the vertical, so a key's turn stays level.
   */
  #applyTween(now: number): void {
    const tween = this.#tween;
    if (!tween) return;

    tween.drawnAt = now;
    const linear =
      tween.duration <= 0
        ? 1
        : Math.min(1, (now - tween.start) / tween.duration);
    const progress = EASE(linear);
    this.#placeCamera({ tween, progress });
    this.#turntable.rotation.y =
      tween.fromYaw + (tween.toYaw - tween.fromYaw) * progress;

    if (linear < 1) return;

    this.#tween = null;
    if (tween.thenSwing && this.#swingAllowed) {
      this.#swinging = true;
      this.#swingElapsed = 0;
    }
  }

  /** Stands the camera `progress` of the way through `tween`, on the end pose exactly at 1. */
  #placeCamera({ tween, progress }: { tween: Tween; progress: number }): void {
    const { toView } = tween;
    if (progress >= 1) {
      const { x, y, z } = positionOf(toView);
      this.#camera.position.set(x, y, z);
      this.#camera.up.copy(WORLD_UP);
      this.#camera.lookAt(ORIGIN);
      return;
    }

    this.#orientation.slerpQuaternions(
      tween.fromOrientation,
      tween.toOrientation,
      progress
    );
    const distance =
      tween.fromDistance + (toView.distance - tween.fromDistance) * progress;
    this.#camera.position
      .set(0, 0, distance)
      .applyQuaternion(this.#orientation);
    this.#camera.up.copy(WORLD_UP).applyQuaternion(this.#orientation);
    this.#camera.lookAt(ORIGIN);
  }

  /**
   * The camera's view, or the default view for a camera with no usable
   * position (not finite, or at the box's centre), so a tween from it lands.
   */
  #currentView(): ViewAngles {
    const { x, y, z } = this.#camera.position;
    const view = viewOf({ x, y, z });
    const usable =
      Number.isFinite(view.azimuth) &&
      Number.isFinite(view.elevation) &&
      Number.isFinite(view.distance) &&
      view.distance > 0;
    if (!usable) return this.#defaultView;

    return view;
  }

  /** The camera's up as a unit vector, or world up for an up that is not finite or has no length. */
  #currentUp(): Vector3 {
    const up = this.#camera.up.clone();
    const length = up.length();
    if (!Number.isFinite(length) || length === 0) return WORLD_UP.clone();

    return up.divideScalar(length);
  }

  /** Records the camera, and returns whether it moved since the last record. */
  #remember(): boolean {
    const moved =
      this.#lastPosition.distanceToSquared(this.#camera.position) >
        STILL_EPSILON ||
      this.#lastUp.distanceToSquared(this.#camera.up) > STILL_EPSILON;
    this.#lastPosition.copy(this.#camera.position);
    this.#lastUp.copy(this.#camera.up);
    return moved;
  }
}

/** How a camera at `view` with `up` is turned to look at the box's centre. */
function orientationOf({
  view,
  up,
}: {
  view: ViewAngles;
  up: Vector3;
}): Quaternion {
  const { x, y, z } = positionOf(view);
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().lookAt(new Vector3(x, y, z), ORIGIN, up)
  );
}

/**
 * How far into `tween`, in ms, the pose on screen is: the last frame that drew
 * it, not the time of the press that pauses it, since input is handled between
 * frames and on another clock. A tween already paused keeps its paused point.
 */
function pausedElapsed(tween: Tween): number {
  if (tween.resumeFrom !== null) return tween.resumeFrom;
  if (tween.drawnAt === null) return 0;

  return Math.max(0, tween.drawnAt - tween.start);
}

/** Puts a paused tween back on the frame clock, one frame on from its paused pose. */
function resumeTween({
  tween,
  now,
  deltaMs,
}: {
  tween: Tween;
  now: number;
  deltaMs: number;
}): void {
  if (tween.resumeFrom === null) return;

  tween.start = now - tween.resumeFrom - deltaMs;
  tween.resumeFrom = null;
}

/**
 * The view one key step from `view`, started from no further above or below the
 * horizon than `TILT_LIMIT`: a drag can leave the camera at or past a pole, where
 * its azimuth is noise and world up lies along the view, so a step from there
 * would roll the box instead of turning, tilting or zooming it.
 */
function stepFrom({
  view,
  action,
}: {
  view: ViewAngles;
  action: Exclude<ViewKey, "reset">;
}): ViewAngles {
  const elevation = Math.min(Math.max(view.elevation, -TILT_LIMIT), TILT_LIMIT);
  return stepView({ view: { ...view, elevation }, action });
}

/**
 * `view` with its distance inside `MIN_DISTANCE` to `MAX_DISTANCE`, the range the
 * trackball holds the camera to, so easing back to it never ends in a jump.
 */
function withinReach(view: ViewAngles): ViewAngles {
  const distance = Math.min(
    Math.max(view.distance, MIN_DISTANCE),
    MAX_DISTANCE
  );
  return { ...view, distance };
}
