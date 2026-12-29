import { Color } from "three";

/** An 8-bit sRGB colour as red, green and blue bytes. */
export type RgbBytes = [red: number, green: number, blue: number];

const SHORT_HEX = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const LONG_HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/**
 * Parses `#rgb` or `#rrggbb`. Throws on anything else; `cssColorBytes` reads
 * other CSS colours and never throws.
 */
export function parseHexColor(hex: string): RgbBytes {
  const trimmed = hex.trim();

  const long = LONG_HEX.exec(trimmed);
  if (long) return [hexByte(long[1]), hexByte(long[2]), hexByte(long[3])];

  const short = SHORT_HEX.exec(trimmed);
  if (short) {
    return [
      hexByte(short[1]?.repeat(2)),
      hexByte(short[2]?.repeat(2)),
      hexByte(short[3]?.repeat(2)),
    ];
  }

  throw new SyntaxError(`Expected a #rgb or #rrggbb colour, got "${hex}"`);
}

function hexByte(digits: string | undefined): number {
  return Number.parseInt(digits ?? "0", 16);
}

/**
 * Reads a CSS colour as bytes: `#rgb` and `#rrggbb` exactly, then whatever
 * three.js parses: a named colour, or the comma-separated `rgb()`, `rgba()`,
 * `hsl()` and `hsla()`. Returns null for one neither reads, such as an empty
 * string, `#rrggbbaa`, the space-separated `rgb(196 71 61)` or `oklch()`, so a
 * caller's colour from a stylesheet never throws out of the mount.
 */
export function cssColorBytes(css: string): RgbBytes | null {
  if (LONG_HEX.test(css.trim()) || SHORT_HEX.test(css.trim()))
    return parseHexColor(css);

  // three leaves the colour untouched when it cannot parse the string.
  const color = new Color(Number.NaN, Number.NaN, Number.NaN).setStyle(
    css.trim()
  );
  if (Number.isNaN(color.r)) return null;

  const hex = color.getHex();
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

/**
 * Multiplies each channel of a CSS colour by `factor`, clamped to a byte, and
 * returns it as `#rrggbb`. A factor under 1 darkens it. A colour `cssColorBytes`
 * cannot read is returned as given, unshaded.
 */
export function shadeHexColor({
  hex,
  factor,
}: {
  hex: string;
  factor: number;
}): string {
  const bytes = cssColorBytes(hex);
  if (!bytes) return hex;

  const channels = bytes.map((channel) =>
    Math.min(255, Math.max(0, Math.round(channel * factor)))
      .toString(16)
      .padStart(2, "0")
  );
  return `#${channels.join("")}`;
}
