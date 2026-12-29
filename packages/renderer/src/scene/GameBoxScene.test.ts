// @vitest-environment jsdom
import {
  CanvasTexture,
  PerspectiveCamera,
  PMREMGenerator,
  type Texture,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import type { ArtworkChange, PackageColors } from "../model/PackageModel.js";
import { layoutPackage, lidTextureTransform } from "../model/packageLayout.js";
import { BoxMotion } from "../motion/BoxMotion.js";
import type { BoxTrackballControls } from "../motion/BoxTrackballControls.js";
import type {
  GameBoxInput,
  GameBoxOptions,
  PackageShape,
  TitleCard,
} from "../types.js";
import { GameBoxScene } from "./GameBoxScene.js";
import { StageRenderPass } from "./stageOutput.js";

/**
 * What each package model built so far shows on its front, newest last, with
 * its layout and paint, which of them were disposed, the passes the composer
 * was given, and whether building the next model throws.
 */
const built = vi.hoisted(() => {
  const fronts: Array<{ front: unknown }> = [];
  const layouts: unknown[] = [];
  const paints: unknown[] = [];
  const disposed = new Set<number>();
  const passes: unknown[] = [];
  return { fronts, layouts, paints, disposed, passes, modelFails: false };
});

/**
 * What a test has the browser still to do: the programs the composer starts
 * when it next draws, the waits for the browser to catch up, and, while `holdUploads` is
 * set, the textures waiting to be uploaded.
 */
const gpu = vi.hoisted(() => {
  const programs: unknown[] = [];
  const next: unknown[] = [];
  const waits: Array<() => void> = [];
  const uploads: Array<() => void> = [];
  const tasks: Array<() => void> = [];
  return {
    programs,
    next,
    waits,
    uploads,
    tasks,
    holdUploads: false,
    holdTasks: false,
    holdWaits: false,
  };
});

/** Every trackball the scenes built, newest last, and those since disposed. */
const trackballs = vi.hoisted(() => {
  const made: BoxTrackballControls[] = [];
  const disposed = new Set<BoxTrackballControls>();
  return { made, disposed };
});

/**
 * Whether a fake title card draws as it is made or waits, the drawings waiting,
 * whether a drawing fails, with no cause as when the canvas gives no 2D context
 * or with `cause` as when painting throws, and the text width each card was
 * made or updated with, newest last.
 */
const cardDrawing = vi.hoisted(() => {
  const waiting: Array<() => void> = [];
  const textWidths: number[] = [];
  const cause: unknown = undefined;
  return { deferred: false, fails: false, cause, waiting, textWidths };
});

// Stands in for the WebGL renderer and the GPU-only helpers, which need a context.
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeRenderer {
    readonly domElement = document.createElement("canvas");
    readonly shadowMap = { enabled: false, type: 0, render: () => undefined };
    readonly info = { programs: gpu.programs };
    getContext() {
      return { isContextLost: () => false, getExtension: () => null };
    }
    clear(): void {}
    render(): void {}
    readonly capabilities = { getMaxAnisotropy: () => 1 };
    toneMapping = 0;
    toneMappingExposure = 1;
    outputColorSpace = "";
    setAnimationLoop(): void {}
    setPixelRatio(): void {}
    setSize(): void {}
    // Like the real one, losing the context on purpose fires the canvas's event.
    forceContextLoss(): void {
      this.domElement.dispatchEvent(new Event("webglcontextlost"));
    }
    dispose(): void {}
  }
  class FakePmremGenerator {
    fromScene() {
      return new actual.WebGLRenderTarget(1, 1);
    }
    dispose(): void {}
  }
  return {
    ...actual,
    WebGLRenderer: FakeRenderer,
    PMREMGenerator: FakePmremGenerator,
  };
});

// The mount's later tasks run inside it, unless a test holds them.
vi.mock("../loading/nextTask.js", () => ({
  nextTask: (task: () => void) => {
    if (gpu.holdTasks) gpu.tasks.push(task);
    else task();
    return () => gpu.tasks.splice(0);
  },
}));

vi.mock("../loading/whenCaughtUp.js", () => ({
  whenCaughtUp: ({ onCaughtUp }: { onCaughtUp: () => void }) => {
    if (!gpu.holdWaits) {
      onCaughtUp();
      return () => undefined;
    }
    gpu.waits.push(onCaughtUp);
    return () => {
      const index = gpu.waits.indexOf(onCaughtUp);
      if (index >= 0) gpu.waits.splice(index, 1);
    };
  },
}));

// Uploads at once, unless a test holds them.
vi.mock("../loading/TextureUploads.js", () => ({
  TextureUploads: class {
    add({ onUploaded }: { onUploaded: () => void }): void {
      if (gpu.holdUploads) gpu.uploads.push(onUploaded);
      else onUploaded();
    }
    dispose(): void {}
  },
}));

vi.mock("three/addons/postprocessing/EffectComposer.js", () => ({
  EffectComposer: class {
    addPass(pass: unknown): void {
      built.passes.push(pass);
    }
    render(): void {
      gpu.programs.push(...gpu.next.splice(0));
    }
    setSize(): void {}
    setPixelRatio(): void {}
    dispose(): void {}
  },
}));

// The real trackball, recorded so a test can read how it was set up.
vi.mock("../motion/BoxTrackballControls.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../motion/BoxTrackballControls.js")>();
  class RecordedTrackball extends actual.BoxTrackballControls {
    constructor(
      ...args: ConstructorParameters<typeof actual.BoxTrackballControls>
    ) {
      super(...args);
      trackballs.made.push(this);
    }

    override dispose(): void {
      trackballs.disposed.add(this);
      super.dispose();
    }
  }
  return { ...actual, BoxTrackballControls: RecordedTrackball };
});

// Records what each model is shown, in place of real meshes.
vi.mock("../model/createPackageModel.js", async () => {
  const { Group: ModelGroup } = await import("three");
  return {
    createPackageModel: ({ layout }: { layout: unknown }) => {
      if (built.modelFails) throw new RangeError("The model could not build.");
      const record: { front: unknown } = { front: null };
      const index = built.fronts.length;
      built.fronts.push(record);
      built.layouts.push(layout);
      return {
        object: new ModelGroup(),
        showArtwork: ({ artwork, texture }: ArtworkChange) => {
          if (artwork === "front") record.front = texture;
        },
        paint: (colors: PackageColors) => {
          built.paints.push(colors);
        },
        dispose: () => {
          built.disposed.add(index);
        },
      };
    },
  };
});

// Draws at once unless `cardDrawing.deferred` holds it back, and like the real
// card replaces its texture on a new aspect and shows nothing until it has drawn
// again. An update that changes anything draws again, and says so. Undeferred,
// it draws or fails inside the constructor or `update`, as the real card does
// when its font is already loaded.
vi.mock("../title-card/TitleCardTexture.js", async () => {
  const { CanvasTexture: CardTexture } = await import("three");
  interface CardFace {
    card: TitleCard;
    aspect: number;
    textWidth: number;
  }
  class FakeTitleCardTexture {
    #face: string;
    #aspect: number;
    #texture = new CardTexture(document.createElement("canvas"));
    #drawn = false;
    readonly #onDraw: (texture: CanvasTexture) => void;
    readonly #onFailure: (cause?: unknown) => void;

    constructor({
      card,
      aspect,
      textWidth,
      onDraw,
      onFailure,
    }: CardFace & {
      onDraw: (texture: CanvasTexture) => void;
      onFailure: (cause?: unknown) => void;
    }) {
      this.#face = JSON.stringify({ card, aspect, textWidth });
      this.#aspect = aspect;
      this.#onDraw = onDraw;
      this.#onFailure = onFailure;
      cardDrawing.textWidths.push(textWidth);
      this.#scheduleDraw();
    }

    get texture(): CanvasTexture | null {
      return this.#drawn ? this.#texture : null;
    }

    update({ card, aspect, textWidth }: CardFace): boolean {
      cardDrawing.textWidths.push(textWidth);
      const face = JSON.stringify({ card, aspect, textWidth });
      if (face === this.#face) return false;

      this.#face = face;
      if (aspect !== this.#aspect) {
        this.#aspect = aspect;
        this.#texture.dispose();
        this.#texture = new CardTexture(document.createElement("canvas"));
        this.#drawn = false;
      }
      this.#scheduleDraw();
      return true;
    }

    dispose(): void {
      this.#texture.dispose();
    }

    #scheduleDraw(): void {
      const draw = () => {
        if (cardDrawing.fails) {
          this.#onFailure(cardDrawing.cause);
          return;
        }
        this.#drawn = true;
        this.#onDraw(this.#texture);
      };
      if (cardDrawing.deferred) cardDrawing.waiting.push(draw);
      else draw();
    }
  }
  return { TitleCardTexture: FakeTitleCardTexture };
});

