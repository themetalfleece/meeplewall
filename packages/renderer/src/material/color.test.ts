import { afterEach, describe, expect, it, vi } from "vitest";
import { cssColorBytes, parseHexColor, shadeHexColor } from "./color.js";

afterEach(() => {
  vi.restoreAllMocks();
});

/** Silences three's warning for a colour it cannot parse. */
function quietThree(): void {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
}

describe("parseHexColor", () => {
  it("parses a six-digit colour", () => {
    expect(parseHexColor("#182828")).toEqual([0x18, 0x28, 0x28]);
  });

  it("parses a three-digit colour by doubling each digit", () => {
    expect(parseHexColor("#0af")).toEqual([0x00, 0xaa, 0xff]);
  });

  it("ignores case and surrounding whitespace", () => {
    expect(parseHexColor("  #FFfFff ")).toEqual([255, 255, 255]);
  });

  it.each(["", "182828", "#18282", "#1828280", "#ggg", "rgb(0, 0, 0)", "teal"])(
    'rejects "%s"',
    (input) => {
      expect(() => parseHexColor(input)).toThrow(SyntaxError);
    }
  );
});

describe("shadeHexColor", () => {
  it("multiplies each channel and writes six digits", () => {
    expect(shadeHexColor({ hex: "#c4473d", factor: 0.6 })).toBe("#762b25");
  });

  it("expands a three-digit colour", () => {
    expect(shadeHexColor({ hex: "#fff", factor: 0.5 })).toBe("#808080");
  });

  it("keeps a channel within a byte", () => {
    expect(shadeHexColor({ hex: "#808080", factor: 3 })).toBe("#ffffff");
    expect(shadeHexColor({ hex: "#0a0a0a", factor: 0 })).toBe("#000000");
  });

  it("shades a named or functional colour", () => {
    expect(shadeHexColor({ hex: "coral", factor: 0.5 })).toBe("#804028");
    expect(shadeHexColor({ hex: "rgb(200, 100, 50)", factor: 0.5 })).toBe(
      "#643219"
    );
  });

  it("returns a colour it cannot read unshaded instead of throwing", () => {
    quietThree();
    expect(shadeHexColor({ hex: "oklch(0.6 0.1 30)", factor: 0.6 })).toBe(
      "oklch(0.6 0.1 30)"
    );
    expect(shadeHexColor({ hex: "", factor: 0.6 })).toBe("");
  });
});

describe("cssColorBytes", () => {
  it("reads hex exactly", () => {
    expect(cssColorBytes("#c4473d")).toEqual([0xc4, 0x47, 0x3d]);
    expect(cssColorBytes(" #0af ")).toEqual([0x00, 0xaa, 0xff]);
  });

  it("reads a padded named or functional colour", () => {
    expect(cssColorBytes(" coral ")).toEqual([255, 127, 80]);
    expect(cssColorBytes(" rgb(1, 2, 3)\n")).toEqual([1, 2, 3]);
  });

  it("reads a named colour, rgb() and hsl()", () => {
    expect(cssColorBytes("coral")).toEqual([255, 127, 80]);
    expect(cssColorBytes("rgb(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(cssColorBytes("hsl(0, 100%, 50%)")).toEqual([255, 0, 0]);
  });

  it.each(["", "   ", "not-a-colour", "oklch(0.6 0.1 30)", "#gggggg"])(
    'returns null for "%s"',
    (input) => {
      quietThree();
      expect(cssColorBytes(input)).toBeNull();
    }
  );
});
