import { type Camera, type Vector2, Vector3 } from "three";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";
import type { MotionControls } from "./BoxMotion.js";

/** The frame length three's damping is tuned for: one frame at 60 Hz. */
export const REFERENCE_FRAME_MS = 1_000 / 60;
/** three's `_STATE.NONE`: no drag, touch or key gesture under way. */
const STATE_NONE = -1;
/** three's `_STATE.TOUCH_ZOOM_PAN`: two or more fingers down, zooming by their distance. */
const STATE_TOUCH_ZOOM_PAN = 4;
/**
 * How far, in px from its press, a one-finger touch travels before it may turn
 * the box: past the 25 to 30 px after which Chrome has decided whether a
 * `pan-y` swipe is a page scroll, so a swipe it cancels has turned nothing.
 */
export const TOUCH_TURN_HOLD_PX = 32;
/**
 * How far, in px from its press, a one-finger touch travels before it turns the
 * box whatever its direction. One still uncancelled this far was kept from the
 * page, as a touch that goes sideways first and then steeply up is.
 */
export const TOUCH_TURN_STEEP_HOLD_PX = 64;

/**
 * Trackball controls whose drift follows elapsed time and can be stopped. A drag
 * or a wheel leaves the trackball turning and zooming on, damped update by
 * update; `advance` scales that damping to the time each frame covers, so a
 * drag coasts as far at 120 Hz as at 60 Hz. A key step must start from a camera
 * at rest, or that drift carries on once the step lands and moves the camera off
 * the view it was aimed at. three keeps the drift in fields its types do not
 * declare, so they are declared here; `BoxTrackballControls.test.ts` runs them
 * against the installed three.js, so an upgrade that renames one fails there.
 *
 * A cancelled pointer also ends the gesture. three's own cancel handler only
 * forgets the pointer and leaves its document `pointermove` and `pointerup`
 * listeners attached with the gesture still running, so without this the next
 * touch move anywhere on the page reaches a touch handler with no pointers and
 * throws. A touch gesture whose last pointer is cancelled is the browser taking
 * the swipe for a page scroll, not a turn, so the camera goes back to where the
 * gesture's first press found it, with no drift. A gesture ended by `pointerup`
 * keeps its turn.
 *
 * The browser takes a swipe for a scroll only after its first 25 to 30 px,
 * judging the whole path, and three turned the box by each move before that,
 * so a scroll tilted the box before the cancel snapped it back. A one-finger
 * touch therefore turns nothing until it has travelled `TOUCH_TURN_HOLD_PX`
 * from its press and gone further sideways than up or down, or has travelled
 * `TOUCH_TURN_STEEP_HOLD_PX` in any direction; it then turns from the last move
 * held. A mouse, a pen and a second finger are not held back.
 *
 * three's `connect` also listens on the window for A, S and D, which turn a
 * drag into a turn, a zoom or a pan while held, wherever the key is pressed:
 * holding S in a text field made a drag zoom. The box has its own keys, so
 * `connect` removes those listeners again.
 *
 * three zooms a pinch by the ratio of the fingers' last distance to their new
 * one. Two fingers at one point make that ratio infinite or not a number, and
 * the camera's position with it, so an update whose pinch distances are not
 * both positive and finite skips its zoom (`#update`).
 *
 * three's wheel handler zooms every wheel and keeps it from the page, so a
 * wheel over the box never scrolled the page, even at the zoom limit. Only a
 * wheel with Control or Meta held zooms (`isZoomWheel`); a trackpad pinch
 * arrives as a Control wheel, so it zooms too. A plain wheel is left to scroll
 * the page. The constructor swaps three's bound handler for one that checks
 * first, so three's own `connect`, `disconnect` and `dispose` add and remove
 * the checked one.
 *
 * three measures the element's place on the page only in `handleResize`, which
 * the scene calls when the element changes size. Content loading above it moves
 * it without resizing it, and a drag then turned about an old centre, so each
 * press on the element measures it again before three's own handler reads it.
 */
