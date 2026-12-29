import { Euler, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { layoutPackage, type PackageLayout } from "../model/packageLayout.js";
import { frameSlot, WALL_FOV_DEGREES } from "./wallFraming.js";
import {
  COLUMN_DRIFT,
  COLUMN_LIFT_YAW,
  COLUMN_PITCH,
  COLUMN_YAW,
  facingFace,
  GRID_LIFT_YAW,
  LIFT_MS,
  showsSpine,
  stepLift,
  TURN_ROOM_SLACK,
  turnRoom,
  wallPose,
} from "./wallPose.js";

const PORTRAIT_BOX = layoutPackage({
  shape: { kind: "box" },
  size: { width: 220, height: 300, depth: 70 },
  coverAspect: 0.7,
  titleCardFront: false,
});
const LANDSCAPE_BOX = layoutPackage({
  shape: { kind: "box" },
  size: { width: 300, height: 220, depth: 70 },
  coverAspect: 1.4,
  titleCardFront: false,
});
const TUBE = layoutPackage({
  shape: { kind: "tube", diameter: 80, height: 300 },
  size: { width: 80, height: 300, depth: 80 },
  coverAspect: 1,
  titleCardFront: false,
});
const ROUND_TIN = layoutPackage({
  shape: { kind: "round-tin", diameter: 120, height: 40 },
  size: { width: 120, height: 120, depth: 40 },
  coverAspect: 1,
  titleCardFront: false,
});
const FOIL_BAG = layoutPackage({
  shape: { kind: "foil-bag" },
  size: { width: 180, height: 250, depth: 30 },
  coverAspect: 0.72,
  titleCardFront: false,
});

function pose({
  view,
  layout = PORTRAIT_BOX,
  screenOffset = 0,
  lift = 0,
  reducedMotion = false,
}: {
  view: "column" | "grid" | "spine";
  layout?: PackageLayout;
  screenOffset?: number;
  lift?: number;
  reducedMotion?: boolean;
}) {
  return wallPose({ view, layout, screenOffset, lift, reducedMotion });
}

describe("wallPose in the column", () => {
  it("turns a box a little to the side and back in the middle of the screen", () => {
    expect(pose({ view: "column" })).toEqual({
      pitch: COLUMN_PITCH,
      yaw: COLUMN_YAW,
      roll: 0,
    });
  });

  it("drifts the turn as the box crosses the screen, and no further off it", () => {
    expect(pose({ view: "column", screenOffset: -1 }).yaw).toBeCloseTo(
      COLUMN_YAW + COLUMN_DRIFT
    );
    expect(pose({ view: "column", screenOffset: 1 }).yaw).toBeCloseTo(
      COLUMN_YAW - COLUMN_DRIFT
    );
    expect(pose({ view: "column", screenOffset: 3 }).yaw).toBeCloseTo(
      COLUMN_YAW - COLUMN_DRIFT
    );
  });

  it("turns a lifted box further by the lift, from wherever its drift has it", () => {
    for (const screenOffset of [-1, 0, 1]) {
      const resting = pose({ view: "column", screenOffset }).yaw;

      expect(pose({ view: "column", screenOffset, lift: 0.5 }).yaw).toBeCloseTo(
        resting + COLUMN_LIFT_YAW / 2
      );
      expect(pose({ view: "column", screenOffset, lift: 1 })).toEqual({
        pitch: COLUMN_PITCH,
        yaw: expect.closeTo(resting + COLUMN_LIFT_YAW),
        roll: 0,
      });
    }
  });

  it("keeps the middle turn wherever the box is under reduced motion, lifted or not", () => {
    for (const screenOffset of [-1, -0.4, 0.8]) {
      for (const lift of [0, 1]) {
        expect(
          pose({ view: "column", screenOffset, lift, reducedMotion: true }).yaw
        ).toBe(COLUMN_YAW);
      }
    }
  });
});

describe("wallPose in the grid", () => {
  it("faces a box front on until it is lifted, then turns it by the lift", () => {
    expect(pose({ view: "grid" })).toEqual({ pitch: 0, yaw: 0, roll: 0 });
    expect(pose({ view: "grid", lift: 1 }).yaw).toBe(GRID_LIFT_YAW);
    expect(pose({ view: "grid", lift: 0.5 }).yaw).toBe(GRID_LIFT_YAW / 2);
  });

  it("never turns a box under reduced motion, lifted or not", () => {
    expect(pose({ view: "grid", lift: 1, reducedMotion: true })).toEqual({
      pitch: 0,
      yaw: 0,
      roll: 0,
    });
  });

  it("does not drift with the scroll", () => {
    expect(pose({ view: "grid", screenOffset: 1 }).yaw).toBe(0);
  });
});

describe("wallPose in the spine view", () => {
  it("turns a portrait box's spine to the visitor", () => {
    expect(pose({ view: "spine" })).toEqual({
      pitch: 0,
      yaw: -Math.PI / 2,
      roll: 0,
    });
  });

  it("rolls a landscape box onto its end before turning its spine out", () => {
    expect(pose({ view: "spine", layout: LANDSCAPE_BOX })).toEqual({
      pitch: 0,
      yaw: -Math.PI / 2,
      roll: -Math.PI / 2,
    });
  });

  it("stands a tube, a round tin and a foil bag front out", () => {
    for (const layout of [TUBE, ROUND_TIN, FOIL_BAG]) {
      expect(pose({ view: "spine", layout })).toEqual({
        pitch: 0,
        yaw: 0,
        roll: 0,
      });
      expect(showsSpine({ view: "spine", layout })).toBe(false);
    }
    expect(showsSpine({ view: "spine", layout: PORTRAIT_BOX })).toBe(true);
    expect(showsSpine({ view: "grid", layout: PORTRAIT_BOX })).toBe(false);
  });

  it("holds a spine still under reduced motion and whatever the scroll", () => {
    expect(
      pose({ view: "spine", screenOffset: 1, reducedMotion: true }).yaw
    ).toBe(-Math.PI / 2);
  });
});

describe("facingFace", () => {
  it("shows a box's front in the column and the grid", () => {
    expect(facingFace({ view: "grid", layout: PORTRAIT_BOX })).toEqual({
      width: 2.2,
      height: 3,
      halfDepth: 0.35,
    });
  });

  it("shows a spine its thinnest side wide and its longest tall, a landscape box's too", () => {
    expect(facingFace({ view: "spine", layout: PORTRAIT_BOX })).toEqual({
      width: 0.7,
      height: 3,
      halfDepth: 1.1,
    });
    expect(facingFace({ view: "spine", layout: LANDSCAPE_BOX })).toEqual({
      width: 0.7,
      height: 3,
      halfDepth: 1.1,
    });
  });

  it("shows a tube's and a round tin's front", () => {
    expect(facingFace({ view: "spine", layout: TUBE })).toEqual({
      width: 0.8,
      height: 3,
      halfDepth: 0.4,
    });
    expect(facingFace({ view: "column", layout: ROUND_TIN })).toEqual({
      width: 1.2,
      height: 1.2,
      halfDepth: 0.2,
    });
  });
});

describe("stepLift", () => {
  it("turns all the way in the lift's time, and back", () => {
    expect(stepLift({ lift: 0, lifted: true, deltaMs: LIFT_MS / 2 })).toBe(0.5);
    expect(stepLift({ lift: 0.5, lifted: true, deltaMs: LIFT_MS })).toBe(1);
    expect(stepLift({ lift: 0.25, lifted: false, deltaMs: LIFT_MS })).toBe(0);
  });
});

describe("turnRoom", () => {
  it("gives a near cube at the column's largest turn room for all of it", () => {
    const face = { width: 2, height: 2, halfDepth: 0.95 };
    const yaw = Math.abs(COLUMN_YAW) + COLUMN_DRIFT + Math.abs(COLUMN_LIFT_YAW);
    const span =
      (face.width / 2) * Math.cos(yaw) + face.halfDepth * Math.sin(yaw);

    const room = turnRoom({ view: "column", face });

    expect((0.5 + room.x) * face.width).toBeGreaterThanOrEqual(span);
    expect(span / face.width).toBeGreaterThan(0.65);
  });

  it("gives a lifted grid box room for its turn, and a thin box less than a deep one", () => {
    const thin = turnRoom({
      view: "grid",
      face: { width: 2, height: 3, halfDepth: 0.1 },
    });
    const deep = turnRoom({
      view: "grid",
      face: { width: 2, height: 3, halfDepth: 1 },
    });
    const span =
      1 * Math.cos(Math.abs(GRID_LIFT_YAW)) +
      1 * Math.sin(Math.abs(GRID_LIFT_YAW));

    expect(deep.x).toBeGreaterThan(thin.x);
    expect((0.5 + deep.x) * 2).toBeGreaterThanOrEqual(span);
    expect(deep.y).toBeGreaterThan(TURN_ROOM_SLACK);
  });

  it.each([
    ["a wide, thin box", { width: 3.68, height: 2.4, depth: 0.4 }],
    ["a box twice as wide as tall", { width: 4, height: 2, depth: 0.5 }],
    ["a deep, wide box", { width: 3, height: 1, depth: 0.6 }],
    ["an upright box", { width: 2.2, height: 3, depth: 0.7 }],
    ["a near cube", { width: 2, height: 2, depth: 1.9 }],
  ])(
    "keeps every corner of %s inside its view at every turn of the column",
    (_name, size) => {
      const face = {
        width: size.width,
        height: size.height,
        halfDepth: size.depth / 2,
      };
      const frame = frameSlot({
        slot: {
          left: 200,
          top: 200,
          width: size.width * 40,
          height: size.height * 40,
        },
        canvas: { width: 2000, height: 2000 },
        face,
        room: turnRoom({ view: "column", face }),
      });
      if (frame === null) {
        throw new Error("A slot on the canvas has a frame");
      }
      const camera = new PerspectiveCamera(
        WALL_FOV_DEGREES,
        frame.aspect,
        0.01,
        100
      );
      camera.position.z = frame.cameraZ;
      camera.updateMatrixWorld();

      for (const screenOffset of [-1, 0, 1]) {
        for (const lift of [0, 1]) {
          const { pitch, yaw, roll } = pose({
            view: "column",
            screenOffset,
            lift,
          });
          for (const x of [-1, 1]) {
            for (const y of [-1, 1]) {
              for (const z of [-1, 1]) {
                const seen = new Vector3(
                  (x * size.width) / 2,
                  (y * size.height) / 2,
                  (z * size.depth) / 2
                )
                  .applyEuler(new Euler(pitch, yaw, roll))
                  .project(camera);

                expect(Math.abs(seen.x)).toBeLessThan(1);
                expect(Math.abs(seen.y)).toBeLessThan(1);
              }
            }
          }
        }
      }
    }
  );

  it("gives a front many times as wide as tall a bounded room", () => {
    for (const height of [0.4, 0.3, 0.1]) {
      const room = turnRoom({
        view: "column",
        face: { width: 3, height, halfDepth: 0.15 },
      });

      expect(room.y).toBeGreaterThan(0.5);
      expect(room.y).toBeLessThan(5);
    }
  });

  it("keeps only the slack around a spine, which never turns", () => {
    expect(
      turnRoom({
        view: "spine",
        face: { width: 0.7, height: 3, halfDepth: 1.1 },
      })
    ).toEqual({ x: TURN_ROOM_SLACK, y: TURN_ROOM_SLACK });
  });
});
