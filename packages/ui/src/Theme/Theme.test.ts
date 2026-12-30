import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * The tokens, read from the CSS itself: every semantic colour token resolves
 * in light and dark, every text-on-background pair the components draw
 * meets WCAG AA in both schemes, and the type sizes and tracking are in the
 * units that follow the reader's default font size.
 */

type Tokens = Map<string, string>;
type Rgb = readonly [number, number, number];

const themeDirectory = import.meta.dirname;

function readTheme(path: string): string {
  return readFileSync(join(themeDirectory, path), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    ""
  );
}

/** The custom properties a block of declarations sets, by name. */
function declarationsOf(block: string): Tokens {
  const tokens: Tokens = new Map();

  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(match[1] ?? "", (match[2] ?? "").replace(/\s+/g, " ").trim());
  }

  return tokens;
}

/** The body of the first rule after `selector`, up to its closing brace. */
function blockAfter({ css, selector }: { css: string; selector: string }) {
  const start = css.indexOf(selector);

  if (start < 0) {
    throw new Error(`No rule for ${selector}`);
  }

  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);

  return css.slice(open + 1, close);
}

const primitives = declarationsOf(readTheme("colors/primitive.css"));
const semanticCss = readTheme("colors/semantic.css");
const schemes = {
  light: declarationsOf(blockAfter({ css: semanticCss, selector: ":root," })),
  dark: declarationsOf(
    blockAfter({
      css: semanticCss,
      selector: ':root:not([data-theme="light"])',
    })
  ),
};
const chosenDark = declarationsOf(
  blockAfter({ css: semanticCss, selector: ':root[data-theme="dark"] {' })
);

/** `value` with each `var()` replaced by what it names, `undefined` if any is unset. */
function substitute({
  value,
  scheme,
}: {
  value: string;
  scheme: Tokens;
}): string | undefined {
  let resolved = value;

  for (let depth = 0; depth < 8 && resolved.includes("var("); depth += 1) {
    let missing = false;

    resolved = resolved.replace(
      /var\((--[\w-]+)\)/g,
      (_whole, name: string) => {
        const found = scheme.get(name) ?? primitives.get(name);

        if (found === undefined) {
          missing = true;
          return "";
        }

        return found;
      }
    );

    if (missing) {
      return undefined;
    }
  }

  return resolved.includes("var(") ? undefined : resolved;
}

function rgbOfHex(hex: string): Rgb {
  const digits = hex.slice(1);
  const channel = (offset: number) =>
    Number.parseInt(digits.slice(offset, offset + 2), 16);

  return [channel(0), channel(2), channel(4)];
}

/** An opaque colour as RGB: a hex value, or an sRGB mix of two opaque ones. */
function rgbOf(value: string): Rgb {
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    return rgbOfHex(value);
  }

  const mix =
    /^color-mix\(\s*in srgb,\s*(#[0-9a-f]{6}) (\d+)%,\s*(#[0-9a-f]{6})\s*\)$/i.exec(
      value
    );

  if (mix === null) {
    throw new Error(`Not an opaque colour: ${value}`);
  }

  const share = Number(mix[2]) / 100;
  const [baseRed, baseGreen, baseBlue] = rgbOfHex(mix[1] ?? "");
  const [groundRed, groundGreen, groundBlue] = rgbOfHex(mix[3] ?? "");
  const blend = ({ base, ground }: { base: number; ground: number }) =>
    base * share + ground * (1 - share);

  return [
    blend({ base: baseRed, ground: groundRed }),
    blend({ base: baseGreen, ground: groundGreen }),
    blend({ base: baseBlue, ground: groundBlue }),
  ];
}

function linear(channel: number): number {
  const unit = channel / 255;

  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** The WCAG contrast ratio of two opaque colours. */
function contrast({ first, second }: { first: Rgb; second: Rgb }): number {
  const firstLuminance = luminance(first);
  const secondLuminance = luminance(second);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);

  return (lighter + 0.05) / (darker + 0.05);
}

const BACKGROUNDS = [
  "--ds-page",
  "--ds-header",
  "--ds-surface",
  "--ds-surface-raised",
];

/**
 * Every shelf of a collection, as its tokens name it: `COLLECTION_SHELVES`
 * in `@meeplewall/db/shelves`, in kebab case.
 */