interface PendingLoad {
  url: string;
  texture: Texture<HTMLImageElement>;
  succeed: () => void;
  fail: () => void;
}

let pendingLoads: PendingLoad[];
const scenes: GameBoxScene[] = [];
/** An image's size by URL; any other loads as 700 by 1000. */
const IMAGE_SIZES: Record<string, { width: number; height: number }> = {
  "/g/wide-cutout.webp": { width: 1000, height: 700 },
};

beforeEach(() => {
  built.fronts.splice(0);
  built.layouts.splice(0);
  built.paints.splice(0);
  built.disposed.clear();
  built.modelFails = false;
  built.passes.splice(0);
  trackballs.made.splice(0);
  trackballs.disposed.clear();
  cardDrawing.deferred = false;
  cardDrawing.fails = false;
  cardDrawing.cause = undefined;
  cardDrawing.textWidths.length = 0;
  cardDrawing.waiting.splice(0);
  gpu.programs.splice(0);
  gpu.next.splice(0);
  gpu.waits.splice(0);
  gpu.holdWaits = false;
  gpu.uploads.splice(0);
  gpu.holdUploads = false;
  gpu.tasks.splice(0);
  gpu.holdTasks = false;
  pendingLoads = [];
  vi.spyOn(TextureLoader.prototype, "load").mockImplementation(
    (url, onLoad, _progress, onError) => {
      const image = document.createElement("img");
      const size = IMAGE_SIZES[url] ?? { width: 700, height: 1000 };
      Object.defineProperty(image, "naturalWidth", { value: size.width });
      Object.defineProperty(image, "naturalHeight", { value: size.height });
      const texture = new CanvasTexture(image);
      pendingLoads.push({
        url,
        texture,
        succeed: () => onLoad?.(texture),
        fail: () => onError?.(new Error(`failed ${url}`)),
      });
      return texture;
    }
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  );
});

