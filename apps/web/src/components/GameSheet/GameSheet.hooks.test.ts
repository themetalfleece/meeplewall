import { afterEach, describe, expect, it } from "vitest";
import {
  forgetSharedSlowVerdicts,
  isSharedSlowVerdict,
} from "./GameSheet.hooks";

afterEach(() => {
  forgetSharedSlowVerdicts();
});

describe("isSharedSlowVerdict", () => {
  it("counts a verdict shared while the other renderer draws, or drew when the probe started", () => {
    expect(
      isSharedSlowVerdict({
        isOtherDrawing: true,
        wasOtherDrawingAtStart: false,
      })
    ).toBe(true);
    forgetSharedSlowVerdicts();
    expect(
      isSharedSlowVerdict({
        isOtherDrawing: false,
        wasOtherDrawingAtStart: true,
      })
    ).toBe(true);
  });

  it("counts a verdict alone as its own until one this visit was shared, and every one after as shared", () => {
    expect(
      isSharedSlowVerdict({
        isOtherDrawing: false,
        wasOtherDrawingAtStart: false,
      })
    ).toBe(false);

    isSharedSlowVerdict({
      isOtherDrawing: true,
      wasOtherDrawingAtStart: false,
    });

    expect(
      isSharedSlowVerdict({
        isOtherDrawing: false,
        wasOtherDrawingAtStart: false,
      })
    ).toBe(true);
  });
});
