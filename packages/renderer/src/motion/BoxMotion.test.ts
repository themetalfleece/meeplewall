import { Group, PerspectiveCamera, Quaternion } from "three";
import { describe, expect, it, vi } from "vitest";
import { BoxMotion } from "./BoxMotion.js";
import {
  ANGLE_STEP,
  MAX_DISTANCE,
  MIN_DISTANCE,
  RESUME_DELAY_MS,
  RETURN_DURATION_MS,
  STEP_DURATION_MS,
  SWING_PERIOD_MS,
  SWING_RAMP_MS,
  swingYaw,
  TILT_LIMIT,
  viewOf,
} from "./motionMath.js";

const REST_YAW = 0.45;
const FRAME_MS = 16;

function setup({
  autoSwing = true,
  reducedMotion = false,
  position = { x: 3, y: 2.1, z: 6.2 },
}: {
  autoSwing?: boolean;
  reducedMotion?: boolean;
  /** Where the camera is mounted, which is the default view. */
  position?: { x: number; y: number; z: number };
} = {}) {
  const camera = new PerspectiveCamera();
  camera.position.set(position.x, position.y, position.z);
  camera.lookAt(0, 0, 0);
  const turntable = new Group();
  const controls = {
    advance: vi.fn<(deltaMs: number) => void>(),
    stopMomentum: vi.fn(),
  };
  const requestWake = vi.fn<(delayMs: number) => void>();
  const motion = new BoxMotion({
    camera,
    turntable,
    controls,
    restYaw: REST_YAW,
    autoSwing,
    reducedMotion,
    requestWake,
  });
  let now = 0;
  /** Draws frames for `durationMs`, returning whether the last one was active. */
  const run = (durationMs: number): boolean => {
    let active = false;
    const end = now + durationMs;
    while (now < end) {
      now += FRAME_MS;
      active = motion.frame({ now, deltaMs: FRAME_MS });
    }
    return active;
  };
  return {
    camera,
    turntable,
    controls,
    requestWake,
    motion,
    run,
    now: () => now,
  };
}

function azimuth(camera: PerspectiveCamera): number {
  const { x, y, z } = camera.position;
  return viewOf({ x, y, z }).azimuth;
}

const DEFAULT_AZIMUTH = Math.atan2(3, 6.2);