afterEach(() => {
  for (const scene of scenes.splice(0)) scene.dispose();
  Reflect.deleteProperty(document, "visibilityState");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const CARD: TitleCard = {
  name: "Catan",
  year: 1995,
  background: "#c4473d",
  ink: "#ffffff",
};

const carded: GameBoxInput = {
  size: { width: 270, height: 310, depth: 90 },
  covers: { front: CARD },
  sideColor: "#182828",
  edgeColor: "#0e1818",
};

function mount({
  game,
  options = {},
}: {
  game: GameBoxInput;
  options?: GameBoxOptions;
}): { scene: GameBoxScene; renderer: WebGLRenderer } {
  const element = document.createElement("div");
  document.body.append(element);
  const renderer = new WebGLRenderer();
  const scene = new GameBoxScene({ element, game, options, renderer });
  scenes.push(scene);
  return { scene, renderer };
}

function shownFront(): unknown {
  return built.fronts.at(-1)?.front;
}

function pendingLoad(url: string): PendingLoad {
  const load = pendingLoads.find((each) => each.url === url);
  if (!load) throw new Error(`No load in flight for ${url}`);
  return load;
}

describe("GameBoxScene front artwork", () => {
  it("prints a pouch's cutout rather than the title card", () => {
    const pouch: GameBoxInput = {
      ...carded,
      shape: {
        kind: "pouch",
        cutout: "/g/cutout.webp",
        outline: { aspect: 2, points: [] },
      },
    };
    mount({ game: pouch });
    expect(shownFront()).toBeNull();

    const cutout = pendingLoad("/g/cutout.webp");
    cutout.succeed();
    expect(shownFront()).toBe(cutout.texture);
  });

  it("prints a cylinder's label rather than the title card", () => {
    mount({
      game: {
        ...carded,
        shape: {
          kind: "round-tin",
          diameter: 130,
          height: 45,
          label: "/g/lid.webp",
        },
      },
    });

    const label = pendingLoad("/g/lid.webp");
    label.succeed();
    expect(shownFront()).toBe(label.texture);
  });

  it("shows the title card on a box with no front cover", () => {
    mount({ game: carded });
    expect(shownFront()).toBeInstanceOf(CanvasTexture);
  });

  it("unbinds the card when the front changes to a cover", () => {
    const { scene } = mount({ game: carded });
    const card = shownFront();
    expect(card).toBeInstanceOf(CanvasTexture);

    scene.update({ ...carded, covers: { front: "/g/cover.webp" } });
    expect(shownFront()).toBeNull();

    const cover = pendingLoad("/g/cover.webp");
    cover.succeed();
    expect(shownFront()).toBe(cover.texture);
  });

  it("unbinds the cover when the front changes to a title card that has not drawn yet", () => {
    const { scene } = mount({
      game: { ...carded, covers: { front: "/g/cover.webp" } },
    });
    const cover = pendingLoad("/g/cover.webp");
    cover.succeed();
    expect(shownFront()).toBe(cover.texture);

    cardDrawing.deferred = true;
    scene.update(carded);
    expect(shownFront()).toBeNull();

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(shownFront()).toBeInstanceOf(CanvasTexture);
  });

  it("shows a title card whole on an unlabelled round lid, not by the cover's crop", () => {
    mount({
      game: {
        ...carded,
        shape: {
          kind: "round-tin",
          diameter: 130,
          height: 45,
          lidCrop: { centerX: 0.5, centerY: 0.32, radius: 0.3 },
        },
      },
    });

    expect(built.layouts.at(-1)).toMatchObject({
      lid: lidTextureTransform(),
    });
  });

  it("keeps a tube's card text to the third of the wrap that faces the camera", () => {
    const { scene } = mount({
      game: { ...carded, shape: { kind: "tube", diameter: 90, height: 150 } },
    });
    expect(cardDrawing.textWidths.at(-1)).toBeCloseTo(1 / 3);

    scene.update(carded);
    expect(cardDrawing.textWidths.at(-1)).toBe(1);
  });

  it("keeps an unlabelled round lid's card text to the square inside the lid's circle", () => {
    const { scene } = mount({
      game: {
        ...carded,
        shape: { kind: "round-tin", diameter: 130, height: 45 },
      },
    });
    expect(cardDrawing.textWidths.at(-1)).toBeCloseTo(1 / Math.sqrt(2));

    scene.update(carded);
    expect(cardDrawing.textWidths.at(-1)).toBe(1);
  });

  it("unbinds the card's old texture when a new face aspect replaces it", () => {
    const { scene } = mount({ game: carded });
    const before = shownFront();
    expect(before).toBeInstanceOf(CanvasTexture);

    // The new texture shows only once it has drawn.
    cardDrawing.deferred = true;
    scene.update({ ...carded, size: { width: 300, height: 300, depth: 60 } });
    expect(shownFront()).not.toBe(before);
    expect(shownFront()).toBeNull();
  });
});

describe("GameBoxScene printed fronts", () => {
  it("paints a labelled tin in the game's colours, not the card's it never shows", () => {
    mount({
      game: {
        ...carded,
        shape: {
          kind: "round-tin",
          diameter: 130,
          height: 45,
          label: "/g/lid.webp",
        },
      },
    });

    expect(built.paints.at(-1)).toEqual({
      sideColor: carded.sideColor,
      edgeColor: carded.edgeColor,
    });
  });

  it("orients a pouch to its cutout's measured aspect, not to the card's", () => {
    const shape: PackageShape = {
      kind: "pouch",
      cutout: "/g/wide-cutout.webp",
      outline: { aspect: 2, points: [] },
    };
    mount({ game: { ...carded, shape } });

    pendingLoad("/g/wide-cutout.webp").succeed();

    expect(built.layouts.at(-1)).toEqual(
      layoutPackage({
        shape,
        size: carded.size,
        coverAspect: 1000 / 700,
        titleCardFront: true,
      })
    );
  });
});

/** The camera the scene renders through, read off its first pass. */
function renderedCamera(): PerspectiveCamera {
  const pass = built.passes[0];
  if (!(pass instanceof StageRenderPass)) {
    throw new Error("The scene's first pass is not its stage render");
  }
  const { camera } = pass;
  if (!(camera instanceof PerspectiveCamera)) {
    throw new Error("The scene renders through no perspective camera");
  }
  return camera;
}

describe("GameBoxScene camera", () => {
  it.each([{ interactive: false }, { interactive: true }])(
    "looks at the box from where it is placed (interactive: $interactive)",
    ({ interactive }) => {
      const position = new Vector3(-4, 1.5, 3);
      mount({
        game: carded,
        options: { interactive, autoRotate: false, cameraPosition: position },
      });

      const direction = renderedCamera().getWorldDirection(new Vector3());
      const toBox = position.clone().negate().normalize();
      expect(direction.x).toBeCloseTo(toBox.x);
      expect(direction.y).toBeCloseTo(toBox.y);
      expect(direction.z).toBeCloseTo(toBox.z);
    }
  );
});

describe("GameBoxScene colours", () => {
  it("mounts a title card whose colour it cannot read instead of throwing", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const unreadable: GameBoxInput = {
      ...carded,
      covers: { front: { ...CARD, background: "oklch(0.6 0.1 30)" } },
    };
    expect(() => mount({ game: unreadable })).not.toThrow();
  });
});

describe("GameBoxScene load reporting", () => {
  it("reports a title-card-only box as loaded at once when its card draws at once", () => {
    const onLoad = vi.fn();
    mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad).toHaveBeenCalledWith({ failedArtwork: [] });
  });

  it("keeps a box whose caller's onLoad throws, and reports what it threw apart", () => {
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    const error = new Error("the caller's bug");
    const onLoad = vi.fn(() => {
      throw error;
    });

    const { scene } = mount({ game: carded, options: { onLoad } });
    expect(shownFront()).not.toBeNull();
    expect(reported).toHaveBeenCalledExactlyOnceWith(error);

    cardDrawing.fails = true;
    const renamed = { ...carded, covers: { front: { ...CARD, name: "Azul" } } };
    expect(() => scene.update(renamed)).not.toThrow();
    expect(reported).toHaveBeenCalledTimes(2);
  });

  it("holds a title-card-only box's load until the card has drawn", () => {
    cardDrawing.deferred = true;
    const onLoad = vi.fn();
    mount({ game: carded, options: { onLoad } });
    expect(onLoad).not.toHaveBeenCalled();

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad).toHaveBeenCalledWith({ failedArtwork: [] });
  });

  it("holds a carded box's load past its back cover until the card has drawn", () => {
    cardDrawing.deferred = true;
    const onLoad = vi.fn();
    mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });

    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).not.toHaveBeenCalled();

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it("reports the front as failed when the title card cannot draw", () => {
    cardDrawing.fails = true;
    const onLoad = vi.fn();
    mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad).toHaveBeenCalledWith({ failedArtwork: ["front"] });
  });

  it("releases a held load with the front failed when a waiting card cannot draw", () => {
    cardDrawing.deferred = true;
    cardDrawing.fails = true;
    const onLoad = vi.fn();
    mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });

    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).not.toHaveBeenCalled();

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad).toHaveBeenCalledWith({ failedArtwork: ["front"] });
  });

  it("reports a card that fails at the font timeout and again when the font arrives only once", () => {
    cardDrawing.deferred = true;
    cardDrawing.fails = true;
    const onLoad = vi.fn();
    mount({ game: carded, options: { onLoad } });
    const [draw] = cardDrawing.waiting.splice(0);
    if (!draw) throw new Error("No card drawing waiting");

    // The real card draws at the font timeout and once more when the font loads.
    draw();
    draw();
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({
      failedArtwork: ["front"],
    });
  });

  it("holds a settled load past an update to a card of a new shape until the new card has drawn", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(1);

    // Dropping the back settles the load at once, while the new card waits to draw.
    cardDrawing.deferred = true;
    scene.update({ ...carded, size: { width: 300, height: 300, depth: 60 } });
    expect(onLoad).toHaveBeenCalledTimes(1);

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: [] });
  });

  it("holds a settled load past an update to a card of the same shape until it has drawn again", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(1);

    // The old card stays drawn on the texture until the redraw finishes.
    cardDrawing.deferred = true;
    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });
    expect(onLoad).toHaveBeenCalledTimes(1);

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: [] });
  });

  it("passes on what a title card's painting threw with the failed front", () => {
    cardDrawing.fails = true;
    const thrown = new TypeError("context.roundRect is not a function");
    cardDrawing.cause = thrown;
    const onLoad = vi.fn();
    mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({
      failedArtwork: ["front"],
      frontFailureCause: thrown,
    });
  });

  it("leaves the cause unset for a card with no 2D context", () => {
    cardDrawing.fails = true;
    const onLoad = vi.fn();
    mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledOnce();
    expect(onLoad.mock.calls[0]?.[0].frontFailureCause).toBeUndefined();
  });

  it("forgets a card's failure once a new card starts drawing, and holds the load for it", () => {
    cardDrawing.fails = true;
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({
      failedArtwork: ["front"],
    });

    cardDrawing.fails = false;
    cardDrawing.deferred = true;
    scene.update({
      ...carded,
      covers: { front: { ...CARD, ink: "#000000" }, back: "/g/back-2.webp" },
    });
    pendingLoad("/g/back-2.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(1);

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: [] });
  });

  it("reports a load that settles after an update whose card redrew at once", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(1);

    scene.update({
      ...carded,
      covers: { front: { ...CARD, ink: "#000000" }, back: "/g/back-2.webp" },
    });
    expect(onLoad).toHaveBeenCalledTimes(1);

    pendingLoad("/g/back-2.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: [] });
  });

  it("reports the front as failed when an updated card fails at once", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(1);

    cardDrawing.fails = true;
    scene.update({
      ...carded,
      covers: { front: { ...CARD, ink: "#000000" }, back: "/g/back-2.webp" },
    });
    pendingLoad("/g/back-2.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: ["front"] });
  });

  it("reports the front as failed when a card redraw fails after the load was reported", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    const back = pendingLoad("/g/back.webp");
    back.fail();
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({
      failedArtwork: ["back"],
    });

    cardDrawing.deferred = true;
    cardDrawing.fails = true;
    scene.update({
      ...carded,
      covers: { front: { ...CARD, ink: "#000000" }, back: "/g/back.webp" },
    });
    expect(onLoad).toHaveBeenCalledTimes(1);

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({
      failedArtwork: ["front", "back"],
    });
  });

  it("reports the front as failed when a card redraw fails at once after the load was reported", () => {
    const onLoad = vi.fn();
    const { scene } = mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({ failedArtwork: [] });

    cardDrawing.fails = true;
    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: ["front"] });
  });

  it("reports a card that fails at once only once with the load its update settles", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).toHaveBeenCalledTimes(1);

    // Dropping the back settles the load inside the update.
    cardDrawing.fails = true;
    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: ["front"] });
  });

  it("reports nothing more when a card redraw succeeds after the load was reported", () => {
    const onLoad = vi.fn();
    const { scene } = mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledTimes(1);

    cardDrawing.deferred = true;
    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });
    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it("reports the load again without the card's failure when a later redraw succeeds", () => {
    const onLoad = vi.fn();
    cardDrawing.fails = true;
    const { scene } = mount({ game: carded, options: { onLoad } });
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({
      failedArtwork: ["front"],
    });

    cardDrawing.fails = false;
    cardDrawing.deferred = true;
    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });
    expect(onLoad).toHaveBeenCalledTimes(1);

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: [] });
  });

  it("reports the load again without the card's failure when a redraw succeeds at once", () => {
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    cardDrawing.fails = true;
    pendingLoad("/g/back.webp").fail();
    scene.update({
      ...carded,
      covers: { front: { ...CARD, ink: "#000000" }, back: "/g/back.webp" },
    });
    expect(onLoad).toHaveBeenLastCalledWith({
      failedArtwork: ["front", "back"],
    });
    const reports = onLoad.mock.calls.length;

    cardDrawing.fails = false;
    scene.update({
      ...carded,
      covers: { front: { ...CARD, ink: "#ffffff" }, back: "/g/back.webp" },
    });
    expect(onLoad).toHaveBeenCalledTimes(reports + 1);
    expect(onLoad).toHaveBeenLastCalledWith({ failedArtwork: ["back"] });
  });

  it("drops a held load once an update starts a new load, and reports the new one", () => {
    cardDrawing.deferred = true;
    const onLoad = vi.fn();
    const { scene } = mount({
      game: { ...carded, covers: { front: CARD, back: "/g/back.webp" } },
      options: { onLoad },
    });
    pendingLoad("/g/back.webp").succeed();
    expect(onLoad).not.toHaveBeenCalled();

    scene.update({
      ...carded,
      covers: { front: CARD, back: "/g/back-2.webp" },
    });
    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).not.toHaveBeenCalled();

    pendingLoad("/g/back-2.webp").succeed();
    expect(onLoad).toHaveBeenCalledExactlyOnceWith({ failedArtwork: [] });
  });

  it("waits for the cover of a box that has one", () => {
    const onLoad = vi.fn();
    mount({
      game: { ...carded, covers: { front: "/g/cover.webp" } },
      options: { onLoad },
    });
    expect(onLoad).not.toHaveBeenCalled();

    pendingLoad("/g/cover.webp").succeed();
    expect(onLoad).toHaveBeenCalledWith({ failedArtwork: [] });
  });
});

