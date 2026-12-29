// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoxTrackballControls, isZoomWheel } from "./BoxTrackballControls.js";
import { MAX_DISTANCE, MIN_DISTANCE } from "./motionMath.js";

const controlsMade: BoxTrackballControls[] = [];

afterEach(() => {
  for (const controls of controlsMade.splice(0)) {
    controls.dispose();
    if (controls.domElement) controls.domElement.remove();
  }
});

function touch({
  type,
  pointerId,
  x = 200,
  y = 200,
}: {
  type: string;
  pointerId: number;
  x?: number;
  y?: number;
}): PointerEvent {
  return new PointerEvent(type, {
    pointerId,
    pointerType: "touch",
    bubbles: true,
    clientX: x,
    clientY: y,
  });
}

/**
 * Presses a touch on the trackball's middle, moves it right 40 px over eight
 * moves, past the travel that holds a touch's turn back, and runs a frame after
 * each.
 */
function startDrag({
  canvas,
  controls,
}: {
  canvas: HTMLCanvasElement;
  controls: BoxTrackballControls;
}): void {
  canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
  for (let move = 1; move <= 8; move += 1) {
    document.dispatchEvent(
      touch({ type: "pointermove", pointerId: 4, x: 200 + move * 5 })
    );
    controls.advance(16);
  }
}

/**
 * Presses the mouse on the trackball, presses `code` on the window, then drags
 * right, and says whether the drag turned the trackball or zoomed it.
 */
function dragUnderKey({
  canvas,
  controls,
  code,
}: {
  canvas: HTMLCanvasElement;
  controls: BoxTrackballControls;
  code: string;
}): { turned: boolean; zoomed: boolean } {
  const mouse = (type: string, x: number): PointerEvent =>
    new PointerEvent(type, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      bubbles: true,
      clientX: x,
      clientY: 200,
    });
  canvas.dispatchEvent(mouse("pointerdown", 200));
  const moveBefore = controls._moveCurr.clone();
  const zoomBefore = controls._zoomEnd.clone();
  window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));
  document.dispatchEvent(mouse("pointermove", 280));
  const result = {
    turned: !controls._moveCurr.equals(moveBefore),
    zoomed: !controls._zoomEnd.equals(zoomBefore),
  };
  document.dispatchEvent(mouse("pointerup", 280));
  window.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true }));
  return result;
}

/**
 * Presses two touches `from` px apart across the trackball's middle, moves the
 * second to each of `steps` px from the first, runs a frame after each, and
 * returns the camera's distance from the box after every frame.
 */
function pinch({
  canvas,
  controls,
  camera,
  from,
  steps,
}: {
  canvas: HTMLCanvasElement;
  controls: BoxTrackballControls;
  camera: PerspectiveCamera;
  from: number;
  steps: number[];
}): number[] {
  // As the scene sets them up.
  controls.noPan = true;
  controls.minDistance = MIN_DISTANCE;
  controls.maxDistance = MAX_DISTANCE;
  canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
  canvas.dispatchEvent(
    touch({ type: "pointerdown", pointerId: 5, x: 200 + from })
  );
  const distances: number[] = [];
  for (const apart of steps) {
    document.dispatchEvent(
      touch({ type: "pointermove", pointerId: 5, x: 200 + apart })
    );
    controls.advance(16);
    distances.push(camera.position.length());
  }
  return distances;
}

function isFinitePosition(camera: PerspectiveCamera): boolean {
  const { x, y, z } = camera.position;
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
}

/** Errors a listener threw while `run` dispatched events; jsdom reports them instead of rethrowing. */
function listenerErrors(run: () => void): unknown[] {
  const errors: unknown[] = [];
  const record = (event: ErrorEvent): void => {
    event.preventDefault();
    errors.push(event.error);
  };
  window.addEventListener("error", record);
  try {
    run();
  } finally {
    window.removeEventListener("error", record);
  }
  return errors;
}