describe("BoxMotion", () => {
  it("rests at the rest yaw and swings from its centre by elapsed time", () => {
    const { turntable, motion } = setup();
    expect(turntable.rotation.y).toBe(REST_YAW);
    expect(motion.swinging).toBe(true);

    // Two slow frames cover the same time as many quick ones.
    motion.frame({ now: 0, deltaMs: 0 });
    const half = SWING_PERIOD_MS / 8;
    motion.frame({ now: half, deltaMs: half });
    motion.frame({ now: 2 * half, deltaMs: half });
    expect(turntable.rotation.y).toBeCloseTo(
      swingYaw({ centre: REST_YAW, elapsedMs: SWING_PERIOD_MS / 4 })
    );
  });

  it("starts the swing over from the front on asking, coming up from still", () => {
    const { turntable, motion, run } = setup();
    run(SWING_RAMP_MS * 3);
    expect(turntable.rotation.y).not.toBeCloseTo(REST_YAW);

    motion.restartSwing();

    expect(turntable.rotation.y).toBe(REST_YAW);
    run(FRAME_MS);
    expect(turntable.rotation.y).toBeCloseTo(
      swingYaw({ centre: REST_YAW, elapsedMs: FRAME_MS })
    );
  });

  it("leaves a swing an interaction stopped as it is on asking to start it over", () => {
    const { turntable, motion, run } = setup();
    run(SWING_RAMP_MS * 3);
    motion.pointerDown({ pointerId: 1 });
    const held = turntable.rotation.y;

    motion.restartSwing();

    expect(turntable.rotation.y).toBe(held);
  });

  it("stays active while it swings, so the loop keeps drawing", () => {
    const { run } = setup();
    expect(run(20_000)).toBe(true);
  });

  it("never swings under reduced motion, and comes to rest", () => {
    const { turntable, motion, run } = setup({ reducedMotion: true });
    expect(motion.swinging).toBe(false);
    expect(run(2_000)).toBe(false);
    expect(turntable.rotation.y).toBe(REST_YAW);
  });

  it("never swings when the caller turned it off", () => {
    const { motion, run } = setup({ autoSwing: false });
    expect(motion.swinging).toBe(false);
    expect(run(1_000)).toBe(false);
  });

  it("stops swinging when a pointer goes down, and stays active while it is held", () => {
    const { turntable, motion, run, controls } = setup();
    run(1_000);
    motion.pointerDown({ pointerId: 1 });
    const held = turntable.rotation.y;

    expect(run(8_000)).toBe(true);
    expect(motion.swinging).toBe(false);
    expect(turntable.rotation.y).toBe(held);
    expect(controls.advance).toHaveBeenCalled();
  });

  it("swings again 5 seconds after release: eases back over a second, then from the centre", () => {
    const { camera, turntable, motion, run, now, requestWake } = setup();
    run(1_000);
    motion.pointerDown({ pointerId: 1 });
    camera.position.set(-5, 1, 2);
    run(500);
    motion.pointerUp({ pointerId: 1, now: now() });
    expect(requestWake).toHaveBeenCalledWith(RESUME_DELAY_MS);

    // At rest and waiting: the loop may sleep.
    expect(run(RESUME_DELAY_MS - 2 * FRAME_MS)).toBe(false);
    expect(motion.swinging).toBe(false);

    run(RETURN_DURATION_MS / 2);
    expect(motion.swinging).toBe(false);
    expect(azimuth(camera)).not.toBeCloseTo(DEFAULT_AZIMUTH);

    run(RETURN_DURATION_MS / 2 + 2 * FRAME_MS);
    expect(motion.swinging).toBe(true);
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH);
    expect(camera.up.y).toBeCloseTo(1);
    // The swing starts from the centre, a frame or two in.
    expect(Math.abs(turntable.rotation.y - REST_YAW)).toBeLessThan(0.05);
  });

  it("starts the resumed swing from still, then reaches its full speed", () => {
    const { turntable, motion, run, now } = setup();
    run(1_000);
    motion.pointerDown({ pointerId: 1 });
    run(100);
    motion.pointerUp({ pointerId: 1, now: now() });
    run(RESUME_DELAY_MS);
    while (!motion.swinging) run(FRAME_MS);

    /** Degrees a second the box turns over the next `frames` frames. */
    const speed = (frames: number): number => {
      const before = turntable.rotation.y;
      run(frames * FRAME_MS);
      return (
        ((turntable.rotation.y - before) / (frames * FRAME_MS)) *
        1_000 *
        (180 / Math.PI)
      );
    };
    // The full swing passes its centre at 2 pi times 60 degrees every swing.
    const fullSpeed = (2 * Math.PI * 60) / (SWING_PERIOD_MS / 1_000);
    expect(Math.abs(speed(1))).toBeLessThan(1);

    // Half a swing past its start-up it is back at the centre, now at full speed the other way.
    run(SWING_RAMP_MS / 2 + SWING_PERIOD_MS / 2 - 2 * FRAME_MS);
    expect(speed(1)).toBeCloseTo(-fullSpeed, 0);
  });

  it("waits for the last of several pointers to lift", () => {
    const { motion, run, now, requestWake } = setup();
    motion.pointerDown({ pointerId: 1 });
    motion.pointerDown({ pointerId: 2 });
    motion.pointerUp({ pointerId: 1, now: now() });
    expect(requestWake).not.toHaveBeenCalled();
    run(RESUME_DELAY_MS + RETURN_DURATION_MS + 100);
    expect(motion.swinging).toBe(false);

    motion.pointerUp({ pointerId: 2, now: now() });
    run(RESUME_DELAY_MS + RETURN_DURATION_MS + 100);
    expect(motion.swinging).toBe(true);
  });

  it("ignores the release of a pointer it never saw go down, and says so", () => {
    const { motion, now, requestWake } = setup();
    expect(motion.pointerUp({ pointerId: 9, now: now() })).toBe(false);
    expect(requestWake).not.toHaveBeenCalled();
    expect(motion.swinging).toBe(true);
  });

  it("says a pointer pressed on the box was released", () => {
    const { motion, now } = setup();
    motion.pointerDown({ pointerId: 1 });
    expect(motion.pointerUp({ pointerId: 1, now: now() })).toBe(true);
    expect(motion.pointerUp({ pointerId: 1, now: now() })).toBe(false);
  });

  it("carries the swing on after a touch the browser cancelled for a scroll, and counts no interaction", () => {
    const { turntable, motion, run, now, requestWake } = setup();
    run(1_000);
    const yaw = turntable.rotation.y;
    motion.pointerDown({ pointerId: 1 });
    run(100);
    expect(turntable.rotation.y).toBe(yaw);

    expect(motion.pointerCancel({ pointerId: 1, now: now() })).toBe(true);
    expect(motion.swinging).toBe(true);
    expect(requestWake).not.toHaveBeenCalled();
    // The swing goes on from where it paused, with no ease back.
    run(FRAME_MS);
    expect(turntable.rotation.y).toBeCloseTo(
      swingYaw({ centre: REST_YAW, elapsedMs: 1_000 + FRAME_MS })
    );
  });

  it("holds the swing back for 5 seconds after a touch that was lifted, unlike a cancelled one", () => {
    const { motion, run, now, requestWake } = setup();
    run(1_000);
    motion.pointerDown({ pointerId: 1 });
    run(100);
    motion.pointerUp({ pointerId: 1, now: now() });
    expect(motion.swinging).toBe(false);
    expect(requestWake).toHaveBeenCalledWith(RESUME_DELAY_MS);
  });

  it("keeps a pending resume running across a cancelled touch, so the swing returns when it would have", () => {
    const { motion, run, now, requestWake } = setup();
    const keyAt = now();
    motion.key({ action: "turn-right", now: keyAt });
    run(2_000);
    motion.pointerDown({ pointerId: 1 });
    run(100);
    motion.pointerCancel({ pointerId: 1, now: now() });
    const remaining = RESUME_DELAY_MS - (now() - keyAt);
    expect(requestWake).toHaveBeenLastCalledWith(remaining);

    run(remaining - 2 * FRAME_MS);
    expect(motion.swinging).toBe(false);
    run(RETURN_DURATION_MS + 4 * FRAME_MS);
    expect(motion.swinging).toBe(true);
  });

  it("finishes an ease a cancelled touch interrupted", () => {
    const { camera, motion, run, now } = setup({ autoSwing: false });
    motion.key({ action: "turn-right", now: now() });
    run(FRAME_MS);
    motion.pointerDown({ pointerId: 1 });
    run(FRAME_MS);
    motion.pointerCancel({ pointerId: 1, now: now() });
    run(STEP_DURATION_MS);
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH - ANGLE_STEP);
  });

  it("resumes the ease back where a cancelled touch paused it, not ahead by the touch's length", () => {
    const { camera, motion, run, now } = setup();
    motion.pointerDown({ pointerId: 1 });
    camera.position.set(-5, 1, 2);
    motion.pointerUp({ pointerId: 1, now: now() });
    run(RESUME_DELAY_MS + RETURN_DURATION_MS / 4);
    expect(motion.swinging).toBe(false);
    const paused = azimuth(camera);

    motion.pointerDown({ pointerId: 2 });
    run(RETURN_DURATION_MS / 2);
    motion.pointerCancel({ pointerId: 2, now: now() });
    expect(azimuth(camera)).toBe(paused);
    // The ease had three quarters left, so it has not landed half a second on.
    run(RETURN_DURATION_MS / 2);
    expect(motion.swinging).toBe(false);
    expect(azimuth(camera)).not.toBeCloseTo(DEFAULT_AZIMUTH);
    run(RETURN_DURATION_MS / 4 + 4 * FRAME_MS);
    expect(motion.swinging).toBe(true);
  });

  it("resumes a key step where a cancelled touch paused it", () => {
    const { camera, motion, run, now } = setup({ autoSwing: false });
    motion.key({ action: "turn-right", now: now() });
    run(STEP_DURATION_MS / 4);
    const paused = azimuth(camera);

    motion.pointerDown({ pointerId: 1 });
    run(1_000);
    motion.pointerCancel({ pointerId: 1, now: now() });
    // The next frame carries on from the paused point instead of landing at once.
    run(FRAME_MS);
    expect(azimuth(camera)).toBeLessThan(paused);
    expect(azimuth(camera)).toBeGreaterThan(
      DEFAULT_AZIMUTH - ANGLE_STEP + 0.001
    );
    run(STEP_DURATION_MS);
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH - ANGLE_STEP);
  });

  it.each([
    { label: "the ease back", autoSwing: true },
    { label: "a key step", autoSwing: false },
  ])(
    "moves $label on one frame from the pose last drawn after a cancelled touch, though input runs on another clock",
    ({ autoSwing }) => {
      const touched = setup({ autoSwing });
      const untouched = setup({ autoSwing });
      for (const { camera, motion, run, now } of [touched, untouched]) {
        if (autoSwing) {
          motion.pointerDown({ pointerId: 1 });
          camera.position.set(-5, 1, 2);
          motion.pointerUp({ pointerId: 1, now: now() });
          run(RESUME_DELAY_MS + RETURN_DURATION_MS / 4);
        } else {
          motion.key({ action: "turn-right", now: now() });
          run(STEP_DURATION_MS / 4);
        }
      }
      untouched.run(FRAME_MS);

      // Input is handled between frames, later than the frame it follows.
      const { motion, run, now } = touched;
      motion.pointerDown({ pointerId: 2 });
      run(300);
      motion.pointerCancel({ pointerId: 2, now: now() + 5 });
      motion.frame({ now: now() + FRAME_MS, deltaMs: FRAME_MS });

      expect(azimuth(touched.camera)).toBeCloseTo(azimuth(untouched.camera), 9);
    }
  );

  it("waits for the last pointer before undoing the interaction of a cancelled touch", () => {
    const { motion, now } = setup();
    motion.pointerDown({ pointerId: 1 });
    motion.pointerDown({ pointerId: 2 });
    expect(motion.pointerCancel({ pointerId: 1, now: now() })).toBe(true);
    expect(motion.swinging).toBe(false);

    expect(motion.pointerCancel({ pointerId: 2, now: now() })).toBe(true);
    expect(motion.swinging).toBe(true);
    expect(motion.pointerCancel({ pointerId: 2, now: now() })).toBe(false);
  });

  it("counts a gesture with a lifted pointer as an interaction when its last pointer is cancelled", () => {
    const { motion, now, requestWake } = setup();
    motion.pointerDown({ pointerId: 1 });
    motion.pointerDown({ pointerId: 2 });
    motion.pointerUp({ pointerId: 1, now: now() });

    expect(motion.pointerCancel({ pointerId: 2, now: now() })).toBe(true);
    expect(motion.swinging).toBe(false);
    expect(requestWake).toHaveBeenLastCalledWith(RESUME_DELAY_MS);
  });

  it("does not swing after a cancelled touch once reduced motion was turned on during it", () => {
    const { motion, now } = setup();
    motion.pointerDown({ pointerId: 1 });
    motion.setReducedMotion({ reduced: true, now: now() });
    motion.pointerCancel({ pointerId: 1, now: now() });
    expect(motion.swinging).toBe(false);
  });

  it("eases a key step over 200 ms and holds the swing back for 5 seconds after it", () => {
    const { camera, motion, run, now } = setup();
    motion.key({ action: "turn-right", now: now() });

    run(STEP_DURATION_MS / 2);
    const halfway = azimuth(camera);
    expect(halfway).toBeLessThan(DEFAULT_AZIMUTH);
    expect(halfway).toBeGreaterThan(DEFAULT_AZIMUTH - ANGLE_STEP);

    run(STEP_DURATION_MS / 2 + FRAME_MS);
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH - ANGLE_STEP);

    run(RESUME_DELAY_MS - STEP_DURATION_MS - 4 * FRAME_MS);
    expect(motion.swinging).toBe(false);
    run(4 * FRAME_MS + RETURN_DURATION_MS + FRAME_MS);
    expect(motion.swinging).toBe(true);
  });

  it("adds up quick key presses from where the last step was going", () => {
    const { camera, motion, run, now } = setup();
    motion.key({ action: "turn-left", now: now() });
    run(FRAME_MS);
    motion.key({ action: "turn-left", now: now() });
    run(STEP_DURATION_MS + FRAME_MS);
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH + 2 * ANGLE_STEP);
  });

  it("makes key steps instant under reduced motion", () => {
    const { camera, motion, now } = setup({ reducedMotion: true });
    motion.key({ action: "turn-right", now: now() });
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH - ANGLE_STEP);
  });

  it("does not schedule a swing after interaction under reduced motion", () => {
    const { motion, run, now, requestWake } = setup({ reducedMotion: true });
    motion.key({ action: "zoom-in", now: now() });
    expect(requestWake).not.toHaveBeenCalled();
    run(RESUME_DELAY_MS + RETURN_DURATION_MS + 100);
    expect(motion.swinging).toBe(false);
  });

  it("brings the camera and the box back to the default view on Home", () => {
    const { camera, turntable, motion, run, now } = setup();
    run(1_500);
    motion.key({ action: "turn-left", now: now() });
    motion.key({ action: "tilt-down", now: now() });
    run(STEP_DURATION_MS + FRAME_MS);

    motion.key({ action: "reset", now: now() });
    run(STEP_DURATION_MS + FRAME_MS);
    expect(camera.position.x).toBeCloseTo(3);
    expect(camera.position.y).toBeCloseTo(2.1);
    expect(camera.position.z).toBeCloseTo(6.2);
    expect(turntable.rotation.y).toBeCloseTo(REST_YAW);
  });

  it("snaps to the rest yaw when reduced motion is turned on mid-swing, and swings again when it is off", () => {
    const { turntable, motion, run, now } = setup();
    run(1_000);
    expect(turntable.rotation.y).not.toBeCloseTo(REST_YAW);
    motion.setReducedMotion({ reduced: true, now: now() });
    expect(motion.swinging).toBe(false);
    expect(turntable.rotation.y).toBe(REST_YAW);
    expect(run(1_000)).toBe(false);
    expect(turntable.rotation.y).toBe(REST_YAW);

    motion.setReducedMotion({ reduced: false, now: now() });
    run(RETURN_DURATION_MS + 2 * FRAME_MS);
    expect(motion.swinging).toBe(true);
  });

  it("waits out the resume delay of a recent interaction when reduced motion is turned off", () => {
    const { motion, run, now, requestWake } = setup({ reducedMotion: true });
    motion.key({ action: "turn-right", now: now() });
    run(2_000);

    const offAt = now();
    motion.setReducedMotion({ reduced: false, now: offAt });
    expect(requestWake).toHaveBeenLastCalledWith(RESUME_DELAY_MS - 2_000);
    run(RESUME_DELAY_MS - 2_000 - 2 * FRAME_MS);
    expect(motion.swinging).toBe(false);

    run(RETURN_DURATION_MS + 4 * FRAME_MS);
    expect(motion.swinging).toBe(true);
  });

  it("returns at once when reduced motion is turned off after the resume delay has passed", () => {
    const { motion, run, now, requestWake } = setup({ reducedMotion: true });
    motion.key({ action: "turn-right", now: now() });
    run(RESUME_DELAY_MS + 100);

    motion.setReducedMotion({ reduced: false, now: now() });
    expect(requestWake).not.toHaveBeenCalled();
    run(RETURN_DURATION_MS + 2 * FRAME_MS);
    expect(motion.swinging).toBe(true);
  });

  it("finishes a running step at once when reduced motion is turned on", () => {
    const { camera, motion, run, now } = setup();
    motion.key({ action: "turn-right", now: now() });
    run(FRAME_MS);
    motion.setReducedMotion({ reduced: true, now: now() });
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH - ANGLE_STEP);
  });

  it("stops the trackball's drift when a key step starts, so the step lands on its view", () => {
    const { camera, controls, motion, run, now } = setup({ autoSwing: false });
    // A drag left the trackball drifting: each advance turns the camera a little more.
    let drift = 0.01;
    controls.advance.mockImplementation(() => {
      camera.position.applyAxisAngle(camera.up, drift);
    });
    controls.stopMomentum.mockImplementation(() => {
      drift = 0;
    });

    motion.key({ action: "turn-right", now: now() });
    run(STEP_DURATION_MS + 10 * FRAME_MS);

    expect(controls.stopMomentum).toHaveBeenCalled();
    expect(azimuth(camera)).toBeCloseTo(DEFAULT_AZIMUTH - ANGLE_STEP);
  });

  it("ignores a view key while a pointer is held, so the drag keeps the camera", () => {
    const { camera, controls, motion, run, now } = setup({ autoSwing: false });
    motion.pointerDown({ pointerId: 1 });
    run(FRAME_MS);
    const held = azimuth(camera);
    controls.advance.mockClear();

    motion.key({ action: "turn-right", now: now() });
    run(STEP_DURATION_MS + FRAME_MS);

    expect(azimuth(camera)).toBeCloseTo(held);
    expect(controls.stopMomentum).not.toHaveBeenCalled();
    // The trackball still follows the drag on every frame.
    expect(controls.advance).toHaveBeenCalledTimes(
      Math.ceil((STEP_DURATION_MS + FRAME_MS) / FRAME_MS)
    );

    // Once the pointer lifts, keys step again.
    motion.pointerUp({ pointerId: 1, now: now() });
    motion.key({ action: "turn-right", now: now() });
    run(STEP_DURATION_MS + FRAME_MS);
    expect(azimuth(camera)).toBeCloseTo(held - ANGLE_STEP);
  });

  it("reports a camera the trackball is still drifting as active", () => {
    const { camera, controls, motion, now } = setup({ autoSwing: false });
    controls.advance.mockImplementation(() => {
      camera.position.x += 0.01;
    });
    expect(motion.frame({ now: now() + FRAME_MS, deltaMs: FRAME_MS })).toBe(
      true
    );
    controls.advance.mockImplementation(() => {});
    motion.frame({ now: now() + 2 * FRAME_MS, deltaMs: FRAME_MS });
    expect(motion.frame({ now: now() + 3 * FRAME_MS, deltaMs: FRAME_MS })).toBe(
      false
    );
  });
  it("turns from no higher than the tilt limit when a drag left the camera almost straight above", () => {
    const { camera, motion, now } = setup({ reducedMotion: true });
    // A drag up to the pole leaves the camera there with its up along the view's top edge.
    camera.position.set(0.004, 7, 0.003);
    camera.up.set(0, 0, -1);
    const dragged = azimuth(camera);

    motion.key({ action: "turn-right", now: now() });
    const { x, y, z } = camera.position;
    const view = viewOf({ x, y, z });
    expect(view.elevation).toBeCloseTo(TILT_LIMIT);
    expect(view.azimuth).toBeCloseTo(dragged - ANGLE_STEP);
    expect(view.distance).toBeCloseTo(7);
  });

  it("zooms from no lower than the tilt limit when a drag left the camera almost straight below", () => {
    const { camera, motion, now } = setup({ reducedMotion: true });
    camera.position.set(0.003, -7, -0.004);
    camera.up.set(0, 0, 1);

    motion.key({ action: "zoom-in", now: now() });
    const { x, y, z } = camera.position;
    expect(viewOf({ x, y, z }).elevation).toBeCloseTo(-TILT_LIMIT);
  });

  it("tilts from no higher than the tilt limit when a drag left the camera almost straight above", () => {
    const { camera, motion, now } = setup({ reducedMotion: true });
    camera.position.set(0.004, 7, 0.003);
    camera.up.set(0, 0, -1);

    motion.key({ action: "tilt-down", now: now() });
    const top = camera.position.clone();
    expect(viewOf(top).elevation).toBeCloseTo(TILT_LIMIT);

    motion.key({ action: "tilt-up", now: now() });
    const lowered = camera.position.clone();
    expect(viewOf(lowered).elevation).toBeCloseTo(TILT_LIMIT - ANGLE_STEP);
  });

  it("eases back from a camera dragged over the top without whipping round", () => {
    const { camera, motion, now, run } = setup({ autoSwing: false });
    // Past the pole and coming down behind, so the box is upside down on screen.
    camera.position.set(-1.5, 5, -4.7);
    camera.up.set(0, -0.98, 0.2).normalize();
    camera.lookAt(0, 0, 0);

    motion.key({ action: "reset", now: now() });
    const start = camera.quaternion.clone();
    const turned: number[] = [];
    let previous = start.clone();
    for (let elapsed = 0; elapsed <= STEP_DURATION_MS; elapsed += FRAME_MS) {
      run(FRAME_MS);
      turned.push(previous.angleTo(camera.quaternion));
      previous = camera.quaternion.clone();
    }
    const total = turned.reduce((sum, angle) => sum + angle, 0);
    // The whole way is the shortest turn between the two poses, no more.
    expect(total).toBeCloseTo(start.angleTo(previous), 5);
    expect(camera.up.toArray()).toEqual([0, 1, 0]);
    expect(camera.position.x).toBeCloseTo(3);
  });

  it("eases a turn between level views round the box at one height", () => {
    const { camera, motion, now, run } = setup({ autoSwing: false });
    for (let press = 0; press < 6; press += 1) {
      motion.key({ action: "turn-left", now: now() });
    }
    const up = new PerspectiveCamera().up;
    for (let elapsed = 0; elapsed < STEP_DURATION_MS; elapsed += FRAME_MS) {
      run(FRAME_MS);
      expect(camera.position.y).toBeCloseTo(2.1);
      const level = new PerspectiveCamera();
      level.position.copy(camera.position);
      level.up.copy(up);
      level.lookAt(0, 0, 0);
      expect(
        new Quaternion().copy(level.quaternion).angleTo(camera.quaternion)
      ).toBeLessThan(1e-6);
    }
  });

  it("keeps a default view mounted too far away within the trackball's reach", () => {
    const { camera, motion, now } = setup({
      reducedMotion: true,
      position: { x: 0, y: 3, z: 20 },
    });
    motion.key({ action: "reset", now: now() });
    expect(camera.position.length()).toBeCloseTo(MAX_DISTANCE);
    const { x, y, z } = camera.position;
    expect(viewOf({ x, y, z }).elevation).toBeCloseTo(Math.atan2(3, 20));
  });

  it("keeps a default view mounted too close within the trackball's reach", () => {
    const { camera, motion, now } = setup({
      reducedMotion: true,
      position: { x: 0, y: 0, z: 1 },
    });
    motion.key({ action: "reset", now: now() });
    expect(camera.position.length()).toBeCloseTo(MIN_DISTANCE);
  });
  it.each([
    { label: "at once under reduced motion", reducedMotion: true },
    { label: "after its ease", reducedMotion: false },
  ])(
    "brings back the default view from a camera left non-finite, $label",
    ({ reducedMotion }) => {
      const { camera, turntable, motion, run, now } = setup({
        autoSwing: false,
        reducedMotion,
      });
      camera.position.set(Number.NaN, Number.POSITIVE_INFINITY, 0);
      camera.up.set(Number.NaN, 0, 0);
      turntable.rotation.y = 2;

      motion.key({ action: "reset", now: now() });
      run(STEP_DURATION_MS + FRAME_MS);
      expect(camera.position.x).toBeCloseTo(3);
      expect(camera.position.y).toBeCloseTo(2.1);
      expect(camera.position.z).toBeCloseTo(6.2);
      expect(camera.up.x).toBeCloseTo(0);
      expect(camera.up.y).toBeCloseTo(1);
      expect(camera.up.z).toBeCloseTo(0);
      expect(turntable.rotation.y).toBeCloseTo(REST_YAW);
    }
  );
});
