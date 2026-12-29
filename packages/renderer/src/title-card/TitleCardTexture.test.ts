// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FontLoading } from "./fontWait.js";
import { TitleCardTexture } from "./TitleCardTexture.js";
import { DEFAULT_TITLE_CARD_FONT } from "./titleCard.js";

const card = {
  name: "Catan",
  year: 1995,
  background: "#c4473d",
  ink: "#ffffff",
};

/** Stands in for `document.fonts`, refusing to parse an empty family as browsers do. */
function installFonts(): FontLoading {
  const fonts: FontLoading = {
    check: vi.fn((font: string) => {
      if (font.trim().endsWith("px")) {
        throw new SyntaxError("Could not parse the font");
      }
      return true;
    }),
    load: vi.fn(() => Promise.resolve([])),
  };
  Object.defineProperty(document, "fonts", {
    value: fonts,
    configurable: true,
  });
  return fonts;
}

/**
 * Gives every canvas a 2D context that, like a browser's, ignores a fill it
 * cannot read, and records what the background and the text were last filled in.
 */
function installContext(): { fills: { background: string; text: string } } {
  const fills = { background: "", text: "" };
  let fillStyle = "#000000";
  const context = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(next: string) {
      if (next.startsWith("#")) fillStyle = next;
    },
    measureText: (text: string) => ({ width: text.length * 10 }),
    fillRect: () => {
      fills.background = fillStyle;
    },
    fillText: () => {
      fills.text = fillStyle;
    },
  };
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    value: () => context,
    configurable: true,
  });
  return { fills };
}

const originalGetContext = Object.getOwnPropertyDescriptor(
  HTMLCanvasElement.prototype,
  "getContext"
);

afterEach(() => {
  if (originalGetContext) {
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      "getContext",
      originalGetContext
    );
  }
  Reflect.deleteProperty(document, "fonts");
  vi.restoreAllMocks();
});

describe("TitleCardTexture", () => {
  it("draws in the default font, without throwing, when the family does not parse", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const fonts = installFonts();

    expect(
      () =>
        new TitleCardTexture({
          card,
          aspect: 0.75,
          textWidth: 1,
          fontFamily: "",
          anisotropy: 1,
          onDraw: vi.fn(),
          onFailure: vi.fn(),
        })
    ).not.toThrow();
    expect(fonts.check).toHaveBeenLastCalledWith(
      `700 16px ${DEFAULT_TITLE_CARD_FONT}`,
      "Catan 1995"
    );
  });

  it("keeps a family that parses", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const fonts = installFonts();

    new TitleCardTexture({
      card,
      aspect: 0.75,
      textWidth: 1,
      fontFamily: "Comfortaa",
      anisotropy: 1,
      onDraw: vi.fn(),
      onFailure: vi.fn(),
    });
    expect(fonts.check).toHaveBeenLastCalledWith(
      "700 16px Comfortaa",
      "Catan 1995"
    );
  });

  it("reports a failure instead of drawing when the canvas gives no 2D context", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    installFonts();
    const onDraw = vi.fn();
    const onFailure = vi.fn();

    const texture = new TitleCardTexture({
      card,
      aspect: 0.75,
      textWidth: 1,
      fontFamily: "Comfortaa",
      anisotropy: 1,
      onDraw,
      onFailure,
    });
    expect(onFailure).toHaveBeenCalledExactlyOnceWith();
    expect(onDraw).not.toHaveBeenCalled();
    expect(texture.texture).toBeNull();
  });

  it("never fills with the colour drawn last when it cannot read the card's own", () => {
    const { fills } = installContext();
    installFonts();
    const texture = new TitleCardTexture({
      card,
      aspect: 0.75,
      textWidth: 1,
      fontFamily: "Comfortaa",
      anisotropy: 1,
      onDraw: vi.fn(),
      onFailure: vi.fn(),
    });
    expect(fills).toEqual({ background: "#c4473d", text: "#ffffff" });

    texture.update({
      card: { ...card, background: "unreadable", ink: "unreadable" },
      aspect: 0.75,
      textWidth: 1,
    });
    expect(fills).toEqual({ background: "#000000", text: "#ffffff" });
  });

  it("says whether an update starts a drawing, and starts one only for a change", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    installFonts();
    const onFailure = vi.fn();
    const texture = new TitleCardTexture({
      card,
      aspect: 0.75,
      textWidth: 1,
      fontFamily: "Comfortaa",
      anisotropy: 1,
      onDraw: vi.fn(),
      onFailure,
    });
    expect(onFailure).toHaveBeenCalledTimes(1);

    const face = { aspect: 0.75, textWidth: 1 };
    expect(texture.update({ card: { ...card }, ...face })).toBe(false);
    expect(onFailure).toHaveBeenCalledTimes(1);

    expect(texture.update({ card: { ...card, year: 1996 }, ...face })).toBe(
      true
    );
    expect(onFailure).toHaveBeenCalledTimes(2);
  });

  it("reports a failure, with what it threw, when a drawing deferred for the font throws", async () => {
    const thrown = new TypeError("context.roundRect is not a function");
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation(() => {
        throw thrown;
      });
    const fonts = installFonts();
    vi.mocked(fonts.check).mockReturnValue(false);
    const onDraw = vi.fn();
    const onFailure = vi.fn();

    const texture = new TitleCardTexture({
      card,
      aspect: 0.75,
      textWidth: 1,
      fontFamily: "Comfortaa",
      anisotropy: 1,
      onDraw,
      onFailure,
    });
    expect(getContext).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();

    await vi.waitFor(() =>
      expect(onFailure).toHaveBeenCalledExactlyOnceWith(thrown)
    );
    expect(getContext).toHaveBeenCalled();
    expect(onDraw).not.toHaveBeenCalled();
    expect(texture.texture).toBeNull();
  });
});