function setup(): {
  camera: PerspectiveCamera;
  controls: BoxTrackballControls;
  canvas: HTMLCanvasElement;
  /** Moves the canvas on the page, as layout would, without resizing it. */
  place: (position: { left: number; top: number }) => void;
} {
  const camera = new PerspectiveCamera();
  camera.position.set(3, 2.1, 6.2);
  camera.lookAt(0, 0, 0);
  const canvas = document.createElement("canvas");
  // jsdom has no pointer capture; the trackball asks for it on every press.
  canvas.setPointerCapture = vi.fn();
  canvas.releasePointerCapture = vi.fn();
  // jsdom lays nothing out, so the canvas reports the 400 px square it would measure.
  let rect = new DOMRect(0, 0, 400, 400);
  canvas.getBoundingClientRect = () => rect;
  const place = ({ left, top }: { left: number; top: number }): void => {
    rect = new DOMRect(left, top, 400, 400);
  };
  document.body.appendChild(canvas);
  const controls = new BoxTrackballControls(camera, canvas);
  controls.staticMoving = false;
  controls.dynamicDampingFactor = 0.12;
  controlsMade.push(controls);
  return { camera, controls, canvas, place };
}

/** Runs one trackball step and returns how far it moved the camera. */
function stepDistance({
  camera,
  controls,
}: {
  camera: PerspectiveCamera;
  controls: BoxTrackballControls;
}): number {
  const before = new Vector3().copy(camera.position);
  controls.update();
  return camera.position.distanceTo(before);
}

