import { describe, expect, it } from "vitest";
import {
  handedThumb,
  moveThumb,
  nearerThumb,
  raisedThumb,
  scaleFraction,
  thumbInset,
  valueAtOffset,
} from "./RangeSlider.data";

describe("moveThumb", () => {
  const range = { min: 2, max: 4 };

  it("moves the low thumb within the range", () => {
    expect(moveThumb({ range, thumb: "min", value: 3 })).toEqual({
      min: 3,
      max: 4,
    });
  });

  it("moves the high thumb within the range", () => {
    expect(moveThumb({ range, thumb: "max", value: 2.5 })).toEqual({
      min: 2,
      max: 2.5,
    });
  });

  it("stops the low thumb at the high one", () => {
    expect(moveThumb({ range, thumb: "min", value: 4.5 })).toEqual({
      min: 4,
      max: 4,
    });
  });

  it("stops the high thumb at the low one", () => {
    expect(moveThumb({ range, thumb: "max", value: 1 })).toEqual({
      min: 2,
      max: 2,
    });
  });

  it("lets a thumb reach the other exactly", () => {
    expect(moveThumb({ range, thumb: "min", value: 4 })).toEqual({
      min: 4,
      max: 4,
    });
  });
});

describe("handedThumb", () => {
  it.each([
    { scale: "weight's midpoint", at: 3 },
    { scale: "rating's midpoint", at: 5.5 },
    { scale: "the top of a scale", at: 5 },
  ])(
    "hands a move down from thumbs that meet at $scale to the low thumb",
    ({ at }) => {
      expect(
        handedThumb({
          range: { min: at, max: at },
          thumb: "max",
          value: at - 0.5,
        })
      ).toBe("min");
    }
  );

  it.each([
    { scale: "weight's midpoint", at: 3 },
    { scale: "rating's midpoint", at: 5.5 },
    { scale: "the bottom of a scale", at: 1 },
  ])(
    "hands a move up from thumbs that meet at $scale to the high thumb",
    ({ at }) => {
      expect(
        handedThumb({
          range: { min: at, max: at },
          thumb: "min",
          value: at + 0.5,
        })
      ).toBe("max");
    }
  );

  it("leaves each thumb its own move while the range is open, or the move keeps its side", () => {
    expect(
      handedThumb({ range: { min: 2, max: 4 }, thumb: "max", value: 1 })
    ).toBe("max");
    expect(
      handedThumb({ range: { min: 3, max: 3 }, thumb: "max", value: 3.5 })
    ).toBe("max");
    expect(
      handedThumb({ range: { min: 3, max: 3 }, thumb: "min", value: 2.5 })
    ).toBe("min");
  });
});

describe("raisedThumb", () => {
  const scale = { min: 1, max: 5 };

  it("raises the high thumb while the range is open", () => {
    expect(raisedThumb({ range: { min: 1, max: 5 }, ...scale })).toBe("max");
  });

  it("raises the low thumb when both meet in the lower half, so a drag down widens the range", () => {
    expect(raisedThumb({ range: { min: 2, max: 2 }, ...scale })).toBe("min");
  });

  it("raises the high thumb when both meet in the upper half, so a drag up widens the range", () => {
    expect(raisedThumb({ range: { min: 4, max: 4 }, ...scale })).toBe("max");
  });

  it("raises the high thumb when both meet at the bottom, where only it can move", () => {
    expect(raisedThumb({ range: { min: 1, max: 1 }, ...scale })).toBe("max");
  });

  it("raises the low thumb when both meet at the top, where only it can move", () => {
    expect(raisedThumb({ range: { min: 5, max: 5 }, ...scale })).toBe("min");
  });
});

describe("valueAtOffset", () => {
  const track = { trackSize: 124, thumbSize: 24, min: 1, max: 5, step: 0.5 };

  it.each([
    [0, 1],
    [12, 1],
    [62, 3],
    [70, 3.5],
    [112, 5],
    [124, 5],
  ])("picks, at %s px along, %s", (offset, value) => {
    expect(valueAtOffset({ offset, ...track })).toBe(value);
  });

  it("picks the bottom of the scale on a track no longer than a thumb", () => {
    expect(valueAtOffset({ ...track, offset: 10, trackSize: 24 })).toBe(1);
  });
});

describe("nearerThumb", () => {
  it.each([
    [1.5, "min"],
    [3.5, "max"],
  ] as const)("moves the thumb nearer %s", (value, thumb) => {
    expect(nearerThumb({ range: { min: 2, max: 4 }, value })).toBe(thumb);
  });

  it("moves the low thumb for a press below two that meet, and the high one above", () => {
    expect(nearerThumb({ range: { min: 3, max: 3 }, value: 2 })).toBe("min");
    expect(nearerThumb({ range: { min: 3, max: 3 }, value: 4 })).toBe("max");
  });
});

describe("scaleFraction", () => {
  it.each([
    [1, 0],
    [3, 0.5],
    [5, 1],
  ])("puts %s at %s of the way along 1 to 5", (value, fraction) => {
    expect(scaleFraction({ value, min: 1, max: 5 })).toBe(fraction);
  });

  it("puts every value at the start of a scale with no length", () => {
    expect(scaleFraction({ value: 2, min: 2, max: 2 })).toBe(0);
  });
});

describe("thumbInset", () => {
  it("measures in from the track's end by the thumb's travel", () => {
    expect(thumbInset(0.25)).toBe(
      "calc(var(--ds-slider-thumb-size) / 2 + (100% - var(--ds-slider-thumb-size)) * 0.25)"
    );
  });
});