const SHELVES = [
  "owned",
  "preordered",
  "wishlist",
  "want-to-buy",
  "want-to-play",
  "want-in-trade",
  "for-trade",
  "previously-owned",
];

/**
 * Each pair the components draw: text (4.5:1), and the focus ring, field
 * edges, an unfilled control's edge, the accent's edge and the logo's line
 * against what they sit on (3:1, WCAG 1.4.11). Disabled controls are
 * exempt from both. Field edges are `--ds-text-muted`, covered as text;
 * `--ds-border` and `--ds-border-strong` are left out because they only
 * separate regions and edge boxes whose text or fill already identifies
 * them, which 1.4.11 does not require to contrast. A shelf's colour is a
 * fill identified by the text on it, so only that text is held to 4.5:1.
 * A placeholder is held to 3:1: it is an example, and the field's label says
 * what to type.
 */
const PAIRS: { foreground: string; background: string; minimum: number }[] = [
  ...BACKGROUNDS.flatMap((background) => [
    { foreground: "--ds-text", background, minimum: 4.5 },
    { foreground: "--ds-text-muted", background, minimum: 4.5 },
    { foreground: "--ds-focus-ring", background, minimum: 3 },
    { foreground: "--ds-accent", background, minimum: 3 },
    { foreground: "--ds-control-edge", background, minimum: 3 },
    { foreground: "--ds-logo-mark", background, minimum: 3 },
  ]),
  { foreground: "--ds-text", background: "--ds-surface-hover", minimum: 4.5 },
  {
    foreground: "--ds-text-placeholder",
    background: "--ds-surface",
    minimum: 3,
  },
  {
    foreground: "--ds-text-muted",
    background: "--ds-surface-hover",
    minimum: 4.5,
  },
  // An icon's line is the text colour around it (`--ds-icon-stroke` is
  // `currentColor`), drawn over the icon's tint.
  { foreground: "--ds-text", background: "--ds-icon-fill", minimum: 3 },
  { foreground: "--ds-on-accent", background: "--ds-accent", minimum: 4.5 },
  {
    foreground: "--ds-on-accent",
    background: "--ds-accent-hover",
    minimum: 4.5,
  },
  {
    foreground: "--ds-success-text",
    background: "--ds-success-surface",
    minimum: 4.5,
  },
  { foreground: "--ds-tag-text", background: "--ds-tag-surface", minimum: 4.5 },
  // Text on the box's scene, such as a caption over the canvas, the muted
  // line saying why the box is flat, and the focused box's ring.
  { foreground: "--ds-text", background: "--ds-box-scene", minimum: 4.5 },
  {
    foreground: "--ds-text-muted",
    background: "--ds-box-scene",
    minimum: 4.5,
  },
  { foreground: "--ds-focus-ring", background: "--ds-box-scene", minimum: 3 },
  ...SHELVES.map((shelf) => ({
    foreground: `--ds-on-shelf-${shelf}`,
    background: `--ds-shelf-${shelf}`,
    minimum: 4.5,
  })),
];

describe("contrast", () => {
  it("rates black on white 21:1 and a colour on itself 1:1", () => {
    expect(
      contrast({ first: rgbOf("#000000"), second: rgbOf("#ffffff") })
    ).toBeCloseTo(21);
    expect(
      contrast({ first: rgbOf("#e8574c"), second: rgbOf("#e8574c") })
    ).toBeCloseTo(1);
  });
});

