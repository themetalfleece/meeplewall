import { STUDIO_EXPOSURE } from "../scene/studio.js";

/**
 * The colour a title card's face is drawn in, so it comes out at its token.
 *
 * The studio lights a face from the room, the key, the rim and the highlight
 * light, then ACES tone maps it, so a face seen front on comes out far lighter
 * than its colour: the owned shelf's #c4473d showed as #ef755f, and its white
 * name fell under 4.5:1. A printed cover is meant to look lit, but a card stands
 * for the page's own colours, and the page sets text on them. So a card face
 * skips the lights and is given the radiance that ACES, at the studio's
 * exposure, maps back to its colour (the inverse below), times a shade that is 1
 * where the face looks straight at the camera and falls off as it turns away, so
 * the box still reads as a solid. The same holds on the stage, whose output pass
 * tone maps, and on the wall, whose material does.
 */

/** A colour as three components. */
export type Rgb = [number, number, number];

/** A 3 by 3 matrix as its three columns, as GLSL's `mat3` takes it. */
type Columns = [Rgb, Rgb, Rgb];

/** three's ACES input matrix (sRGB to the RRT's space), by columns. */
export const ACES_INPUT_COLUMNS: Columns = [
  [0.59719, 0.076, 0.0284],
  [0.35458, 0.90834, 0.13383],
  [0.04823, 0.01566, 0.83777],
];

/** three's ACES output matrix (the ODT's space back to sRGB), by columns. */
export const ACES_OUTPUT_COLUMNS: Columns = [
  [1.60475, -0.10208, -0.00327],
  [-0.53108, 1.10813, -0.07276],
  [-0.07367, -0.00605, 1.07602],
];

/** The coefficients of three's RRT and ODT fit: (v(v + a) - b) / (v(cv + d) + e). */
export const RRT_FIT = {
  a: 0.0245786,
  b: 0.000090537,
  c: 0.983729,
  d: 0.432951,
  e: 0.238081,
} as const;

/** three's ACES divides its exposure by this, for a brighter viewing room. */
export const ACES_EXPOSURE_DIVISOR = 0.6;

/**
 * The brightest a card channel is asked to come out, in linear light, since ACES
 * reaches 1 only at infinite radiance; it shows as 254 of 255.
 */
export const CARD_TONE_CEILING = 0.99;

/** How dark a card face gets once it turns edge on to the camera, as a share of its colour. */
export const CARD_SHADE_FLOOR = 0.62;

function multiply({ columns, vector }: { columns: Columns; vector: Rgb }): Rgb {
  const [first, second, third] = columns;
  return [
    first[0] * vector[0] + second[0] * vector[1] + third[0] * vector[2],
    first[1] * vector[0] + second[1] * vector[1] + third[1] * vector[2],
    first[2] * vector[0] + second[2] * vector[1] + third[2] * vector[2],
  ];
}

function invert(columns: Columns): Columns {
  const [[a, d, g], [b, e, h], [c, f, i]] = columns;
  const determinant =
    a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  // Row-major inverse entries, then read out by columns.
  const rows: Columns = [
    [
      (e * i - f * h) / determinant,
      (c * h - b * i) / determinant,
      (b * f - c * e) / determinant,
    ],
    [
      (f * g - d * i) / determinant,
      (a * i - c * g) / determinant,
      (c * d - a * f) / determinant,
    ],
    [
      (d * h - e * g) / determinant,
      (b * g - a * h) / determinant,
      (a * e - b * d) / determinant,
    ],
  ];
  return [
    [rows[0][0], rows[1][0], rows[2][0]],
    [rows[0][1], rows[1][1], rows[2][1]],
    [rows[0][2], rows[1][2], rows[2][2]],
  ];
}

const ACES_INPUT_INVERSE = invert(ACES_INPUT_COLUMNS);
const ACES_OUTPUT_INVERSE = invert(ACES_OUTPUT_COLUMNS);

function rrtFit(value: number): number {
  const { a, b, c, d, e } = RRT_FIT;
  return (value * (value + a) - b) / (value * (c * value + d) + e);
}