type AnimationLoopSpy = MockInstance<WebGLRenderer["setAnimationLoop"]>;

/** Mounts a box with its loop spied on. A default box swings, so its loop keeps running. */
function mountSpied({
  game = carded,
  options = {},
}: {
  game?: GameBoxInput;
  options?: GameBoxOptions;
} = {}) {
  const element = document.createElement("div");
  document.body.append(element);
  const renderer = new WebGLRenderer();
  const setAnimationLoop = vi.spyOn(renderer, "setAnimationLoop");
  const scene = new GameBoxScene({ element, game, options, renderer });
  scenes.push(scene);
  return { scene, renderer, setAnimationLoop };
}

/** Whether the last change to the loop started it rather than stopped it. */
function isLooping(setAnimationLoop: AnimationLoopSpy): boolean {
  return typeof setAnimationLoop.mock.lastCall?.[0] === "function";
}

/** Draws one frame of the running loop at `time`. */
function drawFrame({
  setAnimationLoop,
  time,
}: {
  setAnimationLoop: AnimationLoopSpy;
  time: number;
}): void {
  const loop = setAnimationLoop.mock.lastCall?.[0];
  if (!loop) throw new Error("The loop is not running");
  // The scene's frame reads only the time; outside WebXR there is no frame to pass.
  Reflect.apply(loop, undefined, [time]);
}

/** Mounts a still box and lets its loop go to sleep. */
function mountAsleep(options: GameBoxOptions = {}) {
  const mounted = mountSpied({ options: { ...options, autoRotate: false } });
  const { setAnimationLoop } = mounted;
  const now = performance.now();
  drawFrame({ setAnimationLoop, time: now });
  drawFrame({ setAnimationLoop, time: now + 4_000 });
  expect(setAnimationLoop).toHaveBeenLastCalledWith(null);
  setAnimationLoop.mockClear();
  return mounted;
}

function pointer({
  type,
  pointerId,
}: {
  type: string;
  pointerId: number;
}): PointerEvent {
  return new PointerEvent(type, { pointerId, bubbles: true });
}

describe("GameBoxScene waking on release", () => {
  it("stays asleep for a release of a pointer never pressed on the box", () => {
    const { setAnimationLoop } = mountAsleep();

    document.dispatchEvent(pointer({ type: "pointerup", pointerId: 5 }));
    document.dispatchEvent(pointer({ type: "pointercancel", pointerId: 6 }));

    expect(setAnimationLoop).not.toHaveBeenCalled();
  });

  it("wakes for a wheel on the box, so a wake would show", () => {
    const { renderer, setAnimationLoop } = mountAsleep();

    renderer.domElement.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 10, ctrlKey: true })
    );

    expect(setAnimationLoop).toHaveBeenCalledWith(expect.any(Function));
  });

  it("stays asleep for a plain wheel on the box, which scrolls the page", () => {
    const { renderer, setAnimationLoop } = mountAsleep();

    renderer.domElement.dispatchEvent(new WheelEvent("wheel", { deltaY: 10 }));

    expect(setAnimationLoop).not.toHaveBeenCalled();
  });

  it("counts a Control or Meta wheel as an interaction that pauses the swing, and not a plain one", () => {
    const wheel = vi.spyOn(BoxMotion.prototype, "wheel");
    try {
      const { renderer } = mountSpied({ options: { autoRotate: true } });
      const canvas = renderer.domElement;

      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 10 }));
      expect(wheel).not.toHaveBeenCalled();
      canvas.dispatchEvent(
        new WheelEvent("wheel", { deltaY: 10, ctrlKey: true })
      );
      canvas.dispatchEvent(
        new WheelEvent("wheel", { deltaY: 10, metaKey: true })
      );
      expect(wheel).toHaveBeenCalledTimes(2);
    } finally {
      wheel.mockRestore();
    }
  });

  it("lets go of a held pointer when the canvas loses its capture, so the loop can rest", () => {
    const { renderer, setAnimationLoop } = mountAsleep();
    const canvas = renderer.domElement;
    // jsdom has no pointer capture; the trackball asks for it on every press.
    canvas.setPointerCapture = vi.fn();

    canvas.dispatchEvent(pointer({ type: "pointerdown", pointerId: 1 }));
    expect(isLooping(setAnimationLoop)).toBe(true);
    canvas.dispatchEvent(pointer({ type: "lostpointercapture", pointerId: 1 }));

    const now = performance.now();
    drawFrame({ setAnimationLoop, time: now });
    drawFrame({ setAnimationLoop, time: now + 4_000 });
    expect(isLooping(setAnimationLoop)).toBe(false);
  });
});

