import { afterEach, describe, expect, it, vi } from "vitest";
import { type GameBoxView, PLACEHOLDER_COVER_PATH } from "@/lib/game/game-view";
import {
  CANCEL_3D_LABEL,
  CONTEXT_LOST_LINE,
  CORAL_CARD_TOKENS,
  COVER_FAILED_LINE,
  DRAW_FAILED_LINE,
  FLAT_LINES,
  LOAD_FAILED_LINE,
  LOADING_3D_LINE,
  NO_WEBGL_LINE,
  READY_3D_LINE,
  SHOW_FLAT_LABEL,
  SLOW_DEVICE_LINE,
  SWITCH_LABELS,
  TRY_3D_LABEL,
} from "./GameBoxViewer.constants";
import {
  boxCoverName,
  boxInputFor,
  boxLine,
  cardFontSizes,
  cardNameCap,
  cardNameSize,
  cardTokensFor,
  cardYearCap,
  createThrowawayContext,
  deviceHintsOf,
  displayedFront,
  flatFrontSize,
  flatFrontSizes,
  flatImageOf,
  flatLine,
  inspectDevice,
  lineParts,
  parseStoredBoxView,
  resolveBoxView,
  switchGlyphPath,
  switchLabel,
  viewWithFailure,
} from "./GameBoxViewer.data";
import type {
  BoxViewSnapshot,
  BoxViewState,
  DeviceHints,
  GameBoxLoad,
  SceneStyle,
  WebglProbe,
} from "./GameBoxViewer.types";

const UNMASKED_RENDERER_WEBGL = 0x9246;
const STRONG_HINTS: DeviceHints = { deviceMemory: 8, hardwareConcurrency: 8 };

function fakeContext({
  renderer = "ANGLE (Apple, Apple M2, OpenGL 4.1)",
  maxTextureSize = 16_384,
  debugInfo = true,
  lost = false,
}: {
  renderer?: string;
  maxTextureSize?: number | null;
  debugInfo?: boolean;
  lost?: boolean;
} = {}) {
  const loseContext = vi.fn();
  const context: WebglProbe = {
    RENDERER: 0x1f01,
    MAX_TEXTURE_SIZE: 0x0d33,
    getParameter: (name) => {
      if (name === UNMASKED_RENDERER_WEBGL) return renderer;
      if (name === 0x1f01) return debugInfo ? "WebKit WebGL" : renderer;
      if (name === 0x0d33) return maxTextureSize;
      return null;
    },
    getExtension: (name) => {
      if (name === "WEBGL_debug_renderer_info") return debugInfo ? {} : null;
      if (name === "WEBGL_lose_context") return { loseContext };
      return null;
    },
    isContextLost: () => lost,
  };

  return { context, loseContext };
}

describe("parseStoredBoxView", () => {
  it("reads a stored choice", () => {
    expect(parseStoredBoxView('{"mode":"2d","by":"check"}')).toEqual({
      mode: "2d",
      by: "check",
    });
  });

  it.each([
    null,
    "",
    "not json",
    '{"mode":"4d","by":"visitor"}',
    '{"mode":"3d"}',
    "3d",
  ])("reads %s as no choice", (raw) => {
    expect(parseStoredBoxView(raw)).toBeNull();
  });
});

