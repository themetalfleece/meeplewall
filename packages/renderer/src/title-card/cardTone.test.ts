import { Color, ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { STUDIO_CAMERA, STUDIO_EXPOSURE } from "../scene/studio.js";
import { WALL_FOV_DEGREES } from "../wall/wallFraming.js";
import {
  ACES_EXPOSURE_DIVISOR,
  ACES_INPUT_COLUMNS,
  ACES_OUTPUT_COLUMNS,
  acesFilmic,
  CARD_TONE_CEILING,
  CARD_TONE_GLSL,
  cardRadiance,
  cardShade,
  type Rgb,
  RRT_FIT,
} from "./cardTone.js";

/** Every number in three's ACES tone mapping and its fit, in source order. */
function threeAcesNumbers(): number[] {
  const source = ShaderChunk.tonemapping_pars_fragment;
  const fit = source.slice(
    source.indexOf("vec3 RRTAndODTFit"),
    source.indexOf("vec3 ACESFilmicToneMapping")
  );
  const aces = source.slice(
    source.indexOf("vec3 ACESFilmicToneMapping"),
    source.indexOf("return saturate( color );", source.indexOf("ACESFilmic"))
  );
  const numbers = (text: string) =>
    [...text.replaceAll(/\/\/.*$/gm, "").matchAll(/-?\d+\.\d+/g)].map((match) =>
      Number(match[0])
    );
  return [...numbers(fit), ...numbers(aces)];
}

function linear(hex: string): Rgb {
  const color = new Color(hex);
  return [color.r, color.g, color.b];
}

function hexOf(color: Rgb): string {
  return `#${new Color(color[0], color[1], color[2]).getHexString()}`;
}

/** WCAG's relative luminance of a linear sRGB colour. */
function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast({ first, second }: { first: Rgb; second: Rgb }): number {
  const [light, dark] = [luminance(first), luminance(second)].sort(
    (left, right) => right - left
  );
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/** What a card face of colour `hex` comes out as on screen, facing the camera by `facing`. */
function drawn({ hex, facing }: { hex: string; facing: number }): Rgb {
  const shade = cardShade(facing);
  const [red, green, blue] = linear(hex);
  return acesFilmic({
    color: cardRadiance({ target: [red * shade, green * shade, blue * shade] }),
    exposure: STUDIO_EXPOSURE,
  });
}

describe("cardTone", () => {
  it("inverts the ACES that three applies, number for number", () => {
    expect(threeAcesNumbers()).toEqual([
      RRT_FIT.a,
      RRT_FIT.b,
      RRT_FIT.c,
      RRT_FIT.d,
      RRT_FIT.e,
      ...ACES_INPUT_COLUMNS.flat(),
      ...ACES_OUTPUT_COLUMNS.flat(),
      ACES_EXPOSURE_DIVISOR,
    ]);
  });

  it("brings a card's colours back out at their tokens, seen front on", () => {
    for (const hex of [
      "#c4473d",
      "#ffd36b",
      "#2f6b4f",
      "#3d6fc4",
      "#1a1a1d",
      "#7a3b2e",
    ]) {
      expect(hexOf(drawn({ hex, facing: 1 }))).toBe(hex);
    }
    // ACES reaches white only at infinite radiance, so white ink stops a step short.
    expect(hexOf(drawn({ hex: "#ffffff", facing: 1 }))).toBe("#fefefe");
    expect(CARD_TONE_CEILING).toBeLessThan(1);
  });

  it("keeps a white name at the owned shelf's contrast on the stage at rest and on a wall spine", () => {
    const flat = contrast({
      first: linear("#ffffff"),
      second: linear("#c4473d"),
    });
    const { x, y, z } = STUDIO_CAMERA;
    const stageFacing = z / Math.hypot(x, y, z);
    const wallFacing = Math.cos((WALL_FOV_DEGREES * Math.PI) / 360);

    for (const facing of [1, stageFacing, wallFacing]) {
      const background = drawn({ hex: "#c4473d", facing });
      const ink = drawn({ hex: "#ffffff", facing });
      expect(
        contrast({ first: linear("#ffffff"), second: background })
      ).toBeGreaterThanOrEqual(flat * 0.999);
      expect(contrast({ first: ink, second: background })).toBeGreaterThan(4.5);
    }
  });

  it("darkens a wall spine by under one percent, so a dark name on a light shelf keeps its contrast", () => {
    const wallFacing = Math.cos((WALL_FOV_DEGREES * Math.PI) / 360);
    expect(cardShade(wallFacing)).toBeGreaterThan(0.99);
    expect(cardShade(1)).toBe(1);
  });

  it("builds its shader from the same numbers", () => {
    expect(CARD_TONE_GLSL).toContain("uniform float uCardExposure;");
    expect(CARD_TONE_GLSL).toContain(String(RRT_FIT.e));
    expect(CARD_TONE_GLSL).toContain(String(CARD_TONE_CEILING));
  });
});
