import localFont from "next/font/local";
import { clsx } from "clsx";

/*
 * The brand's two families, self-hosted from Fontsource's files so no
 * request leaves the site's origin at build or run time. Next allows only
 * literal options here, so each subset is its own call, limited to its
 * characters by `unicode-range`: Latin, and Latin Extended for the letters in
 * BoardGameGeek's names and credits ("Michał", "Wsiąść"), which loads only on
 * a page that has one and is not preloaded. Comfortaa's Greek subset serves the
 * title card alone (`--ds-font-title-card`), so a Greek name on a card loads
 * it and no other page does. `--ds-font-comfortaa` and
 * `--ds-font-ubuntu` in `Theme/styles/global.css` stack the subsets into one
 * family each, then the faces that stand in for them until they load
 * (`Theme/styles/fallback-fonts.css`), so the swap hardly moves the text. Those are
 * written by hand since `next/font` fits Arial alone, which Android and Linux lack.
 * Only Ubuntu 400 and 500 are loaded, so the body face has no bold.
 */

const comfortaaLatinExt = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/comfortaa/files/comfortaa-latin-ext-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--ds-font-file-comfortaa-latin-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
});

const comfortaaGreek = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/comfortaa/files/comfortaa-greek-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--ds-font-file-comfortaa-greek",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF",
    },
  ],
});

const comfortaaLatin = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--ds-font-file-comfortaa-latin",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
});

const ubuntuLatinExt = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/ubuntu/files/ubuntu-latin-ext-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../node_modules/@fontsource/ubuntu/files/ubuntu-latin-ext-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--ds-font-file-ubuntu-latin-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
});

const ubuntuLatin = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/ubuntu/files/ubuntu-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../node_modules/@fontsource/ubuntu/files/ubuntu-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--ds-font-file-ubuntu-latin",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
});

/**
 * The class names that define the brand's font variables, for the root
 * element of every document (`<html className={fontVariables}>`), which the
 * font role tokens read.
 */
export const fontVariables = clsx(
  comfortaaLatinExt.variable,
  comfortaaGreek.variable,
  comfortaaLatin.variable,
  ubuntuLatinExt.variable,
  ubuntuLatin.variable
);