describe("inspectDevice", () => {
  it("finds no WebGL when no context could be created", () => {
    expect(inspectDevice({ context: null, hints: STRONG_HINTS })).toEqual({
      webgl: false,
    });
  });

  it("passes a hardware GPU with a large texture limit and enough memory, and frees the context", () => {
    const { context, loseContext } = fakeContext();

    expect(inspectDevice({ context, hints: STRONG_HINTS })).toEqual({
      webgl: true,
      weak: false,
    });
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it.each([
    "Google SwiftShader",
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)",
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "Microsoft Basic Render Driver",
    "Software Rasterizer",
  ])("calls the software GPU %s weak", (renderer) => {
    const { context } = fakeContext({ renderer });

    expect(inspectDevice({ context, hints: STRONG_HINTS })).toEqual({
      webgl: true,
      weak: true,
    });
  });

  it("reads the renderer's own name where the browser hides the unmasked one", () => {
    const { context } = fakeContext({ renderer: "llvmpipe", debugInfo: false });

    expect(inspectDevice({ context, hints: STRONG_HINTS })).toEqual({
      webgl: true,
      weak: true,
    });
  });

  it("calls a texture limit under 2048 weak, and 2048 itself not", () => {
    expect(
      inspectDevice({
        context: fakeContext({ maxTextureSize: 2047 }).context,
        hints: STRONG_HINTS,
      })
    ).toEqual({ webgl: true, weak: true });
    expect(
      inspectDevice({
        context: fakeContext({ maxTextureSize: 2048 }).context,
        hints: STRONG_HINTS,
      })
    ).toEqual({ webgl: true, weak: false });
  });

  it("calls 1 GB of memory with 4 cores weak, and neither alone", () => {
    const { context } = fakeContext();

    expect(
      inspectDevice({
        context,
        hints: { deviceMemory: 1, hardwareConcurrency: 4 },
      })
    ).toEqual({ webgl: true, weak: true });
    expect(
      inspectDevice({
        context,
        hints: { deviceMemory: 1, hardwareConcurrency: 6 },
      })
    ).toEqual({ webgl: true, weak: false });
    expect(
      inspectDevice({
        context,
        hints: { deviceMemory: 2, hardwareConcurrency: 4 },
      })
    ).toEqual({ webgl: true, weak: false });
  });

  it("gives no verdict for a context that comes back already lost, and still frees it", () => {
    // A lost context answers every parameter with null, which read as a texture limit of 0.
    const { context, loseContext } = fakeContext({
      maxTextureSize: null,
      lost: true,
    });

    expect(inspectDevice({ context, hints: STRONG_HINTS })).toBeNull();
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect(
      inspectDevice({
        context: fakeContext({ lost: true }).context,
        hints: STRONG_HINTS,
      })
    ).toBeNull();
  });

  it("gives no verdict where the texture limit is not a number, and judges a live one that is", () => {
    expect(
      inspectDevice({
        context: fakeContext({ maxTextureSize: null }).context,
        hints: STRONG_HINTS,
      })
    ).toBeNull();
    expect(
      inspectDevice({
        context: fakeContext({ lost: false }).context,
        hints: STRONG_HINTS,
      })
    ).toEqual({ webgl: true, weak: false });
  });

  it("skips the memory check where the browser does not report memory", () => {
    const { context } = fakeContext();

    expect(
      inspectDevice({
        context,
        hints: { deviceMemory: null, hardwareConcurrency: 2 },
      })
    ).toEqual({ webgl: true, weak: false });
  });
});

describe("createThrowawayContext", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubCanvasOffering(kinds: readonly string[]) {
    const { context } = fakeContext();
    const getContext = vi.fn((kind: string) =>
      kinds.includes(kind) ? context : null
    );
    vi.stubGlobal("document", { createElement: () => ({ getContext }) });

    return { context, getContext };
  }

  it("returns a WebGL 2 context where the browser offers one", () => {
    const { context } = stubCanvasOffering(["webgl2", "webgl"]);

    expect(createThrowawayContext()).toBe(context);
  });

  it("gives the no-WebGL verdict on a browser that offers only WebGL 1, which three cannot draw with", () => {
    const { getContext } = stubCanvasOffering(["webgl"]);

    expect(
      inspectDevice({ context: createThrowawayContext(), hints: STRONG_HINTS })
    ).toEqual({ webgl: false });
    expect(getContext).not.toHaveBeenCalledWith("webgl");
  });
});

describe("deviceHintsOf", () => {
  it("reads Chromium's memory hint, and null where it is missing", () => {
    const chromium = { deviceMemory: 4, hardwareConcurrency: 8 };
    const other = { hardwareConcurrency: 8 };

    expect(deviceHintsOf(chromium)).toEqual({
      deviceMemory: 4,
      hardwareConcurrency: 8,
    });
    expect(deviceHintsOf(other).deviceMemory).toBeNull();
  });
});

const CHECKED: BoxViewSnapshot = {
  device: { webgl: true, weak: false },
  choice: null,
  contextLost: false,
  webglFailed: false,
};