// These run three's own drift fields, so an upgrade that renames one fails here.
describe("BoxTrackballControls", () => {
  it("stops the turn a drag left behind", () => {
    const { camera, controls } = setup();
    controls._moveCurr.set(0.1, 0);
    controls.update();
    expect(stepDistance({ camera, controls })).toBeGreaterThan(0.01);

    controls.stopMomentum();
    expect(stepDistance({ camera, controls })).toBe(0);
  });

  it("stops a zoom still easing in after the wheel", () => {
    const { camera, controls } = setup();
    controls._zoomEnd.set(0, 0.1);
    controls.update();
    expect(stepDistance({ camera, controls })).toBeGreaterThan(0.01);

    controls.stopMomentum();
    expect(stepDistance({ camera, controls })).toBe(0);
  });

  it("starts with no pointers and no gesture, with its pointer handlers bound", () => {
    const { controls } = setup();
    expect(controls._pointers).toEqual([]);
    expect(controls.state).toBe(-1);
    expect(controls._onPointerMove).toBeTypeOf("function");
    expect(controls._onPointerUp).toBeTypeOf("function");
    expect(controls._onKeyDown).toBeTypeOf("function");
    expect(controls._onKeyUp).toBeTypeOf("function");
    expect(controls.keyState).toBe(-1);
  });

  it("keeps a drag turning when S is held elsewhere on the page", () => {
    const { canvas, controls } = setup();
    expect(dragUnderKey({ canvas, controls, code: "KeyS" })).toEqual({
      turned: true,
      zoomed: false,
    });
    expect(controls.keyState).toBe(-1);
  });

  it("ignores the window keys again after a disconnect and a later connect", () => {
    const { canvas, controls } = setup();
    controls.disconnect();
    controls.connect(canvas);
    expect(dragUnderKey({ canvas, controls, code: "KeyS" })).toEqual({
      turned: true,
      zoomed: false,
    });
  });

  it("leaves three's key listeners off the window once disposed", () => {
    const { controls } = setup();
    const removed = vi.spyOn(window, "removeEventListener");
    controls.dispose();
    expect(removed).toHaveBeenCalledWith("keydown", controls._onKeyDown);
    expect(removed).toHaveBeenCalledWith("keyup", controls._onKeyUp);
    removed.mockRestore();
  });

  it("ends a touch the browser cancelled, so a later touch move elsewhere on the page does not throw", () => {
    const { canvas, controls } = setup();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4 }));

    const errors = listenerErrors(() => {
      document.dispatchEvent(touch({ type: "pointermove", pointerId: 9 }));
    });
    expect(errors).toEqual([]);
    expect(controls.state).toBe(-1);
  });

  it("keeps a touch going while another pointer is still down after a cancel", () => {
    const { canvas, controls } = setup();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 5 }));
    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4 }));

    expect(controls._pointers.map((event) => event.pointerId)).toEqual([5]);
    expect(controls.state).not.toBe(-1);
  });

  it("puts the camera back where the press found it when the browser cancels a touch for a scroll", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    const up = camera.up.clone();
    startDrag({ canvas, controls });
    expect(camera.position.distanceTo(position)).toBeGreaterThan(0.01);

    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4 }));
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
    expect(camera.up.distanceTo(up)).toBeLessThan(1e-9);

    // No drift is left to carry the camera off it.
    for (let frame = 0; frame < 30; frame += 1) controls.advance(16);
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
  });

  it("keeps the turn of a two-finger gesture whose last finger is cancelled after the first was lifted", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    startDrag({ canvas, controls });
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 5 }));
    document.dispatchEvent(touch({ type: "pointerup", pointerId: 5 }));
    const turned = camera.position.clone();
    expect(turned.distanceTo(position)).toBeGreaterThan(0.01);

    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4 }));
    expect(camera.position.distanceTo(turned)).toBe(0);
    expect(controls.state).toBe(-1);
  });

  it("puts the camera back for a cancelled touch after a release elsewhere on the page", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    startDrag({ canvas, controls });
    document.dispatchEvent(touch({ type: "pointerup", pointerId: 9 }));

    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4 }));
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
  });

  it("keeps the turn of a touch that was lifted", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    startDrag({ canvas, controls });
    document.dispatchEvent(touch({ type: "pointerup", pointerId: 4, x: 240 }));
    const turned = camera.position.clone();
    expect(turned.distanceTo(position)).toBeGreaterThan(0.01);

    // A later cancel of no gesture leaves the camera where the drag put it.
    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4 }));
    expect(camera.position.distanceTo(turned)).toBe(0);
  });

  it.each([
    { label: "", staticMoving: false },
    { label: " under staticMoving", staticMoving: true },
  ])(
    "keeps the camera where it was over a pinch whose two fingers meet$label",
    ({ staticMoving }) => {
      const { camera, canvas, controls } = setup();
      controls.staticMoving = staticMoving;
      const distances = pinch({
        canvas,
        controls,
        camera,
        from: 40,
        steps: [16, 0, 0, 16, 40],
      });
      expect(isFinitePosition(camera)).toBe(true);
      for (const distance of distances) {
        expect(distance).toBeGreaterThanOrEqual(MIN_DISTANCE - 1e-9);
        expect(distance).toBeLessThanOrEqual(MAX_DISTANCE + 1e-9);
      }
      // The frames with the fingers together zoom nothing.
      expect(distances[2]).toBeCloseTo(distances[1] ?? 0);
    }
  );

  it("zooms nothing for a pinch that starts with its two fingers together", () => {
    const { camera, canvas, controls } = setup();
    const start = camera.position.length();
    const distances = pinch({
      canvas,
      controls,
      camera,
      from: 0,
      steps: [0, 16],
    });
    expect(isFinitePosition(camera)).toBe(true);
    expect(distances[0]).toBeCloseTo(start);
    expect(distances[1]).toBeCloseTo(start);
  });

  it.each([
    { label: "straight down", dx: 0, dy: 4 },
    { label: "more down than sideways", dx: 3, dy: 4 },
    { label: "as far sideways as down", dx: 4, dy: 4 },
  ])(
    "turns nothing for a one-finger touch moving $label, as a page scroll starts",
    ({ dx, dy }) => {
      const { camera, canvas, controls } = setup();
      const position = camera.position.clone();
      canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
      for (let move = 1; move <= 8; move += 1) {
        document.dispatchEvent(
          touch({
            type: "pointermove",
            pointerId: 4,
            x: 200 + move * dx,
            y: 200 + move * dy,
          })
        );
        controls.advance(16);
      }
      expect(camera.position.distanceTo(position)).toBe(0);
    }
  );

  it("turns a one-finger touch once it has travelled 32 px further sideways than up or down, from the last move held", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    const moveTo = (x: number): void => {
      document.dispatchEvent(touch({ type: "pointermove", pointerId: 4, x }));
      controls.advance(16);
    };
    for (let x = 204; x <= 228; x += 4) moveTo(x);
    moveTo(231);
    expect(camera.position.distanceTo(position)).toBe(0);

    moveTo(232);
    const turned = camera.position.clone();
    expect(turned.distanceTo(position)).toBeGreaterThan(0);
    // The turn starts from the last held move, 1 px back, not from the press.
    const oneStep = turned.distanceTo(position);
    moveTo(233);
    expect(camera.position.distanceTo(turned)).toBeCloseTo(oneStep, 3);
  });

  /**
   * Presses a touch on the trackball's middle, moves it by each of `moves` in
   * turn, 25 ms apart, then cancels it as the browser does for a scroll, and
   * returns how far the camera was from where the press found it after each
   * frame and after the cancel.
   */
  function swipeThenCancel(moves: { dx: number; dy: number }[]): {
    perFrame: number[];
    afterCancel: number;
  } {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    let x = 200;
    let y = 200;
    const perFrame: number[] = [];
    for (const { dx, dy } of moves) {
      x += dx;
      y += dy;
      document.dispatchEvent(
        touch({ type: "pointermove", pointerId: 4, x, y })
      );
      controls.advance(25);
      perFrame.push(camera.position.distanceTo(position));
    }
    canvas.dispatchEvent(touch({ type: "pointercancel", pointerId: 4, x, y }));
    return { perFrame, afterCancel: camera.position.distanceTo(position) };
  }

  /** `count` moves of `length` px at `degrees` above horizontal, rightwards and up the page. */
  function movesAt({
    count,
    length,
    degrees,
  }: {
    count: number;
    length: number;
    degrees: number;
  }): { dx: number; dy: number }[] {
    const radians = (degrees * Math.PI) / 180;
    return Array.from({ length: count }, () => ({
      dx: length * Math.cos(radians),
      dy: -length * Math.sin(radians),
    }));
  }

  it("turns nothing for a thumb's arc the browser takes for a scroll, on any frame before its cancel", () => {
    // Shallow first, then steep: the browser cancels after about 30 px of path.
    const { perFrame, afterCancel } = swipeThenCancel([
      ...movesAt({ count: 4, length: 3, degrees: 38 }),
      ...movesAt({ count: 6, length: 3, degrees: 60 }),
    ]);
    expect(perFrame).toEqual(perFrame.map(() => 0));
    expect(afterCancel).toBe(0);
  });

  it("turns nothing for a slow diagonal the browser takes for a scroll, on any frame before its cancel", () => {
    // At 45 degrees with a finger's wobble, a little more sideways after every other move.
    const moves = [...Array(8).keys()].map((index) =>
      index % 2 === 0 ? { dx: 3, dy: -2 } : { dx: 2, dy: -3 }
    );
    const { perFrame, afterCancel } = swipeThenCancel(moves);
    expect(perFrame).toEqual(perFrame.map(() => 0));
    expect(afterCancel).toBe(0);
  });

  it("turns a touch that goes sideways first and then steeply up, once the browser has left it uncancelled", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    let x = 200;
    let y = 200;
    const moveBy = ({ dx, dy }: { dx: number; dy: number }): void => {
      x += dx;
      y += dy;
      document.dispatchEvent(
        touch({ type: "pointermove", pointerId: 4, x, y })
      );
      controls.advance(25);
    };
    for (let move = 0; move < 5; move += 1) moveBy({ dx: 3, dy: 0 });
    for (let move = 0; move < 30; move += 1) moveBy({ dx: 1, dy: -3 });
    expect(camera.position.distanceTo(position)).toBeGreaterThan(0.01);
  });

  it("keeps holding a touch back when another finger lifts elsewhere on the page", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    document.dispatchEvent(touch({ type: "pointerup", pointerId: 9 }));
    for (let y = 196; y >= 176; y -= 4) {
      document.dispatchEvent(touch({ type: "pointermove", pointerId: 4, y }));
      controls.advance(16);
    }
    expect(camera.position.distanceTo(position)).toBe(0);
  });

  it("turns a straight vertical touch still uncancelled at 64 px, and not before", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    canvas.dispatchEvent(touch({ type: "pointerdown", pointerId: 4 }));
    const moveTo = (y: number): void => {
      document.dispatchEvent(touch({ type: "pointermove", pointerId: 4, y }));
      controls.advance(16);
    };
    for (let y = 196; y >= 140; y -= 4) moveTo(y);
    moveTo(137);
    expect(camera.position.distanceTo(position)).toBe(0);

    moveTo(136);
    expect(camera.position.distanceTo(position)).toBeGreaterThan(0);
  });

  it("turns a mouse drag moving down at once", () => {
    const { camera, canvas, controls } = setup();
    const position = camera.position.clone();
    const mouse = (type: string, y: number): PointerEvent =>
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        bubbles: true,
        clientX: 200,
        clientY: y,
      });
    canvas.dispatchEvent(mouse("pointerdown", 200));
    document.dispatchEvent(mouse("pointermove", 202));
    controls.advance(16);
    expect(camera.position.distanceTo(position)).toBeGreaterThan(0.001);
    document.dispatchEvent(mouse("pointerup", 202));
  });

  it("drops a drag move not yet applied", () => {
    const { camera, controls } = setup();
    controls._moveCurr.set(0.1, 0);

    controls.stopMomentum();
    expect(stepDistance({ camera, controls })).toBe(0);
  });
});

