import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  drawWhenFontReady,
  type FontLoading,
  isValidFont,
} from "./fontWait.js";

const FONT = "700 16px Comfortaa, sans-serif";

function fontsLoading({ loaded }: { loaded: boolean }): {
  fonts: FontLoading;
  resolve: () => void;
  reject: () => void;
} {
  let resolve = () => {};
  let reject = () => {};
  const promise = new Promise<FontFace[]>((resolveLoad, rejectLoad) => {
    resolve = () => resolveLoad([]);
    reject = () => rejectLoad(new Error("font failed"));
  });
  return {
    fonts: { check: () => loaded, load: () => promise },
    resolve,
    reject,
  };
}

/** A font loading that rejects every font string as unparsable, as browsers do for an empty family. */
function fontsRejectingSyntax({ on }: { on: "check" | "load" }): FontLoading {
  function refuse(): never {
    throw new SyntaxError("Could not parse the font");
  }
  return {
    check: on === "check" ? refuse : () => false,
    load: on === "load" ? refuse : () => Promise.resolve([]),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("drawWhenFontReady", () => {
  it("draws at once when the font is already loaded", () => {
    const draw = vi.fn();
    const { fonts } = fontsLoading({ loaded: true });
    drawWhenFontReady({
      fonts,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => true,
      draw,
    });
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("draws at once where there is no font loading", () => {
    const draw = vi.fn();
    drawWhenFontReady({
      fonts: undefined,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => true,
      draw,
    });
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("waits for a font that arrives in time, and draws once", async () => {
    const draw = vi.fn();
    const { fonts, resolve } = fontsLoading({ loaded: false });
    drawWhenFontReady({
      fonts,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => true,
      draw,
    });
    expect(draw).not.toHaveBeenCalled();

    resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(draw).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("draws with a fallback at the timeout, then again when the font arrives", async () => {
    const draw = vi.fn();
    const { fonts, resolve } = fontsLoading({ loaded: false });
    drawWhenFontReady({
      fonts,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => true,
      draw,
    });

    await vi.advanceTimersByTimeAsync(499);
    expect(draw).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(draw).toHaveBeenCalledTimes(1);

    resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it("draws once with a fallback when the font fails before the timeout", async () => {
    const draw = vi.fn();
    const { fonts, reject } = fontsLoading({ loaded: false });
    drawWhenFontReady({
      fonts,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => true,
      draw,
    });

    reject();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("does not draw again when the font fails after the fallback was drawn", async () => {
    const draw = vi.fn();
    const { fonts, reject } = fontsLoading({ loaded: false });
    drawWhenFontReady({
      fonts,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => true,
      draw,
    });

    await vi.advanceTimersByTimeAsync(500);
    expect(draw).toHaveBeenCalledTimes(1);
    reject();
    await vi.advanceTimersByTimeAsync(0);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("draws nothing for a card that has since changed", async () => {
    const draw = vi.fn();
    const { fonts, resolve } = fontsLoading({ loaded: false });
    drawWhenFontReady({
      fonts,
      font: FONT,
      text: "Catan",
      timeoutMs: 500,
      isCurrent: () => false,
      draw,
    });

    await vi.advanceTimersByTimeAsync(500);
    resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(draw).not.toHaveBeenCalled();
  });

  it("draws at once and does not throw when the font string does not parse", () => {
    const draw = vi.fn();
    const fonts = fontsRejectingSyntax({ on: "check" });
    expect(() =>
      drawWhenFontReady({
        fonts,
        font: "700 16px ",
        text: "Catan",
        timeoutMs: 500,
        isCurrent: () => true,
        draw,
      })
    ).not.toThrow();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("draws at once when loading throws instead of rejecting", async () => {
    const draw = vi.fn();
    const fonts = fontsRejectingSyntax({ on: "load" });
    expect(() =>
      drawWhenFontReady({
        fonts,
        font: FONT,
        text: "Catan",
        timeoutMs: 500,
        isCurrent: () => true,
        draw,
      })
    ).not.toThrow();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(draw).toHaveBeenCalledTimes(1);
  });
});

describe("isValidFont", () => {
  it("accepts a font the browser parses", () => {
    expect(
      isValidFont({ fonts: fontsLoading({ loaded: false }).fonts, font: FONT })
    ).toBe(true);
  });

  it("rejects a font the browser cannot parse", () => {
    const fonts = fontsRejectingSyntax({ on: "check" });
    expect(isValidFont({ fonts, font: "700 16px " })).toBe(false);
  });

  it("accepts any font where there is no font loading", () => {
    expect(isValidFont({ fonts: undefined, font: "700 16px " })).toBe(true);
  });
});