describe("GameBoxScene updates", () => {
  it("stays asleep for an update with an unchanged game", () => {
    const { scene, setAnimationLoop } = mountAsleep();

    scene.update(structuredClone(carded));

    expect(setAnimationLoop).not.toHaveBeenCalled();
  });

  it("keeps the last game it could lay out when an update cannot be laid out", () => {
    const covered: GameBoxInput = {
      ...carded,
      covers: { front: "/g/cover.webp" },
    };
    const { scene } = mount({ game: covered });
    const flat: GameBoxInput = {
      ...covered,
      covers: { front: "/g/flat.webp" },
      size: { width: 270, height: 310, depth: 0 },
    };

    expect(() => scene.update(flat)).toThrow(RangeError);
    // The cover arriving reorients the package, laid out again from the kept game.
    const cover = pendingLoad("/g/cover.webp");
    expect(() => cover.succeed()).not.toThrow();
    expect(shownFront()).toBe(cover.texture);
    // The same bad game is tried again, not skipped as unchanged.
    expect(() => scene.update(flat)).toThrow(RangeError);
  });

  it("keeps the last package shown when the next one cannot be built", () => {
    const { scene } = mount({ game: carded });
    const card = shownFront();
    expect(built.fronts).toHaveLength(1);

    built.modelFails = true;
    const resized: GameBoxInput = {
      ...carded,
      size: { width: 300, height: 300, depth: 60 },
    };
    expect(() => scene.update(resized)).toThrow(RangeError);
    expect(built.disposed.has(0)).toBe(false);

    // Going back to the old game shows the package still built for it.
    built.modelFails = false;
    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });
    expect(built.fronts).toHaveLength(1);
    expect(built.disposed.has(0)).toBe(false);
    expect(shownFront()).toBe(card);
  });

  it("wakes for an update that changes the colours", () => {
    const { scene, setAnimationLoop } = mountAsleep();

    scene.update({ ...carded, covers: { front: { ...CARD, ink: "#000000" } } });

    expect(isLooping(setAnimationLoop)).toBe(true);
  });
});

describe("GameBoxScene loop gating", () => {
  function showTab(state: DocumentVisibilityState): void {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  /** Stands in for jsdom's missing IntersectionObserver and reports on demand. */
  class FakeIntersectionObserver {
    static readonly instances: FakeIntersectionObserver[] = [];
    readonly #callback: (entries: IntersectionObserverEntry[]) => void;
    readonly #targets: Element[] = [];

    constructor(callback: (entries: IntersectionObserverEntry[]) => void) {
      this.#callback = callback;
      FakeIntersectionObserver.instances.push(this);
    }

    observe(target: Element): void {
      this.#targets.push(target);
    }

    unobserve(): void {}
    disconnect(): void {}

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }

    report({ isIntersecting }: { isIntersecting: boolean }): void {
      const entries = this.#targets.map((target) => {
        const rect = target.getBoundingClientRect();
        const entry: IntersectionObserverEntry = {
          boundingClientRect: rect,
          intersectionRatio: isIntersecting ? 1 : 0,
          intersectionRect: rect,
          isIntersecting,
          rootBounds: null,
          target,
          time: performance.now(),
        };
        return entry;
      });
      this.#callback(entries);
    }
  }

  it("stops drawing while the tab is hidden, and draws again once it shows", () => {
    const { setAnimationLoop } = mountSpied();
    expect(isLooping(setAnimationLoop)).toBe(true);

    showTab("hidden");
    expect(isLooping(setAnimationLoop)).toBe(false);

    showTab("visible");
    expect(isLooping(setAnimationLoop)).toBe(true);
  });

  it("stops drawing while the box is off screen, and draws again once it is back", () => {
    FakeIntersectionObserver.instances.splice(0);
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    const { setAnimationLoop } = mountSpied();
    const observer = FakeIntersectionObserver.instances.at(-1);
    if (!observer) throw new Error("The scene never observed the box");
    expect(isLooping(setAnimationLoop)).toBe(true);

    observer.report({ isIntersecting: false });
    expect(isLooping(setAnimationLoop)).toBe(false);

    observer.report({ isIntersecting: true });
    expect(isLooping(setAnimationLoop)).toBe(true);
  });
});

describe("GameBoxScene keyboard", () => {
  const keyboard = {
    label: "Catan box",
    description: "Arrow keys turn and tilt the box.",
  };

  it("makes the canvas a named focus stop described by its keys", () => {
    const { renderer } = mountSpied({ options: { keyboard } });
    const canvas = renderer.domElement;

    expect(canvas.tabIndex).toBe(0);
    expect(canvas.getAttribute("role")).toBe("application");
    expect(canvas.getAttribute("aria-label")).toBe(keyboard.label);
    const describedBy = canvas.getAttribute("aria-describedby");
    if (!describedBy) throw new Error("The canvas has no description");
    expect(document.getElementById(describedBy)?.textContent).toBe(
      keyboard.description
    );
  });

  it("puts each of several class names on the canvas instead of throwing", () => {
    const { renderer } = mountSpied({
      options: { keyboard: { ...keyboard, className: " box-canvas  focus " } },
    });

    expect([...renderer.domElement.classList]).toEqual(["box-canvas", "focus"]);
  });

  it("takes a view key and wakes the loop for it", () => {
    const { renderer, setAnimationLoop } = mountAsleep({ keyboard });
    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      cancelable: true,
    });

    renderer.domElement.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(isLooping(setAnimationLoop)).toBe(true);
  });

  it("leaves the browser's zoom shortcut alone", () => {
    const { renderer, setAnimationLoop } = mountAsleep({ keyboard });
    const event = new KeyboardEvent("keydown", {
      key: "+",
      ctrlKey: true,
      cancelable: true,
    });

    renderer.domElement.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(setAnimationLoop).not.toHaveBeenCalled();
  });

  it("removes its description when it is disposed", () => {
    const { scene, renderer } = mountSpied({ options: { keyboard } });
    const describedBy = renderer.domElement.getAttribute("aria-describedby");
    if (!describedBy) throw new Error("The canvas has no description");

    scenes.splice(scenes.indexOf(scene), 1);
    scene.dispose();

    expect(document.getElementById(describedBy)).toBeNull();
  });
});

describe("GameBoxScene view steps", () => {
  it("steps the view as its key does, without taking keys, and wakes the loop for it", () => {
    preferMotion({ reduced: true });
    const { scene, setAnimationLoop } = mountAsleep();
    const camera = renderedCamera();
    const start = camera.position.clone();

    scene.step("turn-right");

    expect(isLooping(setAnimationLoop)).toBe(true);
    expect(camera.position.distanceTo(start)).toBeGreaterThan(0.1);
    scene.step("turn-left");
    expect(camera.position.distanceTo(start)).toBeCloseTo(0);
  });

  it("lands where the same key lands", () => {
    preferMotion({ reduced: true });
    const { scene, renderer } = mountAsleep({
      keyboard: { label: "Catan box", description: "Keys." },
    });
    const camera = renderedCamera();

    scene.step("tilt-up");
    const stepped = camera.position.clone();
    scene.step("reset");
    const reset = camera.position.clone();
    renderer.domElement.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp" })
    );

    expect(camera.position.distanceTo(stepped)).toBeCloseTo(0);
    expect(stepped.distanceTo(reset)).toBeGreaterThan(0.1);
  });
});

describe("GameBoxScene touch", () => {
  it("lets a vertical swipe on the box scroll the page, after the trackball set its own touch action", () => {
    const { renderer } = mountSpied();

    expect(lastTrackball()).toBeDefined();
    expect(renderer.domElement.style.touchAction).toBe("pan-y");
  });

  it("leaves the canvas's touch action alone on a box that takes no input", () => {
    const { renderer } = mountSpied({ options: { interactive: false } });

    expect(renderer.domElement.style.touchAction).toBe("");
  });

  it("lets go of a pointer the page took for a scroll, so the loop can rest", () => {
    const { renderer, setAnimationLoop } = mountAsleep();
    const canvas = renderer.domElement;
    canvas.setPointerCapture = vi.fn();

    canvas.dispatchEvent(pointer({ type: "pointerdown", pointerId: 3 }));
    canvas.dispatchEvent(pointer({ type: "pointercancel", pointerId: 3 }));

    const now = performance.now();
    drawFrame({ setAnimationLoop, time: now });
    drawFrame({ setAnimationLoop, time: now + 4_000 });
    expect(isLooping(setAnimationLoop)).toBe(false);
  });
});

