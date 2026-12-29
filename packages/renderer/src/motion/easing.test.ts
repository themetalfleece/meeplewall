import { describe, expect, it } from "vitest";
import { cubicBezier, EASE } from "./easing.js";

describe("cubicBezier", () => {
  it("is linear for control points on the diagonal", () => {
    const linear = cubicBezier({ x1: 0.25, y1: 0.25, x2: 0.75, y2: 0.75 });
    for (const progress of [0.1, 0.3, 0.5, 0.9]) {
      expect(linear(progress)).toBeCloseTo(progress, 5);
    }
  });

  it("matches CSS ease-in-out at its midpoint, by symmetry", () => {
    const easeInOut = cubicBezier({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 });
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 5);
    expect(easeInOut(0.25)).toBeLessThan(0.25);
  });

  it("starts at 0, ends at 1, and clamps progress outside them", () => {
    expect(EASE(0)).toBe(0);
    expect(EASE(1)).toBe(1);
    expect(EASE(-0.5)).toBe(0);
    expect(EASE(1.5)).toBe(1);
  });

  it("eases the brand curve out: well ahead of linear early on, and never past the end", () => {
    expect(EASE(0.25)).toBeGreaterThan(0.5);
    let previous = 0;
    for (let step = 1; step <= 20; step += 1) {
      const value = EASE(step / 20);
      expect(value).toBeGreaterThanOrEqual(previous);
      expect(value).toBeLessThanOrEqual(1);
      previous = value;
    }
  });
});
