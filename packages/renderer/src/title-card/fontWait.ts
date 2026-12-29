/** The part of `document.fonts` a font wait needs. */
export type FontLoading = Pick<FontFaceSet, "check" | "load">;

/**
 * Whether `font` parses as a CSS font shorthand. `FontFaceSet.check` throws a
 * `SyntaxError` for one that does not, such as an empty family. No font loading
 * at all counts as valid, since nothing can tell.
 */
export function isValidFont({
  fonts,
  font,
}: {
  fonts: FontLoading | undefined;
  font: string;
}): boolean {
  if (!fonts) return true;

  return fontStatus({ fonts, font, text: "" }) !== "invalid";
}

/**
 * Calls `draw` once the font is ready, or after `timeoutMs` with a fallback font
 * if it is slower, and calls it again when the font arrives after that. A font
 * that already loaded, or no font loading at all, draws at once. `isCurrent`
 * returning false drops every later call, for a drawing that has since changed
 * or been disposed. A font string the browser cannot parse draws at once and
 * never throws: the caller's drawing then shows whatever font it falls back to.
 */
export function drawWhenFontReady({
  fonts,
  font,
  text,
  timeoutMs,
  isCurrent,
  draw,
}: {
  fonts: FontLoading | undefined;
  /** A CSS font shorthand, such as `700 16px Comfortaa, sans-serif`. */
  font: string;
  /** The text to draw, so only the subsets it needs load. */
  text: string;
  timeoutMs: number;
  isCurrent: () => boolean;
  draw: () => void;
}): void {
  if (!fonts || fontStatus({ fonts, font, text }) !== "pending") {
    draw();
    return;
  }

  const loading = startLoading({ fonts, font, text });
  if (!loading) {
    draw();
    return;
  }

  let drawn = false;
  const timeout = setTimeout(() => {
    if (!isCurrent()) return;

    drawn = true;
    draw();
  }, timeoutMs);
  loading.then(
    () => {
      clearTimeout(timeout);
      if (isCurrent()) draw();
    },
    () => {
      clearTimeout(timeout);
      if (isCurrent() && !drawn) draw();
    }
  );
}

function fontStatus({
  fonts,
  font,
  text,
}: {
  fonts: FontLoading;
  font: string;
  text: string;
}): "loaded" | "pending" | "invalid" {
  try {
    return fonts.check(font, text) ? "loaded" : "pending";
  } catch {
    return "invalid";
  }
}

/** Starts loading the font, or returns null where the browser refuses to at once. */
function startLoading({
  fonts,
  font,
  text,
}: {
  fonts: FontLoading;
  font: string;
  text: string;
}): Promise<FontFace[]> | null {
  try {
    return fonts.load(font, text);
  } catch {
    return null;
  }
}