/**
 * Drags across the trackball at a steady speed for 200 ms at `hertz`, lets go,
 * and returns how far the camera turned in the 3 seconds after, in radians.
 */
function coastAfterDrag(hertz: number): number {
  const { camera, controls } = setup();
  const frameMs = 1_000 / hertz;
  // Screen units a second, as the pointer moves.
  const pointerSpeed = 0.6;
  for (let elapsed = 0; elapsed < 200; elapsed += frameMs) {
    controls._moveCurr.x += (pointerSpeed * frameMs) / 1_000;
    controls.advance(frameMs);
  }

  const released = new Vector3().copy(camera.position);
  for (let elapsed = 0; elapsed < 3_000; elapsed += frameMs) {
    controls.advance(frameMs);
  }
  return camera.position.angleTo(released);
}

/** Turns the wheel once towards the box, runs `durationMs` at `hertz`, and returns the camera's distance. */
function distanceAfterWheel({
  hertz,
  durationMs,
}: {
  hertz: number;
  durationMs: number;
}): number {
  const { camera, controls } = setup();
  const frameMs = 1_000 / hertz;
  controls._zoomStart.y += 0.1;
  for (let elapsed = 0; elapsed < durationMs - 1e-9; elapsed += frameMs) {
    controls.advance(frameMs);
  }
  return camera.position.length();
}