describe("resolveBoxView", () => {
  it("keeps the flat view until the device has been checked", () => {
    expect(resolveBoxView({ ...CHECKED, device: null })).toEqual({
      kind: "checking",
    });
  });

  it("draws in 3D and measures the frame time when nobody has chosen", () => {
    expect(resolveBoxView(CHECKED)).toEqual({ kind: "3d", probe: true });
  });

  it("shows the flat cover on a device the check finds weak", () => {
    expect(
      resolveBoxView({ ...CHECKED, device: { webgl: true, weak: true } })
    ).toEqual({ kind: "2d", reason: "slow" });
  });

  it("keeps a stored check verdict", () => {
    expect(
      resolveBoxView({ ...CHECKED, choice: { mode: "2d", by: "check" } })
    ).toEqual({ kind: "2d", reason: "slow" });
  });

  it("follows a visitor's choice of 3D over every check, with no probe", () => {
    expect(
      resolveBoxView({
        ...CHECKED,
        device: { webgl: true, weak: true },
        choice: { mode: "3d", by: "visitor" },
      })
    ).toEqual({ kind: "3d", probe: false });
  });

  it("follows a visitor's choice of the flat cover", () => {
    expect(
      resolveBoxView({ ...CHECKED, choice: { mode: "2d", by: "visitor" } })
    ).toEqual({ kind: "2d", reason: "visitor" });
  });

  it("forces the flat cover without WebGL, whatever the visitor chose", () => {
    const chose3d = { mode: "3d", by: "visitor" } as const;

    expect(
      resolveBoxView({ ...CHECKED, device: { webgl: false }, choice: chose3d })
    ).toEqual({ kind: "2d", reason: "no-webgl" });
  });

  it("shows the flat cover after the renderer could not start WebGL, over a visitor's choice of 3D", () => {
    expect(
      resolveBoxView({
        ...CHECKED,
        webglFailed: true,
        choice: { mode: "3d", by: "visitor" },
      })
    ).toEqual({ kind: "2d", reason: "webgl-failed" });
  });

  it("shows the flat cover after a lost context, over a visitor's choice of 3D", () => {
    expect(
      resolveBoxView({
        ...CHECKED,
        contextLost: true,
        choice: { mode: "3d", by: "visitor" },
      })
    ).toEqual({ kind: "2d", reason: "context-lost" });
  });
});

