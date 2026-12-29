import { describe, expect, it } from "vitest";
import {
  estimatedSquare,
  frontInSquare,
  isOnScreen,
  isSameBox,
  transformBetween,
  translateYOf,
} from "./BoxTravel.data";

const SQUARE = { left: 100, top: 50, width: 400, height: 400 };

describe("frontInSquare", () => {
  it("stands a tall front 60% of the square's width high, centred, as the flat box does", () => {
    expect(frontInSquare({ square: SQUARE, aspect: 0.75 })).toEqual({
      left: 210,
      top: 130,
      width: 180,
      height: 240,
    });
  });

  it("lays a wide front 60% of the square's width across, centred", () => {
    expect(frontInSquare({ square: SQUARE, aspect: 1.5 })).toEqual({
      left: 180,
      top: 170,
      width: 240,
      height: 160,
    });
  });

  it("keeps a front 24 px clear of a short square's top and bottom in all", () => {
    const short = { left: 0, top: 0, width: 400, height: 200 };

    expect(frontInSquare({ square: short, aspect: 1 }).height).toBe(176);
  });
});

describe("transformBetween", () => {
  it("translates the copy's top left onto the target and scales it to the target's size", () => {
    expect(
      transformBetween({
        from: { left: 0, top: 0, width: 100, height: 200 },
        to: { left: 50, top: 60, width: 200, height: 100 },
      })
    ).toBe("translate(50px, 60px) scale(2, 0.5)");
  });
});

describe("isOnScreen", () => {
  const viewport = { viewportWidth: 375, viewportHeight: 812 };

  it("counts a box any part of which shows in the window", () => {
    expect(
      isOnScreen({
        box: { left: 10, top: 800, width: 60, height: 80 },
        ...viewport,
      })
    ).toBe(true);
  });

  it("leaves out a box above, below or beside the window, or with no size", () => {
    for (const box of [
      { left: 10, top: -90, width: 60, height: 80 },
      { left: 10, top: 812, width: 60, height: 80 },
      { left: 375, top: 10, width: 60, height: 80 },
      { left: 10, top: 10, width: 0, height: 0 },
    ]) {
      expect(isOnScreen({ box, ...viewport })).toBe(false);
    }
  });
});

describe("translateYOf", () => {
  it("reads the vertical translation of a 2D or a 3D matrix, and none as 0", () => {
    expect(translateYOf("matrix(1, 0, 0, 1, 0, 324.8)")).toBe(324.8);
    expect(
      translateYOf("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 120, 0, 1)")
    ).toBe(120);
    expect(translateYOf("none")).toBe(0);
  });
});

describe("isSameBox", () => {
  it("takes boxes less than a pixel apart as the same", () => {
    const box = { left: 0, top: 0, width: 10, height: 10 };

    expect(isSameBox({ first: box, second: { ...box, top: 0.5 } })).toBe(true);
    expect(isSameBox({ first: box, second: { ...box, top: 1 } })).toBe(false);
  });
});

describe("estimatedSquare", () => {
  it("puts the square under the sheet's handle bar at the height it settles at, in the box's column beside the details", () => {
    const square = estimatedSquare({
      viewportWidth: 375,
      viewportHeight: 812,
      sheetPercent: 60,
      pagePaddingPx: 16,
      split: null,
    });

    expect(square.left).toBe(16);
    expect(square.top).toBeCloseTo(812 * 0.4 + 32 + 107);
    expect(square.width).toBeCloseTo((343 - 16) * 0.4);
  });

  it("puts the square in the box's column beside the title in the narrowest sheet too", () => {
    const square = estimatedSquare({
      viewportWidth: 320,
      viewportHeight: 568,
      sheetPercent: 60,
      pagePaddingPx: 16,
      split: null,
    });

    expect(square.width).toBeCloseTo((288 - 16) * 0.4);
  });

  it("puts the square at the top of the pane's share of the split's room beside the collection", () => {
    const square = estimatedSquare({
      viewportWidth: 1280,
      viewportHeight: 800,
      sheetPercent: null,
      pagePaddingPx: 16,
      split: {
        top: 64,
        right: 1264,
        roomPx: 1000,
        share: 50,
        panePaddingPx: 8,
        paneEndPaddingPx: 16,
      },
    });

    expect(square.left).toBe(772);
    expect(square.top).toBe(147);
    expect(square.width).toBeCloseTo(440);
    expect(square.height).toBeCloseTo(440);
  });

  it("fits the square between the pane's paddings where they are narrower than its share of the height", () => {
    const square = estimatedSquare({
      viewportWidth: 1280,
      viewportHeight: 1200,
      sheetPercent: null,
      pagePaddingPx: 16,
      split: {
        top: 64,
        right: 1264,
        roomPx: 1000,
        share: 50,
        panePaddingPx: 8,
        paneEndPaddingPx: 16,
      },
    });

    expect(square.width).toBe(476);
  });
});