/**
 * Turns the wheel once towards the box with `modifiers` held, runs a few
 * frames, and returns the camera's distance and whether the wheel was kept
 * from the page.
 */
function wheelOnce(modifiers: {
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): {
  moved: number;
  prevented: boolean;
} {
  const { camera, canvas, controls } = setup();
  const before = camera.position.length();
  const wheel = new WheelEvent("wheel", {
    deltaY: -400,
    bubbles: true,
    cancelable: true,
    ...modifiers,
  });
  canvas.dispatchEvent(wheel);
  for (let frame = 0; frame < 10; frame += 1) controls.advance(16);
  return {
    moved: Math.abs(camera.position.length() - before),
    prevented: wheel.defaultPrevented,
  };
}

describe("BoxTrackballControls wheel", () => {
  it("leaves a plain wheel to scroll the page, zooming nothing", () => {
    expect(wheelOnce({})).toEqual({ moved: 0, prevented: false });
  });

  it("leaves a wheel with Alt held to scroll the page, zooming nothing", () => {
    expect(wheelOnce({ altKey: true })).toEqual({ moved: 0, prevented: false });
  });

  it("zooms for a wheel with Control held, a trackpad pinch among them, and keeps it from the page", () => {
    const { moved, prevented } = wheelOnce({ ctrlKey: true });
    expect(moved).toBeGreaterThan(0.01);
    expect(prevented).toBe(true);
  });

  it("zooms for a wheel with Meta held and keeps it from the page", () => {
    const { moved, prevented } = wheelOnce({ metaKey: true });
    expect(moved).toBeGreaterThan(0.01);
    expect(prevented).toBe(true);
  });

  it("zooms for a Control wheel again after a disconnect and a later connect", () => {
    const { canvas, controls } = setup();
    controls.disconnect();
    controls.connect(canvas);
    const plain = new WheelEvent("wheel", { deltaY: -400, cancelable: true });
    canvas.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    const held = new WheelEvent("wheel", {
      deltaY: -400,
      cancelable: true,
      ctrlKey: true,
    });
    canvas.dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
  });

  it("stops zooming once disposed", () => {
    const { canvas, controls } = setup();
    controls.dispose();
    const held = new WheelEvent("wheel", {
      deltaY: -400,
      cancelable: true,
      ctrlKey: true,
    });
    canvas.dispatchEvent(held);
    expect(held.defaultPrevented).toBe(false);
    expect(controls._zoomStart.y).toBe(0);
  });
});

describe("isZoomWheel", () => {
  it("takes a wheel with Control or Meta held for a zoom, and a plain one for a scroll", () => {
    expect(isZoomWheel(new WheelEvent("wheel"))).toBe(false);
    expect(isZoomWheel(new WheelEvent("wheel", { shiftKey: true }))).toBe(
      false
    );
    expect(isZoomWheel(new WheelEvent("wheel", { ctrlKey: true }))).toBe(true);
    expect(isZoomWheel(new WheelEvent("wheel", { metaKey: true }))).toBe(true);
  });
});

describe("BoxTrackballControls on a moved canvas", () => {
  it("measures the canvas again on a press, so a drag after it moved turns about its new centre", () => {
    const { controls, canvas, place } = setup();
    // Content loaded above the canvas and pushed it down and across, size unchanged.
    place({ left: 300, top: 500 });

    const press = new PointerEvent("pointerdown", {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      bubbles: true,
      clientX: 500,
      clientY: 700,
    });
    canvas.dispatchEvent(press);
    expect(controls.screen.left).toBe(300);
    expect(controls.screen.top).toBe(500);
    // Pressed at the moved canvas's centre, which is the trackball's centre.
    expect(controls._moveCurr.x).toBeCloseTo(0);
    expect(controls._moveCurr.y).toBeCloseTo(0);
    document.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, bubbles: true })
    );
  });
});