describe("flatLine and switchLabel", () => {
  it("say why the box is flat, and offer what the switch does, cancelling 3D until it shows", () => {
    expect(flatLine({ kind: "2d", reason: "slow" })).toBe(SLOW_DEVICE_LINE);
    expect(
      switchLabel({ state: { kind: "2d", reason: "slow" }, revealed: false })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "2d", reason: "no-webgl" })).toBe(NO_WEBGL_LINE);
    expect(
      switchLabel({
        state: { kind: "2d", reason: "no-webgl" },
        revealed: false,
      })
    ).toBeNull();
    expect(flatLine({ kind: "2d", reason: "visitor" })).toBeNull();
    expect(
      switchLabel({ state: { kind: "2d", reason: "visitor" }, revealed: false })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "2d", reason: "context-lost" })).toBe(
      CONTEXT_LOST_LINE
    );
    expect(
      switchLabel({
        state: { kind: "2d", reason: "context-lost" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "2d", reason: "webgl-failed" })).toBe(
      CONTEXT_LOST_LINE
    );
    expect(
      switchLabel({
        state: { kind: "2d", reason: "webgl-failed" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "3d", probe: true })).toBeNull();
    expect(
      switchLabel({ state: { kind: "3d", probe: true }, revealed: false })
    ).toBe(CANCEL_3D_LABEL);
    expect(
      switchLabel({ state: { kind: "3d", probe: true }, revealed: true })
    ).toBe(SHOW_FLAT_LABEL);
    expect(flatLine({ kind: "checking" })).toBeNull();
    expect(
      switchLabel({ state: { kind: "checking" }, revealed: false })
    ).toBeNull();
  });

  it("say why 3D failed for this box, and offer it again", () => {
    expect(flatLine({ kind: "2d", reason: "load-failed" })).toBe(
      LOAD_FAILED_LINE
    );
    expect(
      switchLabel({
        state: { kind: "2d", reason: "load-failed" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "2d", reason: "cover-failed" })).toBe(
      COVER_FAILED_LINE
    );
    expect(
      switchLabel({
        state: { kind: "2d", reason: "cover-failed" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "2d", reason: "draw-failed" })).toBe(
      DRAW_FAILED_LINE
    );
    expect(
      switchLabel({
        state: { kind: "2d", reason: "draw-failed" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
    expect(flatLine({ kind: "2d", reason: "card-failed" })).toBe(
      DRAW_FAILED_LINE
    );
    expect(
      switchLabel({
        state: { kind: "2d", reason: "card-failed" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
  });
});

describe("boxLine", () => {
  it("says 3D is loading while 3D is on its way", () => {
    expect(
      boxLine({ state: { kind: "3d", probe: false }, loadLine: "loading" })
    ).toBe(LOADING_3D_LINE);
    expect(
      boxLine({ state: { kind: "3d", probe: true }, loadLine: "loading" })
    ).toBe(LOADING_3D_LINE);
  });

  it("says 3D is ready once the 3D it said was loading has shown", () => {
    expect(
      boxLine({ state: { kind: "3d", probe: false }, loadLine: "ready" })
    ).toBe(READY_3D_LINE);
  });

  it("says nothing about 3D the line is not loading", () => {
    expect(
      boxLine({ state: { kind: "3d", probe: true }, loadLine: "none" })
    ).toBeNull();
  });

  it("says why the box is flat once it has fallen back, whatever the load line was", () => {
    expect(
      boxLine({
        state: { kind: "2d", reason: "load-failed" },
        loadLine: "loading",
      })
    ).toBe(LOAD_FAILED_LINE);
    expect(
      boxLine({
        state: { kind: "2d", reason: "draw-failed" },
        loadLine: "ready",
      })
    ).toBe(DRAW_FAILED_LINE);
    expect(
      boxLine({ state: { kind: "2d", reason: "visitor" }, loadLine: "loading" })
    ).toBeNull();
    expect(
      boxLine({ state: { kind: "2d", reason: "slow" }, loadLine: "none" })
    ).toBe(SLOW_DEVICE_LINE);
  });
});

describe("lineParts", () => {
  it("keeps a short line whole and splits a long one at the space nearest its middle, losing no word", () => {
    expect(lineParts(LOADING_3D_LINE)).toEqual([LOADING_3D_LINE]);
    expect(lineParts(SLOW_DEVICE_LINE)).toEqual([
      "3D is off on this device because it",
      "looked too slow to draw it smoothly.",
    ]);
    for (const line of FLAT_LINES) {
      expect(lineParts(line).join(" ")).toBe(line);
    }
  });

  it("keeps a long line with no space whole", () => {
    expect(lineParts("a".repeat(80))).toEqual(["a".repeat(80)]);
  });
});

describe("switchGlyphPath", () => {
  it("draws a glyph of its own for each of the switch's labels", () => {
    const paths = SWITCH_LABELS.map(switchGlyphPath);

    expect(new Set(paths).size).toBe(SWITCH_LABELS.length);
  });
});

describe("viewWithFailure", () => {
  const THREE_D: BoxViewState = { kind: "3d", probe: true };
  const LOADED: GameBoxLoad = { kind: "loaded", GameBox: () => null };

  it("keeps 3D while its code loads or has loaded and nothing failed", () => {
    expect(
      viewWithFailure({ state: THREE_D, failure: null, load: LOADED })
    ).toBe(THREE_D);
    expect(
      viewWithFailure({
        state: THREE_D,
        failure: null,
        load: { kind: "loading" },
      })
    ).toBe(THREE_D);
  });

  it("shows the flat cover when the code failed to load, over any other failure", () => {
    expect(
      viewWithFailure({
        state: THREE_D,
        failure: "draw-failed",
        load: { kind: "failed" },
      })
    ).toEqual({ kind: "2d", reason: "load-failed" });
  });

  it("shows the flat cover for this box's own failure", () => {
    expect(
      viewWithFailure({ state: THREE_D, failure: "draw-failed", load: LOADED })
    ).toEqual({ kind: "2d", reason: "draw-failed" });
    expect(
      viewWithFailure({ state: THREE_D, failure: "cover-failed", load: LOADED })
    ).toEqual({ kind: "2d", reason: "cover-failed" });
  });

  it("leaves a flat or unchecked view as it is", () => {
    const flat: BoxViewState = { kind: "2d", reason: "no-webgl" };
    expect(
      viewWithFailure({
        state: flat,
        failure: "draw-failed",
        load: { kind: "failed" },
      })
    ).toBe(flat);
    const checking: BoxViewState = { kind: "checking" };
    expect(
      viewWithFailure({
        state: checking,
        failure: null,
        load: { kind: "idle" },
      })
    ).toBe(checking);
  });
});

describe("cardTokensFor", () => {
  it("takes the shelf's colour and its paired text colour", () => {
    expect(cardTokensFor("wantToBuy")).toEqual({
      background: "--ds-shelf-want-to-buy",
      ink: "--ds-on-shelf-want-to-buy",
    });
  });

  it("is coral for a game on no shelf", () => {
    expect(cardTokensFor(null)).toEqual(CORAL_CARD_TOKENS);
  });
});

describe("displayedFront", () => {
  const box = { kind: "box" } as const;

  it("shows the cover, the placeholder while waiting, and the card once the wait ends", () => {
    const cover = {
      kind: "cover",
      url: "https://cdn/c.webp",
      aspect: 1,
      srcSet: undefined,
    } as const;

    expect(
      displayedFront({ front: cover, shape: box, waitEnded: true })
    ).toEqual({
      kind: "cover",
      url: "https://cdn/c.webp",
    });
    expect(
      displayedFront({
        front: { kind: "pending" },
        shape: box,
        waitEnded: false,
      })
    ).toEqual({ kind: "placeholder" });
    expect(
      displayedFront({
        front: { kind: "pending" },
        shape: box,
        waitEnded: true,
      })
    ).toEqual({ kind: "card" });
    expect(
      displayedFront({ front: { kind: "card" }, shape: box, waitEnded: false })
    ).toEqual({ kind: "card" });
  });

  it("shows a pouch's cutout, as the 3D pouch draws it, whatever its cover", () => {
    const pouch = {
      kind: "pouch",
      cutout: "https://cdn/cut.webp",
      outline: { aspect: 1.8, points: [] },
    } as const;
    const cutout = { kind: "cutout", url: "https://cdn/cut.webp" };

    expect(
      displayedFront({
        front: {
          kind: "cover",
          url: "https://cdn/c.webp",
          aspect: 1,
          srcSet: undefined,
        },
        shape: pouch,
        waitEnded: false,
      })
    ).toEqual(cutout);
    expect(
      displayedFront({
        front: { kind: "pending" },
        shape: pouch,
        waitEnded: false,
      })
    ).toEqual(cutout);
    expect(
      displayedFront({ front: { kind: "card" }, shape: pouch, waitEnded: true })
    ).toEqual(cutout);
  });
});

describe("boxCoverName", () => {
  it("names the game's box cover", () => {
    expect(boxCoverName("CATAN")).toBe("CATAN box cover");
  });
});

describe("flatImageOf", () => {
  it("names the game in the alt text of the cover and of the placeholder", () => {
    expect(
      flatImageOf({
        front: {
          kind: "cover",
          url: "https://cdn/c.webp",
          srcSet: "https://cdn/t.webp 320w, https://cdn/c.webp 1024w",
        },
        name: "CATAN",
      })
    ).toEqual({
      src: "https://cdn/c.webp",
      srcSet: "https://cdn/t.webp 320w, https://cdn/c.webp 1024w",
      alt: "CATAN box cover",
    });
    expect(
      flatImageOf({ front: { kind: "placeholder" }, name: "CATAN" })
    ).toEqual({
      src: PLACEHOLDER_COVER_PATH,
      srcSet: undefined,
      alt: "CATAN, cover not ready yet",
    });
  });

  it("names a pouch's cutout as the cover is named", () => {
    expect(
      flatImageOf({
        front: { kind: "cutout", url: "https://cdn/cut.webp" },
        name: "CATAN",
      })
    ).toEqual({
      src: "https://cdn/cut.webp",
      srcSet: undefined,
      alt: "CATAN box cover",
    });
  });

  it("has no image for the title card, which is text", () => {
    expect(flatImageOf({ front: { kind: "card" }, name: "CATAN" })).toBeNull();
  });
});

describe("flatFrontSize", () => {
  it("gives a tall front's height the share asked for, within the room left, and its width its proportion", () => {
    expect(flatFrontSize({ aspect: 0.5, longSide: 60, margin: 24 })).toEqual({
      width: "calc(min(60cqw, 100cqh - 24px) * 0.5)",
      height: "min(60cqw, 100cqh - 24px)",
    });
  });

  it("gives a wide or square front's width the share asked for, shrunk to fit the room left", () => {
    expect(flatFrontSize({ aspect: 2, longSide: 60, margin: 24 })).toEqual({
      width: "min(60cqw, (100cqh - 24px) * 2)",
      height: "calc(min(60cqw, (100cqh - 24px) * 2) / 2)",
    });
    expect(flatFrontSize({ aspect: 1, longSide: 60, margin: 24 })).toEqual({
      width: "min(60cqw, (100cqh - 24px) * 1)",
      height: "calc(min(60cqw, (100cqh - 24px) * 1) / 1)",
    });
  });
});

describe("flatFrontSizes", () => {
  it("names the width the front is drawn at, on a phone's page, and on a wide window at least as wide as its page or a pane may draw it", () => {
    expect(flatFrontSizes({ aspect: 1, longSide: 60 })).toBe(
      "(max-width: 820px) calc((100vw - 32px) * 0.6), max(267px, 55svh * 0.6)"
    );
    expect(flatFrontSizes({ aspect: 2, longSide: 60 })).toBe(
      "(max-width: 820px) calc((100vw - 32px) * 0.6), max(267px, 55svh * 0.6)"
    );
  });

  it("names a tall front's narrower width", () => {
    expect(flatFrontSizes({ aspect: 0.5, longSide: 60 })).toBe(
      "(max-width: 820px) calc((100vw - 32px) * 0.3), max(134px, 55svh * 0.3)"
    );
  });
});

const BOX: GameBoxView = {
  shape: { kind: "box" },
  size: { width: 221, height: 296, depth: 70 },
  sizeEstimated: false,
  front: { kind: "pending" },
  frontAspect: 221 / 296,
  sideColor: "#2a2a2e",
  edgeColor: "#1a1a1d",
};
const SCENE: SceneStyle = {
  background: "#fff1ec",
  card: { background: "#ffd36b", ink: "#2a2633" },
  font: "Comfortaa, sans-serif",
};

describe("boxInputFor", () => {
  it("draws the title card in the colours the stylesheet resolved", () => {
    const input = boxInputFor({
      box: BOX,
      front: { kind: "card" },
      scene: SCENE,
      name: "CATAN",
      year: 1995,
    });

    expect(input?.covers.front).toEqual({
      name: "CATAN",
      year: 1995,
      background: "#ffd36b",
      ink: "#2a2633",
    });
  });

  it("loads the same-origin placeholder while waiting, never BGG's image", () => {
    const input = boxInputFor({
      box: BOX,
      front: { kind: "placeholder" },
      scene: SCENE,
      name: "CATAN",
      year: 1995,
    });

    expect(input?.covers.front).toBe(PLACEHOLDER_COVER_PATH);
  });

  it("has no 3D input for a box with no size, or before the stylesheet can be read", () => {
    expect(
      boxInputFor({
        box: { ...BOX, size: null },
        front: { kind: "card" },
        scene: SCENE,
        name: "CATAN",
        year: null,
      })
    ).toBeNull();
    expect(
      boxInputFor({
        box: BOX,
        front: { kind: "card" },
        scene: null,
        name: "CATAN",
        year: null,
      })
    ).toBeNull();
  });
});

describe("cardNameSize", () => {
  it("keeps a short name at the 3D card's largest size", () => {
    expect(cardNameSize("Azul")).toBe(15);
  });

  it("shrinks a name so its longest word fits on one line", () => {
    const size = cardNameSize("Pandemic Legacy");

    expect(size).toBeLessThan(15);
    expect(size * "Pandemic".length * 0.75).toBeLessThanOrEqual(76);
  });

  it("never shrinks under the 3D card's smallest size", () => {
    expect(cardNameSize("Antidisestablishmentarianism")).toBe(8);
  });

  it("lets a Chinese or Japanese run wrap between its characters, as the 3D card does, rather than shrink it as one word", () => {
    // Nine characters, about an em each, wrap to two lines of five at the largest size.
    expect(cardNameSize("カタンの開拓者たち")).toBe(15);
  });

  it("shrinks a name to fit three lines whole, as the 3D card does", () => {
    // "The / Castles of / Burgundy" needs "Castles of", 7.5 ems, on a line: 76 / 7.5 = 10.13.
    const size = cardNameSize("The Castles of Burgundy");

    expect(size).toBeLessThanOrEqual(76 / 7.5);
    expect(size).toBeGreaterThan(76 / 7.5 - 0.1);
    expect(cardNameCap("The Castles of Burgundy")).toBeGreaterThanOrEqual(size);
  });

  it("shrinks a longer name to three lines, down to the 3D card's smallest size", () => {
    // Three lines need "Fourth Edition", 10.5 ems, on one: 76 / 10.5 = 7.24, under the floor,
    // so at 8 it wraps "Twilight / Imperium: / Fourth / Edition" and the fourth line is cut.
    expect(cardNameSize("Twilight Imperium: Fourth Edition")).toBe(8);
    expect(cardNameCap("Twilight Imperium: Fourth Edition")).toBe(8);
  });

  it("keeps a name at its largest size when it already fits three lines there", () => {
    expect(cardNameSize("Ticket to Ride")).toBe(15);
  });
});

describe("cardNameCap", () => {
  it("caps a short name where its word just fits the card's width, however large the reader's text", () => {
    const cap = cardNameCap("CATAN");

    expect(cap * "CATAN".length * 0.75).toBeLessThanOrEqual(76);
    expect(cap * "CATAN".length * 0.75).toBeGreaterThan(75.9);
  });

  it("caps a word too long for the card at the 3D card's smallest size under it, so it shrinks instead of breaking", () => {
    const word = "Antidisestablishmentarianism";
    const cap = cardNameCap(word);

    expect(cap).toBeLessThan(cardNameSize(word));
    expect(cap * word.length * 0.75).toBeLessThanOrEqual(76);
  });

  it("lets a name grow only as far as it still wraps to three lines", () => {
    // Four short words fit three lines only with two on one line: 5 characters at 0.75 em in 76.
    const cap = cardNameCap("Go Go Go Go");

    expect(cap).toBeLessThanOrEqual(76 / (5 * 0.75));
    expect(cap).toBeGreaterThan(76 / (5 * 0.75) - 0.1);
  });

  it("never caps a name under its own size while its longest word fits", () => {
    const name = "Twilight Imperium: Fourth Edition";

    expect(cardNameCap(name)).toBeGreaterThanOrEqual(cardNameSize(name));
  });

  it("lets a Japanese name wrap between its characters rather than shrink", () => {
    // 18 characters, each about an em wide, in three lines of 6.
    const cap = cardNameCap("カタンの開拓者たちカタンの開拓者たち");

    expect(cap).toBeGreaterThan(8);
    expect(cap).toBeLessThanOrEqual(76 / 6);
  });
});

describe("cardYearCap", () => {
  it("caps the year where it just fits the card's width", () => {
    expect(cardYearCap(1995) * 4 * 0.75).toBeLessThanOrEqual(76);
    expect(cardYearCap(-2200) * 5 * 0.75).toBeLessThanOrEqual(76);
    expect(cardYearCap(-2200)).toBeLessThan(cardYearCap(1995));
  });
});

describe("cardFontSizes", () => {
  it("keeps the reader's text size as a floor only under each line's cap, the year never above the name", () => {
    const name = `min(max(var(--ds-font-size-md), ${cardNameSize("CATAN")}cqmin), ${cardNameCap("CATAN")}cqmin)`;

    expect(cardFontSizes({ name: "CATAN", year: 1995 })).toMatchObject({
      name,
      year: `min(max(var(--ds-font-size-sm), 7.5cqmin), ${cardYearCap(1995)}cqmin, ${name})`,
    });
  });

  it("holds the same sizes in the card's own units alone, never raised, for a front that scales as a picture would", () => {
    const name = `min(${cardNameSize("CATAN")}cqmin, ${cardNameCap("CATAN")}cqmin)`;

    expect(cardFontSizes({ name: "CATAN", year: 1995 }).front).toEqual({
      name,
      year: `min(7.5cqmin, ${cardYearCap(1995)}cqmin, ${name})`,
    });
    expect(cardFontSizes({ name: "CATAN", year: null }).front.year).toBeNull();
  });

  it("has no year size for a game with no year", () => {
    expect(cardFontSizes({ name: "CATAN", year: null }).year).toBeNull();
  });
});