/** The fit's input for an output `value`, the positive root of its quadratic. */
function rrtFitInverse(value: number): number {
  const { a, b, c, d, e } = RRT_FIT;
  const clamped = Math.min(Math.max(value, 0), CARD_TONE_CEILING);
  const quadratic = clamped * c - 1;
  const linear = clamped * d - a;
  const constant = clamped * e + b;
  const root = Math.sqrt(linear * linear - 4 * quadratic * constant);
  return (-linear - root) / (2 * quadratic);
}

function clampUnit(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

/** ACES as three applies it at `exposure`, on linear sRGB. */
export function acesFilmic({
  color,
  exposure,
}: {
  color: Rgb;
  exposure: number;
}): Rgb {
  const scale = exposure / ACES_EXPOSURE_DIVISOR;
  const exposed: Rgb = [color[0] * scale, color[1] * scale, color[2] * scale];
  const fitted = multiply({ columns: ACES_INPUT_COLUMNS, vector: exposed }).map(
    rrtFit
  );
  const [red = 0, green = 0, blue = 0] = multiply({
    columns: ACES_OUTPUT_COLUMNS,
    vector: [fitted[0] ?? 0, fitted[1] ?? 0, fitted[2] ?? 0],
  }).map(clampUnit);
  return [red, green, blue];
}

/**
 * The linear radiance that ACES at `exposure` maps to `target`, a linear sRGB
 * colour, as near as it can: a channel is held under `CARD_TONE_CEILING`, and one
 * the output matrix would need below zero is held at zero.
 */
export function cardRadiance({
  target,
  exposure = STUDIO_EXPOSURE,
}: {
  target: Rgb;
  exposure?: number;
}): Rgb {
  const fitted = multiply({ columns: ACES_OUTPUT_INVERSE, vector: target }).map(
    rrtFitInverse
  );
  const scale = ACES_EXPOSURE_DIVISOR / exposure;
  const [red = 0, green = 0, blue = 0] = multiply({
    columns: ACES_INPUT_INVERSE,
    vector: [fitted[0] ?? 0, fitted[1] ?? 0, fitted[2] ?? 0],
  }).map((channel) => Math.max(channel, 0) * scale);
  return [red, green, blue];
}

/** A card face's shade for how squarely it faces the camera, from 0 (edge on) to 1. */
export function cardShade(facing: number): number {
  const clamped = Math.min(Math.max(facing, 0), 1);
  return CARD_SHADE_FLOOR + (1 - CARD_SHADE_FLOOR) * clamped;
}

function glslNumber(value: number): string {
  const text = value.toPrecision(9);
  return text.includes(".") || text.includes("e") ? text : `${text}.0`;
}

function glslMat3(columns: Columns): string {
  const vectors = columns.map(
    (column) => `vec3(${column.map(glslNumber).join(", ")})`
  );
  return `mat3(${vectors.join(", ")})`;
}

/** The GLSL of `cardRadiance` and `cardShade`, built from the same numbers. */
export const CARD_TONE_GLSL = `
uniform float uCardExposure;
const mat3 CARD_OUTPUT_INVERSE = ${glslMat3(ACES_OUTPUT_INVERSE)};
const mat3 CARD_INPUT_INVERSE = ${glslMat3(ACES_INPUT_INVERSE)};

vec3 cardFitInverse(vec3 value) {
  vec3 clamped = clamp(value, 0.0, ${glslNumber(CARD_TONE_CEILING)});
  vec3 quadratic = clamped * ${glslNumber(RRT_FIT.c)} - 1.0;
  vec3 linear = clamped * ${glslNumber(RRT_FIT.d)} - ${glslNumber(RRT_FIT.a)};
  vec3 constant = clamped * ${glslNumber(RRT_FIT.e)} + ${glslNumber(RRT_FIT.b)};
  vec3 root = sqrt(linear * linear - 4.0 * quadratic * constant);
  return (-linear - root) / (2.0 * quadratic);
}

vec3 cardRadiance(vec3 target) {
  vec3 fitted = cardFitInverse(CARD_OUTPUT_INVERSE * target);
  return max(CARD_INPUT_INVERSE * fitted, 0.0) * (${glslNumber(ACES_EXPOSURE_DIVISOR)} / uCardExposure);
}

float cardShade(float facing) {
  return ${glslNumber(CARD_SHADE_FLOOR)} + ${glslNumber(1 - CARD_SHADE_FLOOR)} * clamp(facing, 0.0, 1.0);
}`;