export class BoxTrackballControls
  extends TrackballControls
  implements MotionControls
{
  declare _lastAngle: number;
  declare _lastRollAngle: number;
  declare _movePrev: Vector2;
  declare _moveCurr: Vector2;
  declare _zoomStart: Vector2;
  declare _zoomEnd: Vector2;
  declare _touchZoomDistanceStart: number;
  declare _touchZoomDistanceEnd: number;
  declare _pointers: PointerEvent[];
  declare _onPointerMove: (event: PointerEvent) => void;
  declare _onPointerUp: (event: PointerEvent) => void;
  declare _onKeyDown: (event: KeyboardEvent) => void;
  declare _onKeyUp: (event: KeyboardEvent) => void;
  declare _onMouseWheel: (event: Event) => void;
  declare state: number;
  declare keyState: number;

  readonly #cancelTarget: HTMLElement | SVGElement | null;
  readonly #measureTarget: Document | null;
  /** The camera's position and up when the current gesture's first pointer went down. */
  readonly #gestureStartPosition = new Vector3();
  readonly #gestureStartUp = new Vector3();
  /** Whether a gesture is under way, from its first press to its last release or cancel. */
  #gestureOpen = false;
  /** The pointers pressed on the box in the current gesture and not yet released or cancelled. */
  readonly #gesturePointers = new Set<number>();
  /** Whether a pointer of the current gesture was lifted, so the gesture was a real turn. */
  #gestureLifted = false;
  /** Whether a one-finger touch is held back from turning until the browser has kept it from the page. */
  #touchHeld = false;
  /** Where that touch went down, in client px. */
  #touchStartX = 0;
  #touchStartY = 0;

  constructor(
    camera: Camera,
    domElement: HTMLElement | SVGElement | null = null
  ) {
    super(camera, domElement);
    const zoom = this._onMouseWheel;
    domElement?.removeEventListener("wheel", this._onMouseWheel);
    this._onMouseWheel = (event: Event): void => {
      if (event instanceof WheelEvent && isZoomWheel(event)) zoom(event);
    };
    // Not passive, as three's is: a zoom wheel is kept from the browser's page zoom.
    domElement?.addEventListener("wheel", this._onMouseWheel, {
      passive: false,
    });
    this.#cancelTarget = domElement;
    // In the document's capture phase, so it runs before three's handler on the element.
    this.#measureTarget = domElement?.ownerDocument ?? null;
    this.#measureTarget?.addEventListener("pointerdown", this.#handlePress, {
      capture: true,
    });
    // Added after three's own listeners, so each runs once three has added or forgotten the pointer.
    domElement?.addEventListener("pointerdown", this.#handlePointerDown);
    domElement?.addEventListener("pointercancel", this.#handlePointerCancel);
  }

  /**
   * Connects as three does, without its window key listeners. three's
   * constructor calls this before this class's own fields exist, so it reads
   * only three's.
   */
  override connect(element: HTMLElement | SVGElement): void {
    super.connect(element);
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
  }

  override dispose(): void {
    this.#measureTarget?.removeEventListener("pointerdown", this.#handlePress, {
      capture: true,
    });
    this.#cancelTarget?.removeEventListener(
      "pointerdown",
      this.#handlePointerDown
    );
    this.#cancelTarget?.removeEventListener(
      "pointercancel",
      this.#handlePointerCancel
    );
    this.#closeGesture();
    super.dispose();
  }

  /** Measures the element again for a press on it, so the drag turns about its current centre. */
  #handlePress = (event: Event): void => {
    if (event.target === this.domElement) this.handleResize();
  };

  /** Records the camera's pose when a gesture's first pointer goes down. */
  #handlePointerDown = (event: Event): void => {
    const pointer = event instanceof PointerEvent ? event : null;
    if (this._pointers.length !== 1) {
      if (pointer) this.#gesturePointers.add(pointer.pointerId);
      this.#touchHeld = false;
      return;
    }

    this.#gestureOpen = true;
    this.#gestureLifted = false;
    this.#gesturePointers.clear();
    if (pointer) this.#gesturePointers.add(pointer.pointerId);
    this.#gestureStartPosition.copy(this.object.position);
    this.#gestureStartUp.copy(this.object.up);
    this.#touchHeld = pointer?.pointerType === "touch";
    this.#touchStartX = pointer?.clientX ?? 0;
    this.#touchStartY = pointer?.clientY ?? 0;
    // Added after three's own, so each runs once three has handled the event.
    const target = this.domElement?.ownerDocument;
    target?.addEventListener("pointermove", this.#handlePointerMove);
    target?.addEventListener("pointerup", this.#handlePointerUp);
  };

  /**
   * Holds a one-finger touch's turn back until it has travelled
   * `TOUCH_TURN_HOLD_PX` from its press and further sideways than up or down,
   * or `TOUCH_TURN_STEEP_HOLD_PX` in any direction: three has already taken the
   * move, so its previous point is moved up to it and the next update turns
   * nothing. The move that lets the turn through turns from the last move held.
   */
  #handlePointerMove = (event: Event): void => {
    if (!this.#touchHeld || !(event instanceof PointerEvent)) return;

    if (this.#keptFromPage(event)) {
      this.#touchHeld = false;
      return;
    }
    this._movePrev.copy(this._moveCurr);
  };

  /** Whether a held touch has gone far enough that the browser will not take it for a scroll. */
  #keptFromPage(event: PointerEvent): boolean {
    const sideways = Math.abs(event.clientX - this.#touchStartX);
    const vertical = Math.abs(event.clientY - this.#touchStartY);
    const travelled = Math.hypot(sideways, vertical);
    if (travelled >= TOUCH_TURN_STEEP_HOLD_PX) return true;

    return travelled >= TOUCH_TURN_HOLD_PX && sideways > vertical;
  }

  /**
   * Notes a pointer of the gesture lifted, and closes the gesture once its last
   * one is. A finger that never pressed the box lifts elsewhere on the page and
   * changes nothing, or a held touch would turn the box before a scroll's cancel.
   */
  #handlePointerUp = (event: Event): void => {
    const pressed =
      event instanceof PointerEvent &&
      this.#gesturePointers.delete(event.pointerId);
    if (this._pointers.length > 0) {
      if (!pressed) return;

      this.#gestureLifted = true;
      this.#touchHeld = false;
      return;
    }

    this.#closeGesture();
  };

  #closeGesture(): void {
    this.#gestureOpen = false;
    this.#gestureLifted = false;
    this.#touchHeld = false;
    this.#gesturePointers.clear();
    const target = this.domElement?.ownerDocument;
    target?.removeEventListener("pointermove", this.#handlePointerMove);
    target?.removeEventListener("pointerup", this.#handlePointerUp);
  }

  /**
   * Once the last pointer is cancelled, detaches the gesture's document
   * listeners and ends the gesture. A cancelled touch also puts the camera back
   * to its pose at the gesture's first press and stops its drift, unless a
   * pointer of the gesture was lifted first, which made it a real turn.
   */
  #handlePointerCancel = (event: Event): void => {
    const pointer = event instanceof PointerEvent ? event : null;
    if (pointer) this.#gesturePointers.delete(pointer.pointerId);
    if (this._pointers.length > 0) return;

    const target = this.domElement?.ownerDocument;
    target?.removeEventListener("pointermove", this._onPointerMove);
    target?.removeEventListener("pointerup", this._onPointerUp);
    this.state = STATE_NONE;
    const open = this.#gestureOpen;
    const lifted = this.#gestureLifted;
    this.#closeGesture();
    const touch = pointer?.pointerType === "touch";
    if (!open || !touch || lifted) return;

    this.object.position.copy(this.#gestureStartPosition);
    this.object.up.copy(this.#gestureStartUp);
    this.object.lookAt(this.target);
    this.stopMomentum();
  };

  /**
   * One update covering `deltaMs`. `dynamicDampingFactor` and `zoomSpeed` are
   * read as what one 60 Hz frame does; for this update they are scaled to
   * `deltaMs`, then put back. A turn's drift keeps `(1 - factor)` per reference
   * frame whatever the frame rate. A zoom's remaining gap is shrunk the same way,
   * and the camera moves by what the reference frames in `deltaMs` would have
   * applied between them. Pan is not scaled; the box's trackball turns it off. A
   * frame that covers no time moves nothing, and a drag's move waits for the
   * next. Under `staticMoving` nothing drifts, so it is a plain update.
   */
  advance(deltaMs: number): void {
    if (this.staticMoving) {
      this.#update();
      return;
    }
    if (deltaMs <= 0) return;

    const damping = this.dynamicDampingFactor;
    const zoomSpeed = this.zoomSpeed;
    const frames = deltaMs / REFERENCE_FRAME_MS;
    const kept = (1 - damping) ** frames;
    const gap = this._zoomEnd.y - this._zoomStart.y;

    this.dynamicDampingFactor = 1 - kept;
    if (gap !== 0 && damping > 0) {
      // The zoom the reference frames would apply: each multiplies the distance
      // by about exp(gap * zoomSpeed) as the gap shrinks, so together they apply
      // exp of the gap closed in this update, over the damping, times the speed.
      const factor = Math.exp((zoomSpeed * gap * (1 - kept)) / damping);
      this.zoomSpeed = (factor - 1) / gap;
    }
    this.#update();

    this.dynamicDampingFactor = damping;
    this.zoomSpeed = zoomSpeed;
  }

  /**
   * three's `update`, with no zoom while a pinch's distances cannot give a
   * ratio. A new distance of 0 keeps the last usable one as the start, so the
   * fingers parting again zoom from there; a start of 0, from fingers pressed
   * together, takes the new distance, so the pinch zooms from where it now is.
   */
  #update(): void {
    if (this.state !== STATE_TOUCH_ZOOM_PAN || this.noZoom) {
      this.update();
      return;
    }

    const end = this._touchZoomDistanceEnd;
    if (!isUsableDistance(end)) {
      this.#updateWithoutZoom();
      return;
    }
    if (!isUsableDistance(this._touchZoomDistanceStart)) {
      this._touchZoomDistanceStart = end;
    }
    this.update();
  }

  #updateWithoutZoom(): void {
    this.noZoom = true;
    try {
      this.update();
    } finally {
      this.noZoom = false;
    }
  }

  stopMomentum(): void {
    this._lastAngle = 0;
    this._lastRollAngle = 0;
    this._movePrev.copy(this._moveCurr);
    this._zoomStart.copy(this._zoomEnd);
  }
}

/**
 * Whether a wheel zooms the box: one with Control or Meta held, as a trackpad
 * pinch arrives. A plain wheel scrolls the page.
 */
export function isZoomWheel(event: WheelEvent): boolean {
  return event.ctrlKey || event.metaKey;
}

/** Whether a pinch distance can divide another: positive and finite. */
function isUsableDistance(distance: number): boolean {
  return Number.isFinite(distance) && distance > 0;
}