/** A touch at `x` px across and `y` px down a 400 px canvas, its middle by default. */
function touchAt({
  type,
  pointerId,
  x = 200,
  y = 200,
}: {
  type: string;
  pointerId: number;
  x?: number;
  y?: number;
}): PointerEvent {
  return new PointerEvent(type, {
    pointerId,
    pointerType: "touch",
    bubbles: true,
    clientX: x,
    clientY: y,
  });
}

describe("GameBoxScene scrolled touch", () => {
  /** Mounts a box whose canvas takes pointers and measures 400 px square. */
  function mountTouchable(options: GameBoxOptions = {}) {
    const mounted = mountSpied({ options });
    const canvas = mounted.renderer.domElement;
    canvas.setPointerCapture = vi.fn();
    canvas.releasePointerCapture = vi.fn();
    // jsdom lays nothing out, so the canvas reports the square it would measure.
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    return { ...mounted, canvas };
  }

  it("leaves the box where it was over a vertical swipe the page takes for a scroll, and swings on", () => {
    const { canvas, setAnimationLoop } = mountTouchable();
    const camera = renderedCamera();
    let time = performance.now();
    drawFrame({ setAnimationLoop, time });
    const position = camera.position.clone();

    canvas.dispatchEvent(touchAt({ type: "pointerdown", pointerId: 3 }));
    for (let move = 1; move <= 8; move += 1) {
      document.dispatchEvent(
        touchAt({ type: "pointermove", pointerId: 3, y: 200 + move * 4 })
      );
      time += 16;
      drawFrame({ setAnimationLoop, time });
      expect(camera.position.distanceTo(position)).toBe(0);
    }
    canvas.dispatchEvent(
      touchAt({ type: "pointercancel", pointerId: 3, y: 232 })
    );

    // Still swinging well past the 3 seconds a box at rest draws for.
    drawFrame({ setAnimationLoop, time: time + 16 });
    drawFrame({ setAnimationLoop, time: time + 4_000 });
    expect(isLooping(setAnimationLoop)).toBe(true);
    expect(camera.position.distanceTo(position)).toBe(0);
  });

  it("undoes the turn of a sideways touch the page cancels", () => {
    const { canvas, setAnimationLoop } = mountTouchable();
    const camera = renderedCamera();
    let time = performance.now();
    drawFrame({ setAnimationLoop, time });
    const position = camera.position.clone();

    canvas.dispatchEvent(touchAt({ type: "pointerdown", pointerId: 3 }));
    for (let move = 1; move <= 8; move += 1) {
      document.dispatchEvent(
        touchAt({ type: "pointermove", pointerId: 3, x: 200 + move * 5 })
      );
      time += 16;
      drawFrame({ setAnimationLoop, time });
    }
    expect(camera.position.distanceTo(position)).toBeGreaterThan(0.01);

    canvas.dispatchEvent(
      touchAt({ type: "pointercancel", pointerId: 3, x: 240 })
    );
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
  });

  it("carries a key step a vertical swipe paused on from the pose it was paused at", () => {
    // Each scene's camera, by the render pass that draws it.
    const cameras = (): PerspectiveCamera[] =>
      built.passes.flatMap((pass) =>
        pass instanceof StageRenderPass &&
        pass.camera instanceof PerspectiveCamera
          ? [pass.camera]
          : []
      );
    const touched = mountTouchable({ autoRotate: false });
    const untouched = mountTouchable({ autoRotate: false });
    const [touchedCamera, untouchedCamera] = cameras();
    if (!touchedCamera || !untouchedCamera) throw new Error("No cameras");
    // Input is timed by a clock that stands still while the frames run on, so
    // the step and the touch are timed apart from the frames that draw them.
    let time = performance.now();
    vi.spyOn(performance, "now").mockReturnValue(time);
    for (const { scene, setAnimationLoop } of [touched, untouched]) {
      drawFrame({ setAnimationLoop, time });
      scene.step("turn-right");
      drawFrame({ setAnimationLoop, time: time + 16 });
      drawFrame({ setAnimationLoop, time: time + 32 });
    }
    time += 32;
    drawFrame({
      setAnimationLoop: untouched.setAnimationLoop,
      time: time + 16,
    });

    touched.canvas.dispatchEvent(
      touchAt({ type: "pointerdown", pointerId: 3 })
    );
    for (let move = 1; move <= 8; move += 1) {
      document.dispatchEvent(
        touchAt({ type: "pointermove", pointerId: 3, y: 200 + move * 4 })
      );
      time += 16;
      drawFrame({ setAnimationLoop: touched.setAnimationLoop, time });
    }
    touched.canvas.dispatchEvent(
      touchAt({ type: "pointercancel", pointerId: 3, y: 232 })
    );
    drawFrame({ setAnimationLoop: touched.setAnimationLoop, time: time + 16 });

    expect(
      touchedCamera.position.distanceTo(untouchedCamera.position)
    ).toBeLessThan(1e-9);
  });

  it("keeps the turn of a touch that was lifted, and holds the swing back", () => {
    const { renderer, setAnimationLoop } = mountSpied();
    const canvas = renderer.domElement;
    canvas.setPointerCapture = vi.fn();
    canvas.releasePointerCapture = vi.fn();
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    let time = performance.now();
    drawFrame({ setAnimationLoop, time });

    canvas.dispatchEvent(touchAt({ type: "pointerdown", pointerId: 3 }));
    for (let move = 1; move <= 8; move += 1) {
      document.dispatchEvent(
        touchAt({ type: "pointermove", pointerId: 3, y: 200 + move * 2 })
      );
      time += 16;
      drawFrame({ setAnimationLoop, time });
    }
    document.dispatchEvent(
      touchAt({ type: "pointerup", pointerId: 3, y: 216 })
    );

    drawFrame({ setAnimationLoop, time: time + 16 });
    drawFrame({ setAnimationLoop, time: time + 4_000 });
    expect(isLooping(setAnimationLoop)).toBe(false);
  });
});

describe("GameBoxScene failure reporting", () => {
  it("reports a lost context once, stops drawing, and never draws again", () => {
    const onFailure = vi.fn();
    const { renderer, setAnimationLoop } = mountSpied({
      options: { onFailure },
    });
    const canvas = renderer.domElement;
    expect(isLooping(setAnimationLoop)).toBe(true);

    canvas.dispatchEvent(new Event("webglcontextlost"));
    canvas.dispatchEvent(new Event("webglcontextlost"));

    expect(onFailure).toHaveBeenCalledOnce();
    expect(onFailure).toHaveBeenCalledWith("context-lost");
    expect(isLooping(setAnimationLoop)).toBe(false);

    setAnimationLoop.mockClear();
    canvas.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 10, ctrlKey: true })
    );
    expect(setAnimationLoop).not.toHaveBeenCalled();
  });

  /** Draws `count` frames `intervalMs` apart, the first at `start`. */
  function drawFrames({
    setAnimationLoop,
    start,
    count,
    intervalMs,
  }: {
    setAnimationLoop: AnimationLoopSpy;
    start: number;
    count: number;
    intervalMs: number;
  }): void {
    for (let index = 0; index < count; index += 1) {
      drawFrame({ setAnimationLoop, time: start + index * intervalMs });
    }
  }

  it("reports a slow device once, on the 71st frame of a spell drawn 60 ms apart", () => {
    const onSlow = vi.fn();
    const { setAnimationLoop } = mountSpied({ options: { onSlow } });
    const start = performance.now();

    drawFrames({ setAnimationLoop, start, count: 70, intervalMs: 60 });
    expect(onSlow).not.toHaveBeenCalled();

    drawFrames({
      setAnimationLoop,
      start: start + 70 * 60,
      count: 20,
      intervalMs: 60,
    });
    expect(onSlow).toHaveBeenCalledOnce();
  });

  it("draws nothing more in the frame whose onSlow disposes the scene", () => {
    const render = vi.spyOn(EffectComposer.prototype, "render");
    const disposeOnSlow = vi.fn(() => scene.dispose());
    const { scene, setAnimationLoop } = mountSpied({
      options: { onSlow: disposeOnSlow },
    });
    // The mount runs the composer once with nothing drawn, to compile what it draws with.
    render.mockClear();
    const start = performance.now();

    drawFrames({ setAnimationLoop, start, count: 70, intervalMs: 60 });
    expect(render).toHaveBeenCalledTimes(70);

    drawFrame({ setAnimationLoop, time: start + 70 * 60 });
    expect(disposeOnSlow).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledTimes(70);
  });

  it("does not report a device that draws 71 frames 16 ms apart", () => {
    const onSlow = vi.fn();
    const { setAnimationLoop } = mountSpied({ options: { onSlow } });

    drawFrames({
      setAnimationLoop,
      start: performance.now(),
      count: 71,
      intervalMs: 16,
    });
    expect(onSlow).not.toHaveBeenCalled();
  });
});

