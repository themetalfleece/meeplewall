import { describe, expect, it } from "vitest";
import {
  ANGLE_STEP,
  frontFacingYaw,
  isResumeDue,
  MAX_DISTANCE,
  MIN_DISTANCE,
  positionOf,
  RESUME_DELAY_MS,
  SWING_AMPLITUDE,
  SWING_PERIOD_MS,
  SWING_RAMP_MS,
  stepView,
  swingYaw,
  TILT_LIMIT,
  type ViewAngles,
  viewKeyFor,
  viewOf,
} from "./motionMath.js";

const DEGREE = Math.PI / 180;
const NO_MODIFIERS = { ctrlKey: false, metaKey: false, altKey: false };

describe("swingYaw", () => {
  it("starts at the centre", () => {
    expect(swingYaw({ centre: 0.4, elapsedMs: 0 })).toBe(0.4);
  });

  it("reaches 60 degrees one way a quarter swing in, and the other way three quarters in, counted from half its start-up", () => {
    const startUp = SWING_RAMP_MS / 2;
    expect(SWING_AMPLITUDE).toBeCloseTo(60 * DEGREE);
    expect(
      swingYaw({ centre: 0, elapsedMs: startUp + SWING_PERIOD_MS / 4 })
    ).toBeCloseTo(60 * DEGREE);
    expect(
      swingYaw({ centre: 0, elapsedMs: startUp + (3 * SWING_PERIOD_MS) / 4 })
    ).toBeCloseTo(-60 * DEGREE);
  });

  it("never goes past 60 degrees either side of the centre", () => {
    for (let elapsedMs = 0; elapsedMs <= 30_000; elapsedMs += 137) {
      const offset = swingYaw({ centre: 1, elapsedMs }) - 1;
      expect(Math.abs(offset)).toBeLessThanOrEqual(SWING_AMPLITUDE + 1e-12);
    }
  });

  it("swings once every 15.4 seconds, so it follows time and not frames", () => {
    expect(SWING_PERIOD_MS).toBe(15_400);
    expect(swingYaw({ centre: 0, elapsedMs: 2_500 })).toBeCloseTo(
      swingYaw({ centre: 0, elapsedMs: 2_500 + SWING_PERIOD_MS })
    );
  });
});

/** The swing's turning speed at `elapsedMs`, in radians per second. */
function swingSpeed(elapsedMs: number): number {
  const stepMs = 0.5;
  const before = swingYaw({
    centre: 0,
    elapsedMs: Math.max(0, elapsedMs - stepMs),
  });
  const after = swingYaw({ centre: 0, elapsedMs: elapsedMs + stepMs });
  const spanMs = elapsedMs + stepMs - Math.max(0, elapsedMs - stepMs);
  return ((after - before) / spanMs) * 1_000;
}

describe("swingYaw's start", () => {
  /** The full swing's speed through its centre: about 38 degrees a second. */
  const fullSpeed = (2 * Math.PI * SWING_AMPLITUDE) / (SWING_PERIOD_MS / 1_000);

  it("starts from still, not at the full swing's speed through the centre", () => {
    expect(SWING_RAMP_MS).toBe(1_000);
    expect(Math.abs(swingSpeed(0))).toBeLessThan(0.1 * DEGREE);
    expect(Math.abs(swingSpeed(16))).toBeLessThan(0.5 * DEGREE);
  });

  it("speeds up without a jump over its first second, and never past the full swing's speed", () => {
    let previous = swingSpeed(0);
    for (let elapsedMs = 10; elapsedMs <= 2 * SWING_RAMP_MS; elapsedMs += 10) {
      const speed = swingSpeed(elapsedMs);
      // Starting at full speed would jump by the whole 38 degrees a second.
      expect(Math.abs(speed - previous)).toBeLessThan(1 * DEGREE);
      expect(Math.abs(speed)).toBeLessThanOrEqual(fullSpeed + 1e-9);
      previous = speed;
    }
    expect(swingSpeed(SWING_RAMP_MS / 2)).toBeCloseTo(fullSpeed / 2, 2);
  });

  it("runs at the full swing's speed once it is up to speed, through the centre each half swing", () => {
    const startUp = SWING_RAMP_MS / 2;
    expect(
      swingYaw({ centre: 0, elapsedMs: startUp + SWING_PERIOD_MS / 2 })
    ).toBeCloseTo(0);
    expect(swingSpeed(startUp + SWING_PERIOD_MS / 2)).toBeCloseTo(
      -fullSpeed,
      3
    );
    expect(swingSpeed(startUp + SWING_PERIOD_MS)).toBeCloseTo(fullSpeed, 3);
  });
});

describe("frontFacingYaw", () => {
  it("is 0 for a camera straight in front", () => {
    expect(frontFacingYaw({ x: 0, y: 2, z: 6 })).toBe(0);
  });

  it("turns towards a camera off to the right", () => {
    expect(frontFacingYaw({ x: 3, y: 2.1, z: 3 })).toBeCloseTo(Math.PI / 4);
  });
});