describe("the semantic colour tokens", () => {
  it("set the same roles in light and dark", () => {
    expect([...schemes.dark.keys()].sort()).toEqual(
      [...schemes.light.keys()].sort()
    );
  });

  it("hold the same dark values whether the system or the theme control asks", () => {
    expect(Object.fromEntries(chosenDark)).toEqual(
      Object.fromEntries(schemes.dark)
    );
  });

  it("give every shelf a colour and the text drawn on it", () => {
    const shelfTokens = [...schemes.light.keys()]
      .filter((token) => token.includes("shelf-"))
      .sort();

    expect(shelfTokens).toEqual(
      SHELVES.flatMap((shelf) => [
        `--ds-shelf-${shelf}`,
        `--ds-on-shelf-${shelf}`,
      ]).sort()
    );
  });

  for (const [name, scheme] of Object.entries(schemes)) {
    it(`each resolve to defined tokens in ${name}`, () => {
      const unresolved = [...scheme]
        .filter(([, value]) => substitute({ value, scheme }) === undefined)
        .map(([token]) => token);

      expect(unresolved).toEqual([]);
    });

    it(`meet AA for every pair the components draw in ${name}`, () => {
      const failures = PAIRS.flatMap(({ foreground, background, minimum }) => {
        const ratio = contrast({
          first: rgbOf(
            substitute({ value: `var(${foreground})`, scheme }) ?? ""
          ),
          second: rgbOf(
            substitute({ value: `var(${background})`, scheme }) ?? ""
          ),
        });

        return ratio >= minimum
          ? []
          : [`${foreground} on ${background}: ${ratio.toFixed(2)}`];
      });

      expect(failures).toEqual([]);
    });

    it(`size every band's dots in pixels in ${name}, so they keep their size however wide the band is`, () => {
      const bands = [...scheme].filter(([token]) =>
        token.startsWith("--ds-band")
      );
      const relative = bands.flatMap(([token, value]) =>
        [...value.matchAll(/\)\s+0\s+(\S+)\s*,\s*transparent\s+([^\s)]+)/g)]
          .flatMap((stop) => [stop[1] ?? "", stop[2] ?? ""])
          .filter((size) => !size.endsWith("px"))
          .map((size) => `${token}: ${size}`)
      );

      expect(bands.length).toBeGreaterThan(0);
      expect(relative).toEqual([]);
    });
  }
});

/** The root font size most browsers ship with, in px. */
const DEFAULT_ROOT_PX = 16;

/** Twice that, a reader who doubles the default. */
const LARGER_ROOT_PX = 32;

/** A font size in `rem` as px at a root of `rootPx`, else `undefined`. */
function pxAtRoot({
  value,
  rootPx,
}: {
  value: string;
  rootPx: number;
}): number | undefined {
  const rem = /^(\d*\.?\d+)rem$/.exec(value);

  if (rem === null) {
    return undefined;
  }

  return Number(rem[1]) * rootPx;
}

describe("the type tokens", () => {
  const sizes = declarationsOf(readTheme("sizes/primitive.css"));
  const roles = declarationsOf(readTheme("sizes/semantic.css"));

  // Every step is in rem, so each doubles with the root.
  it.each([
    ["--ds-font-size-sm", 14, 28],
    ["--ds-font-size-md", 16, 32],
    ["--ds-font-size-lg", 20, 40],
    ["--ds-font-size-xl", 32, 64],
  ])(
    "set %s to %ipx at a 16px root and %ipx at a 32px root",
    (token, usualPx, largerPx) => {
      const value = sizes.get(token) ?? "";

      expect(pxAtRoot({ value, rootPx: DEFAULT_ROOT_PX })).toBe(usualPx);
      expect(pxAtRoot({ value, rootPx: LARGER_ROOT_PX })).toBe(largerPx);
    }
  );

  // C1's tracking: -0.01em for titles, -0.02em for the wordmark.
  it.each([
    ["--ds-tracking-title", "-0.01em"],
    ["--ds-tracking-section", "-0.01em"],
    ["--ds-tracking-logo", "-0.02em"],
  ])("set %s to the brand's %s", (token, value) => {
    expect(roles.get(token)).toBe(value);
  });
});

describe("the faces that stand in for the brand's fonts", () => {
  const faces = [
    ...readTheme("styles/fallback-fonts.css").matchAll(
      /font-family: "([^"]+)";\s*font-weight: (\d+);/g
    ),
  ].map((match) => `${match[1]} ${match[2]}`);
  const fonts = declarationsOf(
    blockAfter({ css: readTheme("styles/global.css"), selector: ":root" })
  );

  it.each([
    ["--ds-font-comfortaa", "Comfortaa", ["700"]],
    ["--ds-font-ubuntu", "Ubuntu", ["400", "500"]],
  ])(
    "come after the font itself in %s, in each weight it has",
    (token, brand, weights) => {
      const names = [`${brand} over Arial`, `${brand} over Roboto`];

      expect(fonts.get(token)).toMatch(
        new RegExp(`"${brand}"\\), "${names[0]}", "${names[1]}"$`)
      );
      for (const name of names) {
        for (const weight of weights) {
          expect(faces).toContain(`${name} ${weight}`);
        }
      }
    }
  );
});