/** A reduced-motion preference a test can change, as `matchMedia` reports it. */
class FakeMotionPreference extends EventTarget {
  matches: boolean;

  constructor({ matches }: { matches: boolean }) {
    super();
    this.matches = matches;
  }

  change({ matches }: { matches: boolean }): void {
    this.matches = matches;
    const event = new Event("change");
    Object.defineProperty(event, "matches", { value: matches });
    this.dispatchEvent(event);
  }
}

function preferMotion({ reduced }: { reduced: boolean }): FakeMotionPreference {
  const preference = new FakeMotionPreference({ matches: reduced });
  vi.stubGlobal("matchMedia", () => preference);
  return preference;
}

function lastTrackball(): BoxTrackballControls {
  const trackball = trackballs.made.at(-1);
  if (!trackball) throw new Error("The scene built no trackball");
  return trackball;
}

describe("GameBoxScene reduced motion", () => {
  it("lets a drag coast when motion is allowed", () => {
    preferMotion({ reduced: false });
    mountSpied();

    expect(lastTrackball().staticMoving).toBe(false);
  });

  it("stops a drag where it is let go while reduced motion is asked for", () => {
    preferMotion({ reduced: true });
    mountSpied();

    expect(lastTrackball().staticMoving).toBe(true);
  });

  it("follows the preference when it changes while mounted", () => {
    const preference = preferMotion({ reduced: false });
    mountSpied();
    const trackball = lastTrackball();

    preference.change({ matches: true });
    expect(trackball.staticMoving).toBe(true);

    preference.change({ matches: false });
    expect(trackball.staticMoving).toBe(false);
  });

  it("does not coast on a drag made under reduced motion once the preference is dropped", () => {
    const preference = preferMotion({ reduced: true });
    const { renderer, setAnimationLoop } = mountAsleep();
    const canvas = renderer.domElement;
    canvas.setPointerCapture = vi.fn();
    canvas.releasePointerCapture = vi.fn();
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    const camera = renderedCamera();
    let time = performance.now();

    canvas.dispatchEvent(mouseAt({ type: "pointerdown", x: 200 }));
    for (let move = 1; move <= 8; move += 1) {
      document.dispatchEvent(
        mouseAt({ type: "pointermove", x: 200 + move * 4 })
      );
      time += 16;
      drawFrame({ setAnimationLoop, time });
    }
    document.dispatchEvent(mouseAt({ type: "pointerup", x: 232 }));
    time += 16;
    drawFrame({ setAnimationLoop, time });

    preference.change({ matches: false });
    const position = camera.position.clone();
    for (let frame = 1; frame <= 4; frame += 1) {
      time += 16;
      drawFrame({ setAnimationLoop, time });
    }
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
  });
});

/** A mouse at `x` px across the middle of a 400 px canvas. */
function mouseAt({ type, x }: { type: string; x: number }): PointerEvent {
  return new PointerEvent(type, {
    pointerId: 1,
    pointerType: "mouse",
    bubbles: true,
    clientX: x,
    clientY: 200,
  });
}