describe("isResumeDue", () => {
  it("is due 5 seconds after the last interaction ends, and not a moment before", () => {
    expect(RESUME_DELAY_MS).toBe(5_000);
    expect(
      isResumeDue({ now: 5_999, held: false, lastInteractionEnd: 1_000 })
    ).toBe(false);
    expect(
      isResumeDue({ now: 6_000, held: false, lastInteractionEnd: 1_000 })
    ).toBe(true);
  });

  it("is never due while a pointer is held", () => {
    expect(
      isResumeDue({ now: 60_000, held: true, lastInteractionEnd: 1_000 })
    ).toBe(false);
  });

  it("is never due before any interaction", () => {
    expect(
      isResumeDue({ now: 60_000, held: false, lastInteractionEnd: null })
    ).toBe(false);
  });
});

describe("viewOf and positionOf", () => {
  it("round-trip a camera position", () => {
    const position = { x: 3, y: 2.1, z: 6.2 };
    const back = positionOf(viewOf(position));
    expect(back.x).toBeCloseTo(position.x);
    expect(back.y).toBeCloseTo(position.y);
    expect(back.z).toBeCloseTo(position.z);
  });

  it("reads a camera on the horizon in front as no angle at all", () => {
    expect(viewOf({ x: 0, y: 0, z: 5 })).toEqual({
      azimuth: 0,
      elevation: 0,
      distance: 5,
    });
  });

  it("reads a camera at the origin as zero, not NaN", () => {
    expect(viewOf({ x: 0, y: 0, z: 0 })).toEqual({
      azimuth: 0,
      elevation: 0,
      distance: 0,
    });
  });
});

describe("viewKeyFor", () => {
  it.each([
    ["ArrowLeft", "turn-left"],
    ["ArrowRight", "turn-right"],
    ["ArrowUp", "tilt-up"],
    ["ArrowDown", "tilt-down"],
    ["+", "zoom-in"],
    ["=", "zoom-in"],
    ["-", "zoom-out"],
    ["Home", "reset"],
  ])("maps %s to %s", (key, action) => {
    expect(viewKeyFor({ key, ...NO_MODIFIERS })).toBe(action);
  });

  it.each(["Tab", "Enter", " ", "End", "a", "PageDown"])(
    'leaves "%s" to the page',
    (key) => {
      expect(viewKeyFor({ key, ...NO_MODIFIERS })).toBeNull();
    }
  );

  it.each([
    { ctrlKey: true, metaKey: false, altKey: false },
    { ctrlKey: false, metaKey: true, altKey: false },
    { ctrlKey: false, metaKey: false, altKey: true },
  ])("leaves a key with a modifier to the browser: %o", (modifiers) => {
    expect(viewKeyFor({ key: "+", ...modifiers })).toBeNull();
    expect(viewKeyFor({ key: "ArrowLeft", ...modifiers })).toBeNull();
  });
});

describe("stepView", () => {
  const view: ViewAngles = { azimuth: 0.4, elevation: 0.2, distance: 7 };

  it("turns 15 degrees, Right moving the camera the other way round the box", () => {
    expect(ANGLE_STEP).toBeCloseTo(15 * DEGREE);
    expect(stepView({ view, action: "turn-right" }).azimuth).toBeCloseTo(
      0.4 - 15 * DEGREE
    );
    expect(stepView({ view, action: "turn-left" }).azimuth).toBeCloseTo(
      0.4 + 15 * DEGREE
    );
  });

  it("tilts 15 degrees, Up lowering the camera so the front tilts up", () => {
    expect(stepView({ view, action: "tilt-up" }).elevation).toBeCloseTo(
      0.2 - 15 * DEGREE
    );
    expect(stepView({ view, action: "tilt-down" }).elevation).toBeCloseTo(
      0.2 + 15 * DEGREE
    );
  });

  it("stops a tilt at 60 degrees above or below the horizon", () => {
    const high = { ...view, elevation: 55 * DEGREE };
    expect(stepView({ view: high, action: "tilt-down" }).elevation).toBeCloseTo(
      TILT_LIMIT
    );
    const top = { ...view, elevation: TILT_LIMIT };
    expect(stepView({ view: top, action: "tilt-down" }).elevation).toBe(
      TILT_LIMIT
    );
    const low = { ...view, elevation: -TILT_LIMIT };
    expect(stepView({ view: low, action: "tilt-up" }).elevation).toBe(
      -TILT_LIMIT
    );
  });

  it("zooms by 15%, in and back out to the same distance", () => {
    const closer = stepView({ view, action: "zoom-in" });
    expect(closer.distance).toBeCloseTo(7 * 0.85);
    expect(stepView({ view: closer, action: "zoom-out" }).distance).toBeCloseTo(
      7
    );
  });

  it("keeps zoom within 3.5 to 11", () => {
    const near = { ...view, distance: 3.8 };
    expect(stepView({ view: near, action: "zoom-in" }).distance).toBe(
      MIN_DISTANCE
    );
    const far = { ...view, distance: 10 };
    expect(stepView({ view: far, action: "zoom-out" }).distance).toBe(
      MAX_DISTANCE
    );
  });

  it("changes only the angle a key is for", () => {
    const turned = stepView({ view, action: "turn-left" });
    expect(turned.elevation).toBe(view.elevation);
    expect(turned.distance).toBe(view.distance);
  });
});
