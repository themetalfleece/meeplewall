import { pgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  packageShapeParamsColumn,
  packageShapeParamsSchema,
} from "./package-shape.js";

const OUTLINE_POINTS = [
  [0.1, 0],
  [0.9, 0],
  [1, 1],
  [0, 1],
] as const;

/** Whether the schema accepts a hang tab of the given height fraction. */
function acceptsTabHeight(heightFraction: number): boolean {
  return packageShapeParamsSchema.safeParse({
    hangTab: { url: "/textures/tab.webp", heightFraction },
  }).success;
}

/** Whether the schema accepts a pouch outline of the given aspect. */
function acceptsPouchAspect(aspect: number): boolean {
  return packageShapeParamsSchema.safeParse({
    cutout: "/textures/cutout.webp",
    outline: { aspect, points: OUTLINE_POINTS },
  }).success;
}

describe("packageShapeParamsSchema", () => {
  describe("hang tab height fraction", () => {
    it("accepts a fraction up to the box's full height", () => {
      expect(acceptsTabHeight(0.2)).toBe(true);
      expect(acceptsTabHeight(1)).toBe(true);
    });

    it("refuses a tab taller than the box", () => {
      expect(acceptsTabHeight(1.01)).toBe(false);
      expect(acceptsTabHeight(20)).toBe(false);
    });

    it("refuses a tab with no height", () => {
      expect(acceptsTabHeight(0)).toBe(false);
    });
  });

  describe("pouch outline aspect", () => {
    it("accepts an aspect from 0.1 to 10", () => {
      expect(acceptsPouchAspect(0.1)).toBe(true);
      expect(acceptsPouchAspect(1.8)).toBe(true);
      expect(acceptsPouchAspect(10)).toBe(true);
    });

    it("refuses an aspect wider than 10", () => {
      expect(acceptsPouchAspect(10.01)).toBe(false);
      expect(acceptsPouchAspect(18)).toBe(false);
    });

    it("refuses an aspect narrower than 0.1", () => {
      expect(acceptsPouchAspect(0.09)).toBe(false);
      expect(acceptsPouchAspect(0)).toBe(false);
    });
  });
});

describe("packageShapeParamsColumn", () => {
  const table = pgTable("package_shape_test", {
    params: packageShapeParamsColumn("params"),
  });

  it("reads stored params with an out-of-range tab or aspect as none", () => {
    expect(
      table.params.mapFromDriverValue({
        hangTab: { url: "/textures/tab.webp", heightFraction: 20 },
      })
    ).toBeNull();
    expect(
      table.params.mapFromDriverValue({
        cutout: "/textures/cutout.webp",
        outline: { aspect: 18, points: OUTLINE_POINTS },
      })
    ).toBeNull();
  });

  it("reads stored params within range as they are", () => {
    const stored = {
      hangTab: { url: "/textures/tab.webp", heightFraction: 0.2 },
    };

    expect(table.params.mapFromDriverValue(stored)).toEqual(stored);
  });

  it("refuses to write a tab taller than the box", () => {
    expect(() =>
      table.params.mapToDriverValue({
        hangTab: { url: "/textures/tab.webp", heightFraction: 20 },
      })
    ).toThrow(/heightFraction/);
  });
});
