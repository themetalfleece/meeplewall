import { describe, expect, it } from "vitest";
import {
  canvasBand,
  frameSlot,
  screenOffsetOf,
  WALL_FOV_DEGREES,
} from "./wallFraming.js";

const CANVAS = { width: 1000, height: 800 };
const FACE = { width: 2, height: 3, halfDepth: 0.35 };
const ROOM = { x: 0.2, y: 0.1 };

describe("frameSlot", () => {
  it("grows the slot by its turning room and flips it to WebGL's bottom-left origin", () => {
    const frame = frameSlot({
      slot: { left: 100, top: 200, width: 200, height: 300 },
      canvas: CANVAS,
      face: FACE,
      room: ROOM,
    });
    const marginX = ROOM.x * 200;
    const marginY = ROOM.y * 300;

    expect(frame?.viewport).toEqual({
      x: 100 - marginX,
      y: 800 - (200 - marginY + 300 + 2 * marginY),
      width: 200 + 2 * marginX,
      height: 300 + 2 * marginY,
    });
    expect(frame?.scissor).toEqual(frame?.viewport);
    expect(frame?.aspect).toBeCloseTo(
      (200 + 2 * marginX) / (300 + 2 * marginY)
    );
  });

  it("stands the camera where the face fills the slot exactly", () => {
    const frame = frameSlot({
      slot: { left: 100, top: 200, width: 200, height: 300 },
      canvas: CANVAS,
      face: FACE,
      room: ROOM,
    });
    if (!frame) throw new Error("The slot is on the canvas.");
    const distance = frame.cameraZ - FACE.halfDepth;
    const visibleAtFace =
      2 * distance * Math.tan((WALL_FOV_DEGREES * Math.PI) / 360);
    const facePixels = (FACE.height / visibleAtFace) * frame.viewport.height;

    expect(facePixels).toBeCloseTo(300);
  });

  it("cuts the scissor to the canvas for a slot half off it, keeping the viewport whole", () => {
    const frame = frameSlot({
      slot: { left: -50, top: -100, width: 200, height: 300 },
      canvas: CANVAS,
      face: FACE,
      room: ROOM,
    });

    if (!frame) throw new Error("The slot is partly on the canvas.");
    expect(frame.viewport.x).toBeLessThan(0);
    expect(frame.scissor.x).toBe(0);
    expect(frame.scissor.y + frame.scissor.height).toBe(800);
  });

  it("frames nothing for a slot off the canvas or an empty one", () => {
    expect(
      frameSlot({
        slot: { left: 100, top: 2000, width: 200, height: 300 },
        canvas: CANVAS,
        face: FACE,
        room: ROOM,
      })
    ).toBeNull();
    expect(
      frameSlot({
        slot: { left: 100, top: 100, width: 0, height: 300 },
        canvas: CANVAS,
        face: FACE,
        room: ROOM,
      })
    ).toBeNull();
  });

  it("draws a slot whose turning room alone reaches the canvas", () => {
    expect(
      frameSlot({
        slot: { left: 100, top: 810, width: 200, height: 300 },
        canvas: CANVAS,
        face: FACE,
        room: ROOM,
      })
    ).not.toBeNull();
  });
});

describe("screenOffsetOf", () => {
  it("reads -1 at the top edge, 0 in the middle and 1 at the bottom edge", () => {
    const slot = { left: 0, width: 10, height: 100 };
    expect(
      screenOffsetOf({ slot: { ...slot, top: -50 }, screenHeight: 800 })
    ).toBe(-1);
    expect(
      screenOffsetOf({ slot: { ...slot, top: 350 }, screenHeight: 800 })
    ).toBe(0);
    expect(
      screenOffsetOf({ slot: { ...slot, top: 750 }, screenHeight: 800 })
    ).toBe(1);
    expect(
      screenOffsetOf({ slot: { ...slot, top: 350 }, screenHeight: 0 })
    ).toBe(0);
  });
});

describe("canvasBand", () => {
  const page = { windowHeight: 800, pageHeight: 5000 };

  it("covers the window and a quarter of it past either edge", () => {
    expect(canvasBand({ ...page, windowTop: 1000.4, current: null })).toEqual({
      top: 800,
      height: 1200,
    });
  });

  it("reaches no further than 240 px past a tall window", () => {
    expect(
      canvasBand({
        windowTop: 1000,
        windowHeight: 2000,
        pageHeight: 9000,
        current: null,
      })
    ).toEqual({ top: 760, height: 2480 });
  });

  it("never reaches past the page, which would make it taller", () => {
    expect(canvasBand({ ...page, windowTop: 0, current: null }).top).toBe(0);
    expect(canvasBand({ ...page, windowTop: 4200, current: null })).toEqual({
      top: 3800,
      height: 1200,
    });
    expect(
      canvasBand({
        windowTop: 0,
        windowHeight: 800,
        pageHeight: 900.7,
        current: null,
      })
    ).toEqual({ top: 0, height: 900 });
    expect(
      canvasBand({
        windowTop: 0,
        windowHeight: 800,
        pageHeight: 300,
        current: null,
      })
    ).toEqual({ top: 0, height: 800 });
  });

  it("stays put while the window is well inside it, and moves before the window leaves it", () => {
    const current = { top: 800, height: 1200 };
    expect(canvasBand({ ...page, windowTop: 1090, current })).toBe(current);
    expect(canvasBand({ ...page, windowTop: 910, current })).toBe(current);
    expect(canvasBand({ ...page, windowTop: 1120, current }).top).toBe(920);
    expect(canvasBand({ ...page, windowTop: 880, current }).top).toBe(680);
  });

  it("moves up when the page grows shorter than where it lies", () => {
    expect(
      canvasBand({
        windowTop: 700,
        windowHeight: 800,
        pageHeight: 1500,
        current: { top: 500, height: 1200 },
      })
    ).toEqual({ top: 300, height: 1200 });
  });
});