describe("BoxTrackballControls.advance", () => {
  it("coasts as far after a drag at 120 Hz as at 60 Hz", () => {
    const at60 = coastAfterDrag(60);
    expect(at60).toBeGreaterThan(0.1);
    expect(coastAfterDrag(120) / at60).toBeCloseTo(1, 1);
    expect(coastAfterDrag(30) / at60).toBeCloseTo(1, 1);
  });

  it("zooms as far and as fast after a wheel at 120 Hz as at 60 Hz", () => {
    const start = setup().camera.position.length();
    for (const durationMs of [100, 3_000]) {
      const at60 = distanceAfterWheel({ hertz: 60, durationMs });
      expect(start - at60).toBeGreaterThan(0.3);
      expect(distanceAfterWheel({ hertz: 120, durationMs })).toBeCloseTo(
        at60,
        1
      );
      expect(distanceAfterWheel({ hertz: 30, durationMs })).toBeCloseTo(
        at60,
        1
      );
    }
  });

  it("leaves its damping and zoom speed as they were set", () => {
    const { controls } = setup();
    controls._moveCurr.set(0.1, 0);
    controls._zoomEnd.set(0, 0.1);
    controls.advance(8);
    expect(controls.dynamicDampingFactor).toBe(0.12);
    expect(controls.zoomSpeed).toBe(1.2);
  });

  it("moves nothing over a frame that covers no time, and applies the move on the next", () => {
    const { camera, controls } = setup();
    controls._moveCurr.set(0.1, 0);
    const before = new Vector3().copy(camera.position);
    controls.advance(0);
    expect(camera.position.distanceTo(before)).toBe(0);

    controls.advance(16);
    expect(camera.position.distanceTo(before)).toBeGreaterThan(0.01);
  });

  it("stops a drag where it is let go under staticMoving, whatever the frame time", () => {
    const { camera, controls } = setup();
    controls.staticMoving = true;
    controls._moveCurr.set(0.1, 0);
    controls.advance(0);
    const afterDrag = new Vector3().copy(camera.position);
    expect(afterDrag.distanceTo(new Vector3(3, 2.1, 6.2))).toBeGreaterThan(
      0.01
    );

    controls.advance(16);
    expect(camera.position.distanceTo(afterDrag)).toBe(0);
  });
});