describe("GameBoxScene first frame", () => {
  const covered: GameBoxInput = {
    ...carded,
    covers: { front: "/g/cover.webp" },
  };

  /** The browser gets through all it was asked, and what that has it asked next. */
  function catchUp(): void {
    while (gpu.waits.length > 0) gpu.waits.shift()?.();
  }

  /** A program the browser has yet to link once something is compiled, and waits that last. */
  function nextProgram(): void {
    gpu.holdWaits = true;
    gpu.next.push({ getUniforms: () => undefined });
  }

  it("neither draws nor reports a load until the programs are linked, then does both", () => {
    nextProgram();
    const onLoad = vi.fn();
    const { setAnimationLoop } = mountSpied({ options: { onLoad } });
    expect(onLoad).not.toHaveBeenCalled();
    expect(isLooping(setAnimationLoop)).toBe(false);

    catchUp();
    expect(onLoad).toHaveBeenCalledOnce();
    expect(isLooping(setAnimationLoop)).toBe(true);
  });

  it("reports a settled title card only once the browser has drawn the environment", () => {
    nextProgram();
    const onLoad = vi.fn();
    const { setAnimationLoop } = mountSpied({ options: { onLoad } });
    // The programs are linked and the environment is sent to be drawn.
    gpu.waits.shift()?.();
    expect(gpu.waits).toHaveLength(1);
    expect(onLoad).not.toHaveBeenCalled();
    expect(isLooping(setAnimationLoop)).toBe(false);

    gpu.waits.shift()?.();
    expect(onLoad).toHaveBeenCalledOnce();
    expect(isLooping(setAnimationLoop)).toBe(true);
    expect(gpu.waits).toEqual([]);
  });

  it("holds the first frame for programs an update starts while the environment is drawn", () => {
    nextProgram();
    const onLoad = vi.fn();
    const { scene, setAnimationLoop } = mountSpied({ options: { onLoad } });
    gpu.waits.shift()?.();
    nextProgram();
    scene.update({
      ...carded,
      shape: { kind: "tube", diameter: 80, height: 300 },
    });
    // The environment's wait ends first, with the tube's programs still linking.
    gpu.waits.shift()?.();
    expect(onLoad).not.toHaveBeenCalled();
    expect(isLooping(setAnimationLoop)).toBe(false);

    catchUp();
    expect(onLoad).toHaveBeenCalledOnce();
    expect(isLooping(setAnimationLoop)).toBe(true);
  });

  it("still waits for the environment when an update needs no new program meanwhile", () => {
    nextProgram();
    const draw = vi.spyOn(PMREMGenerator.prototype, "fromScene");
    const onLoad = vi.fn();
    const { scene } = mountSpied({ options: { onLoad } });
    gpu.waits.shift()?.();
    const draws = draw.mock.calls.length;
    scene.update({
      ...carded,
      size: { width: 200, height: 200, depth: 50 },
    });
    expect(onLoad).not.toHaveBeenCalled();
    expect(gpu.waits).toHaveLength(1);

    catchUp();
    expect(onLoad).toHaveBeenCalledOnce();
    expect(draw).toHaveBeenCalledTimes(draws);
  });

  it("draws on through a later change of shape that needs no new program", () => {
    const { scene, setAnimationLoop } = mountSpied();
    gpu.holdWaits = true;
    scene.update({
      ...carded,
      size: { width: 200, height: 200, depth: 50 },
    });
    expect(gpu.waits).toEqual([]);
    expect(isLooping(setAnimationLoop)).toBe(true);
  });

  it("reports nothing once disposed or lost while the environment is drawn", () => {
    nextProgram();
    const onLoad = vi.fn();
    const { scene } = mountSpied({ options: { onLoad } });
    gpu.waits.shift()?.();
    const late = [...gpu.waits];
    scene.dispose();
    expect(gpu.waits).toEqual([]);
    for (const onCaughtUp of late) onCaughtUp();

    nextProgram();
    const { renderer } = mountSpied({ options: { onLoad } });
    gpu.waits.shift()?.();
    renderer.domElement.dispatchEvent(new Event("webglcontextlost"));
    catchUp();
    expect(onLoad).not.toHaveBeenCalled();
  });

  it("starts its programs in tasks after the mount, and none once disposed before them", () => {
    gpu.holdTasks = true;
    const compile = vi.spyOn(EffectComposer.prototype, "render");
    const onLoad = vi.fn();
    const { scene } = mountSpied({ options: { onLoad } });
    expect(compile).not.toHaveBeenCalled();
    while (gpu.tasks.length > 0) gpu.tasks.shift()?.();
    expect(compile).toHaveBeenCalledOnce();
    expect(onLoad).toHaveBeenCalledOnce();

    const { scene: gone } = mountSpied();
    gone.dispose();
    expect(gpu.tasks).toEqual([]);
    scene.dispose();
  });

  it("starts no program on a context lost before its tasks", () => {
    gpu.holdTasks = true;
    const compile = vi.spyOn(EffectComposer.prototype, "render");
    const { renderer } = mountSpied();
    renderer.domElement.dispatchEvent(new Event("webglcontextlost"));
    while (gpu.tasks.length > 0) gpu.tasks.shift()?.();
    expect(compile).not.toHaveBeenCalled();
  });

  it("draws nothing before the artwork is there, however long the programs are ready", () => {
    gpu.holdUploads = true;
    const onLoad = vi.fn();
    const { setAnimationLoop } = mountSpied({
      game: covered,
      options: { onLoad },
    });
    pendingLoad("/g/cover.webp").succeed();
    expect(isLooping(setAnimationLoop)).toBe(false);
    expect(onLoad).not.toHaveBeenCalled();

    for (const upload of gpu.uploads.splice(0)) upload();
    expect(onLoad).toHaveBeenCalledOnce();
    expect(isLooping(setAnimationLoop)).toBe(true);
  });

  it("holds the drawing again for a package of another kind, and reports no load twice", () => {
    const onLoad = vi.fn();
    const { scene, setAnimationLoop } = mountSpied({ options: { onLoad } });
    expect(isLooping(setAnimationLoop)).toBe(true);

    nextProgram();
    scene.update({
      ...carded,
      shape: { kind: "tube", diameter: 80, height: 300 },
    });
    expect(isLooping(setAnimationLoop)).toBe(false);

    catchUp();
    expect(isLooping(setAnimationLoop)).toBe(true);
    const reports = onLoad.mock.calls.length;
    scene.update({
      ...carded,
      shape: { kind: "tube", diameter: 80, height: 300 },
      sideColor: "#112233",
    });
    expect(onLoad).toHaveBeenCalledTimes(reports);
  });

  it("holds a load for a card repainted while the programs were linking", () => {
    nextProgram();
    const onLoad = vi.fn();
    const { scene } = mountSpied({ options: { onLoad } });
    cardDrawing.deferred = true;
    scene.update({ ...carded, covers: { front: { ...CARD, name: "Azul" } } });
    catchUp();
    expect(onLoad).not.toHaveBeenCalled();

    for (const draw of cardDrawing.waiting.splice(0)) draw();
    expect(onLoad).toHaveBeenCalledOnce();
  });

  it("frees everything and does nothing more when it is disposed half way", () => {
    nextProgram();
    const freed = vi.spyOn(WebGLRenderTarget.prototype, "dispose");
    const onLoad = vi.fn();
    const { scene, renderer, setAnimationLoop } = mountSpied({
      options: { onLoad },
    });
    const loseContext = vi.spyOn(renderer, "forceContextLoss");
    const late = [...gpu.waits];
    scene.dispose();

    expect(gpu.waits).toEqual([]);
    expect(freed).toHaveBeenCalled();
    expect(loseContext).toHaveBeenCalledOnce();
    expect(document.querySelector("canvas")).toBeNull();
    for (const onCaughtUp of late) onCaughtUp();
    expect(onLoad).not.toHaveBeenCalled();
    expect(isLooping(setAnimationLoop)).toBe(false);
  });

  it("reports only the loss when the context goes half way", () => {
    nextProgram();
    const onLoad = vi.fn();
    const onFailure = vi.fn();
    const { renderer, setAnimationLoop } = mountSpied({
      options: { onLoad, onFailure },
    });
    renderer.domElement.dispatchEvent(new Event("webglcontextlost"));
    catchUp();
    expect(onFailure).toHaveBeenCalledExactlyOnceWith("context-lost");
    expect(onLoad).not.toHaveBeenCalled();
    expect(isLooping(setAnimationLoop)).toBe(false);
  });
});

describe("GameBoxScene resolution", () => {
  it("sizes the canvas once, before any program starts, and not again for a size it has", () => {
    let report = (): void => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    const setSize = vi.spyOn(WebGLRenderer.prototype, "setSize");
    const compile = vi.spyOn(EffectComposer.prototype, "render");
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(343);
    const height = vi
      .spyOn(HTMLElement.prototype, "clientHeight", "get")
      .mockReturnValue(343);
    mountSpied();
    report();

    expect(setSize).toHaveBeenCalledOnce();
    const [sizedAt = Number.NaN] = setSize.mock.invocationCallOrder;
    expect(sizedAt).toBeLessThan(compile.mock.invocationCallOrder[0] ?? 0);

    height.mockReturnValue(300);
    report();
    expect(setSize).toHaveBeenCalledTimes(2);
  });

  it("draws at the new pixel ratio when it changes with no change of size", () => {
    const query = new EventTarget();
    vi.stubGlobal("matchMedia", () => query);
    vi.stubGlobal("devicePixelRatio", 1);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    const { renderer, setAnimationLoop } = mountAsleep();
    const setPixelRatio = vi.spyOn(renderer, "setPixelRatio");

    vi.stubGlobal("devicePixelRatio", 1.5);
    query.dispatchEvent(new Event("change"));
    expect(setPixelRatio).toHaveBeenLastCalledWith(1.5);
    expect(setAnimationLoop).toHaveBeenLastCalledWith(expect.any(Function));
  });
});

describe("GameBoxScene teardown", () => {
  it("gives the context back before disposing the renderer, and reports no loss for it", () => {
    const onFailure = vi.fn();
    const { scene, renderer } = mountSpied({ options: { onFailure } });
    const forceContextLoss = vi.spyOn(renderer, "forceContextLoss");
    const dispose = vi.spyOn(renderer, "dispose");

    scenes.splice(scenes.indexOf(scene), 1);
    scene.dispose();

    expect(forceContextLoss).toHaveBeenCalledOnce();
    expect(dispose).toHaveBeenCalledOnce();
    const [lossOrder] = forceContextLoss.mock.invocationCallOrder;
    const [disposeOrder] = dispose.mock.invocationCallOrder;
    expect(lossOrder).toBeLessThan(disposeOrder ?? 0);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("frees the canvas and its context when a game it cannot lay out throws", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const renderer = new WebGLRenderer();
    const forceContextLoss = vi.spyOn(renderer, "forceContextLoss");
    const dispose = vi.spyOn(renderer, "dispose");
    const setAnimationLoop = vi.spyOn(renderer, "setAnimationLoop");
    const onFailure = vi.fn();
    const flat: GameBoxInput = {
      ...carded,
      size: { width: 270, height: 310, depth: 0 },
    };

    expect(
      () =>
        new GameBoxScene({
          element,
          game: flat,
          options: { onFailure },
          renderer,
        })
    ).toThrow(RangeError);

    expect(element.querySelector("canvas")).toBeNull();
    expect(forceContextLoss).toHaveBeenCalledOnce();
    expect(dispose).toHaveBeenCalledOnce();
    expect(onFailure).not.toHaveBeenCalled();
    expect(setAnimationLoop).not.toHaveBeenCalledWith(expect.any(Function));
    expect(trackballs.disposed.has(lastTrackball())).toBe(true);
  });
});
