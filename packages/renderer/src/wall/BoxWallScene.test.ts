// @vitest-environment jsdom
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Group,
  Light,
  type Object3D,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  WebGLRenderer,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PROBE_MEASURED_FRAMES,
  PROBE_SKIPPED_FRAMES,
} from "../loading/FrameTimeProbe.js";
import {
  addStudioLights,
  placeRestingFollowLight,
  STUDIO_EXPOSURE,
} from "../scene/studio.js";
import type {
  BoxWallOptions,
  GameBoxInput,
  TitleCard,
  WallBoxInput,
  WallBoxStatus,
  WallView,
} from "../types.js";
import { BoxWallScene, NEAR_SCREEN_MARGIN } from "./BoxWallScene.js";
import { COLUMN_YAW, GRID_LIFT_YAW, LIFT_MS } from "./wallPose.js";

/** What the fake renderer was asked to do, newest last. */
const drawing = vi.hoisted(() => {
  const record: {
    viewports: number[][];
    /** For each render, the groups of the scene that were visible. */
    renders: Object3D[][];
    loop: ((time: number) => void) | null;
    renderers: number;
    /** The scene last rendered, with its lights. */
    scene: Object3D | null;
  } = { viewports: [], renders: [], loop: null, renderers: 0, scene: null };
  return record;
});

/** Each package model built, by the layout kind it was built for, and which were disposed. */
const built = vi.hoisted(() => {
  const kinds: string[] = [];
  const disposed: number[] = [];
  const paints: unknown[] = [];
  /** For each model, the artwork it was shown, and whether with a texture. */
  const shown: Array<Array<{ artwork: string; hasTexture: boolean }>> = [];
  return { kinds, disposed, paints, shown };
});

/**
 * What a test has the browser still to do: the programs the next compile
 * starts, the waits for the browser to catch up, and, while `holdUploads` is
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
  };
});

/** Whether a fake title card fails to paint, and the cards made. */
const cards = vi.hoisted(() => {
  const made: unknown[] = [];
  return { fails: false, made };
});

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeRenderer {
    readonly domElement = document.createElement("canvas");
    readonly capabilities = { getMaxAnisotropy: () => 1 };
    readonly info = { programs: gpu.programs };
    getContext() {
      return { isContextLost: () => false, getExtension: () => null };
    }
    compile(): void {
      gpu.programs.push(...gpu.next.splice(0));
    }
    autoClear = true;
    toneMapping = 0;
    toneMappingExposure = 1;
    outputColorSpace = "";
    #pixelRatio = 1;
    #size = { width: 0, height: 0 };
    constructor() {
      drawing.renderers += 1;
    }
    setClearColor(): void {}
    setAnimationLoop(loop: ((time: number) => void) | null): void {
      drawing.loop = loop;
    }
    getPixelRatio(): number {
      return this.#pixelRatio;
    }
    setPixelRatio(ratio: number): void {
      this.#pixelRatio = ratio;
    }
    getSize(target: InstanceType<typeof actual.Vector2>) {
      return target.set(this.#size.width, this.#size.height);
    }
    setSize(...[width = 0, height = 0]: number[]): void {
      this.#size = { width, height };
    }
    setScissorTest(): void {}
    clear(): void {}
    clearDepth(): void {}
    setViewport(...rect: number[]): void {
      drawing.viewports.push(rect);
    }
    setScissor(): void {}
    render(scene: InstanceType<typeof actual.Scene>): void {
      drawing.scene = scene;
      drawing.renders.push(
        scene.children.filter(
          (child) => child instanceof actual.Group && child.visible
        )
      );
    }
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

// The mount's second task runs inside it, unless a test holds it.
vi.mock("../loading/nextTask.js", () => ({
  nextTask: (task: () => void) => {
    if (gpu.holdTasks) gpu.tasks.push(task);
    else task();
    return () => gpu.tasks.splice(0);
  },
}));

vi.mock("../loading/whenCaughtUp.js", () => ({
  whenCaughtUp: ({ onCaughtUp }: { onCaughtUp: () => void }) => {
    gpu.waits.push(onCaughtUp);
    return () => {
      gpu.waits.splice(gpu.waits.indexOf(onCaughtUp), 1);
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

vi.mock("../model/createPackageModel.js", async () => {
  const { Group: ModelGroup } = await import("three");
  return {
    createPackageModel: ({ layout }: { layout: { kind: string } }) => {
      const index = built.kinds.length;
      built.kinds.push(layout.kind);
      const shown: Array<{ artwork: string; hasTexture: boolean }> = [];
      built.shown.push(shown);
      return {
        object: new ModelGroup(),
        showArtwork: ({
          artwork,
          texture,
        }: {
          artwork: string;
          texture: unknown;
        }) => shown.push({ artwork, hasTexture: texture !== null }),
        paint: (colors: unknown) => built.paints.push(colors),
        dispose: () => built.disposed.push(index),
      };
    },
  };
});

vi.mock("../title-card/TitleCardTexture.js", async () => {
  const { CanvasTexture: CardTexture } = await import("three");
  class FakeTitleCardTexture {
    readonly #texture = new CardTexture(document.createElement("canvas"));
    constructor({
      card,
      onDraw,
      onFailure,
    }: {
      card: unknown;
      onDraw: (texture: CanvasTexture) => void;
      onFailure: (cause?: unknown) => void;
    }) {
      cards.made.push(card);
      if (cards.fails) onFailure(new Error("The card could not paint."));
      else onDraw(this.#texture);
    }
    dispose(): void {}
  }
  return { TitleCardTexture: FakeTitleCardTexture };
});

/** Stands in for the browser's observer: a test says which slots are near the screen. */
class FakeIntersectionObserver implements IntersectionObserver {
  static made: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();
  readonly root = null;
  readonly scrollMargin = "";
  readonly thresholds = [];
  readonly #callback: IntersectionObserverCallback;
  readonly rootMargin: string;
  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    this.#callback = callback;
    this.rootMargin = options?.rootMargin ?? "";
    FakeIntersectionObserver.made.push(this);
  }
  observe(element: Element): void {
    this.observed.add(element);
  }
  unobserve(element: Element): void {
    this.observed.delete(element);
  }
  disconnect(): void {
    this.observed.clear();
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  report({ target, near }: { target: Element; near: boolean }): void {
    const entry: IntersectionObserverEntry = {
      target,
      isIntersecting: near,
      intersectionRatio: near ? 1 : 0,
      boundingClientRect: target.getBoundingClientRect(),
      intersectionRect: new DOMRect(),
      rootBounds: null,
      time: 0,
    };
    this.#callback([entry], this);
  }
}

/** Stands in for the browser's resize observer: a test says when something resized. */
class FakeResizeObserver implements ResizeObserver {
  static made: FakeResizeObserver[] = [];
  readonly observed = new Set<Element>();
  readonly #callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
    FakeResizeObserver.made.push(this);
  }
  observe(element: Element): void {
    this.observed.add(element);
  }
  unobserve(element: Element): void {
    this.observed.delete(element);
  }
  disconnect(): void {
    this.observed.clear();
  }
  resize(): void {
    this.#callback([], this);
  }
}

interface PendingLoad {
  url: string;
  succeed: () => void;
  fail: () => void;
}

let pendingLoads: PendingLoad[];
let reducedMotion: boolean;
const walls: BoxWallScene[] = [];

beforeEach(() => {
  drawing.viewports.length = 0;
  drawing.renders.length = 0;
  drawing.loop = null;
  drawing.renderers = 0;
  built.kinds.length = 0;
  built.disposed.length = 0;
  built.paints.length = 0;
  built.shown.length = 0;
  drawing.scene = null;
  FakeResizeObserver.made = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  layOutPage();
  cards.fails = false;
  cards.made.length = 0;
  FakeIntersectionObserver.made = [];
  gpu.programs.splice(0);
  gpu.next.splice(0);
  gpu.waits.splice(0);
  gpu.uploads.splice(0);
  gpu.holdUploads = false;
  gpu.tasks.splice(0);
  gpu.holdTasks = false;
  pendingLoads = [];
  reducedMotion = false;
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return reducedMotion;
    },
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.spyOn(TextureLoader.prototype, "load").mockImplementation(
    (url, onLoad, _progress, onError) => {
      const image = document.createElement("img");
      Object.defineProperty(image, "naturalWidth", { value: 700 });
      Object.defineProperty(image, "naturalHeight", { value: 1000 });
      const texture = new CanvasTexture(image);
      pendingLoads.push({
        url,
        succeed: () => onLoad?.(texture),
        fail: () => onError?.(new Error(`failed ${url}`)),
      });
      return texture;
    }
  );
});

afterEach(() => {
  for (const wall of walls.splice(0)) wall.dispose();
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

const COVERED: GameBoxInput = {
  size: { width: 220, height: 300, depth: 70 },
  covers: { front: "/covers/catan.webp" },
  sideColor: "#182828",
  edgeColor: "#0e1818",
  coverAspect: 0.7,
};

function wallBox({
  game = COVERED,
  view = "grid",
}: {
  game?: GameBoxInput;
  view?: WallView;
} = {}): WallBoxInput {
  return { game, card: CARD, view };
}

/** The renderer the last wall was handed. */
let lastRenderer: WebGLRenderer | null = null;

function mountWall(options: BoxWallOptions = {}): BoxWallScene {
  const container = document.createElement("div");
  document.body.append(container);
  lastRenderer = new WebGLRenderer();
  const wall = new BoxWallScene({
    container,
    options,
    renderer: lastRenderer,
  });
  walls.push(wall);
  const canvas = container.querySelector("canvas");
  if (canvas) layOutCanvas(canvas);
  return wall;
}

/** The page's height, and how far it is scrolled; jsdom lays nothing out. */
const page = { height: 800, scrollTop: 0 };

/** The window is 1000 by 800 pixels, over a page as tall and as scrolled as `page` says. */
function layOutPage(): void {
  page.height = 800;
  page.scrollTop = 0;
  const root = document.documentElement;
  vi.spyOn(root, "clientWidth", "get").mockReturnValue(1000);
  vi.spyOn(root, "clientHeight", "get").mockReturnValue(800);
  vi.spyOn(root, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, -page.scrollTop, 1000, page.height)
  );
}

/** Puts the canvas where its style says on the page, as a browser would. */
function layOutCanvas(canvas: HTMLCanvasElement): void {
  canvas.getBoundingClientRect = () =>
    new DOMRect(
      Number.parseFloat(canvas.style.left),
      Number.parseFloat(canvas.style.top) - page.scrollTop,
      Number.parseFloat(canvas.style.width),
      Number.parseFloat(canvas.style.height)
    );
}

/** A slot element laid out at `top`, 200 by 300 px. */
function slotAt(top: number): HTMLElement {
  const element = document.createElement("span");
  document.body.append(element);
  element.getBoundingClientRect = () => new DOMRect(100, top, 200, 300);
  return element;
}

function observer(): FakeIntersectionObserver {
  const made = FakeIntersectionObserver.made.at(-1);
  if (!made) throw new Error("The wall made no observer.");
  return made;
}

/** Places a box over `element` and brings it near the screen, recording its statuses. */
function placeNear({
  wall,
  element,
  box = wallBox(),
}: {
  wall: BoxWallScene;
  element: HTMLElement;
  box?: WallBoxInput;
}): WallBoxStatus[] {
  const statuses: WallBoxStatus[] = [];
  wall.setBox({ element, box, onStatus: (status) => statuses.push(status) });
  observer().report({ target: element, near: true });
  return statuses;
}

function frame(time: number): void {
  const loop = drawing.loop;
  if (!loop) throw new Error("The wall is not drawing.");
  loop(time);
}

function rotationOf(element: Object3D): number {
  return element.rotation.y;
}

describe("BoxWallScene", () => {
  it("draws every box on one canvas, each in its own viewport over its slot", () => {
    const wall = mountWall();
    const slots = [slotAt(0), slotAt(320), slotAt(640)];
    for (const element of slots) placeNear({ wall, element });
    for (const load of pendingLoads) load.succeed();

    frame(16);

    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    expect(drawing.renderers).toBe(1);
    expect(drawing.renders).toHaveLength(3);
    for (const visible of drawing.renders) expect(visible).toHaveLength(1);
    expect(new Set(drawing.renders.map(([group]) => group)).size).toBe(3);
    const lefts = drawing.viewports.map(([x]) => x);
    expect(new Set(lefts).size).toBe(1);
    expect(lefts[0]).toBeLessThan(100);
  });

  it("lays the canvas in the page, out of the pointer's way and hidden from assistive technology", () => {
    mountWall();
    const canvas = document.querySelector("canvas");

    expect(canvas?.style.position).toBe("absolute");
    expect(canvas?.style.pointerEvents).toBe("none");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
  });

  it("builds only the boxes within a screen of the window, and frees one that leaves", () => {
    const wall = mountWall();
    const near = slotAt(0);
    const far = slotAt(5000);
    const farStatuses: WallBoxStatus[] = [];
    placeNear({ wall, element: near });
    wall.setBox({
      element: far,
      box: wallBox(),
      onStatus: (status) => farStatuses.push(status),
    });

    expect(observer().rootMargin).toBe(NEAR_SCREEN_MARGIN);
    expect(observer().observed.has(far)).toBe(true);
    expect(built.kinds).toHaveLength(1);
    expect(farStatuses).toEqual([{ kind: "waiting", near: false }]);

    observer().report({ target: far, near: true });
    expect(built.kinds).toHaveLength(2);
    expect(farStatuses.at(-1)).toEqual({ kind: "waiting", near: true });

    observer().report({ target: far, near: false });
    expect(built.disposed).toEqual([1]);
    expect(farStatuses.at(-1)).toEqual({ kind: "waiting", near: false });
  });

  it("says a box is drawn once its cover has loaded, and not before", () => {
    const wall = mountWall();
    const statuses = placeNear({ wall, element: slotAt(0) });

    expect(statuses).toEqual([
      { kind: "waiting", near: false },
      { kind: "waiting", near: true },
    ]);
    pendingLoads[0]?.succeed();
    expect(statuses.at(-1)).toEqual({ kind: "drawn" });
  });

  it("draws the title card on the front of a box whose cover does not load", () => {
    const wall = mountWall();
    const statuses = placeNear({ wall, element: slotAt(0) });

    pendingLoads[0]?.fail();

    expect(cards.made).toEqual([CARD]);
    expect(statuses.at(-1)).toEqual({ kind: "drawn" });
  });

  it("leaves a pouch whose cutout does not load flat, since it cannot take the card", () => {
    const wall = mountWall();
    const statuses = placeNear({
      wall,
      element: slotAt(0),
      box: wallBox({
        game: {
          ...COVERED,
          shape: {
            kind: "pouch",
            cutout: "/cutouts/pouch.webp",
            outline: {
              aspect: 0.8,
              points: [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
            },
          },
        },
      }),
    });

    pendingLoads[0]?.fail();

    expect(cards.made).toEqual([]);
    expect(statuses.at(-1)).toEqual({ kind: "failed", reason: "cover-failed" });
  });

  it("reports a box it cannot lay out as failed, and still draws the others", () => {
    const wall = mountWall();
    const broken = placeNear({
      wall,
      element: slotAt(0),
      box: wallBox({
        game: { ...COVERED, size: { width: 0, height: 300, depth: 70 } },
      }),
    });
    const whole = placeNear({ wall, element: slotAt(320) });
    for (const load of pendingLoads) load.succeed();

    expect(broken.at(-1)).toMatchObject({
      kind: "failed",
      reason: "scene-failed",
    });
    expect(whole.at(-1)).toEqual({ kind: "drawn" });
    frame(16);
    expect(drawing.renders).toHaveLength(1);
  });

  it("reports a title card that cannot paint as failed, with what it threw", () => {
    cards.fails = true;
    const wall = mountWall();
    const statuses = placeNear({
      wall,
      element: slotAt(0),
      box: wallBox({ game: { ...COVERED, covers: { front: CARD } } }),
    });

    expect(statuses.at(-1)).toMatchObject({
      kind: "failed",
      reason: "card-failed",
      cause: expect.any(Error),
    });
  });

  it("stands a box spine out in the spine view, painted in its card's colours, loading no cover", () => {
    const wall = mountWall();
    const element = slotAt(0);
    const statuses = placeNear({
      wall,
      element,
      box: wallBox({ view: "spine" }),
    });

    expect(pendingLoads).toEqual([]);
    expect(cards.made).toEqual([]);
    expect(built.paints).toEqual([
      {
        sideColor: CARD.background,
        edgeColor: expect.any(String),
        isTitleCard: true,
      },
    ]);
    expect(statuses.at(-1)).toEqual({ kind: "drawn" });
    frame(16);
    const [group] = drawing.renders[0] ?? [];
    expect(group && rotationOf(group)).toBeCloseTo(-Math.PI / 2);
  });

  it("drifts column boxes with their place on the screen, and holds them still under reduced motion", () => {
    const wall = mountWall();
    const top = slotAt(-150);
    const bottom = slotAt(1000);
    placeNear({ wall, element: top, box: wallBox({ view: "column" }) });
    placeNear({ wall, element: bottom, box: wallBox({ view: "column" }) });
    for (const load of pendingLoads) load.succeed();
    const groups = (): Object3D[] => drawing.renders.flat();

    frame(16);
    const [topGroup, bottomGroup] = groups();
    expect(topGroup && rotationOf(topGroup)).not.toBeCloseTo(
      bottomGroup ? rotationOf(bottomGroup) : 0
    );

    reducedMotion = true;
    drawing.renders.length = 0;
    window.dispatchEvent(new Event("scroll"));
    frame(32);
    for (const group of groups()) expect(rotationOf(group)).toBe(COLUMN_YAW);
  });

  it("turns a lifted grid box over the lift's time, drawing until it settles", () => {
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    pendingLoads[0]?.succeed();
    frame(0);
    expect(drawing.loop).toBeNull();

    wall.setLifted({ element, lifted: true });
    frame(0);
    frame(LIFT_MS / 2);
    expect(drawing.loop).not.toBeNull();
    frame(LIFT_MS + 16);
    const [group] = drawing.renders.at(-1) ?? [];

    expect(group && rotationOf(group)).toBeCloseTo(GRID_LIFT_YAW);
    expect(drawing.loop).toBeNull();
  });

  it("never turns a lifted grid box under reduced motion", () => {
    reducedMotion = true;
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    pendingLoads[0]?.succeed();

    wall.setLifted({ element, lifted: true });
    frame(0);
    const [group] = drawing.renders.at(-1) ?? [];

    expect(group && rotationOf(group)).toBe(0);
    expect(drawing.loop).toBeNull();
  });

  it("leaves out a box the page hides, keeping it built, and draws it again once shown", () => {
    const wall = mountWall();
    const hidden = slotAt(0);
    placeNear({ wall, element: hidden });
    placeNear({ wall, element: slotAt(320) });
    for (const load of pendingLoads) load.succeed();

    wall.setHidden({ element: hidden, hidden: true });
    frame(16);
    expect(drawing.renders).toHaveLength(1);

    drawing.renders.length = 0;
    wall.setHidden({ element: hidden, hidden: false });
    expect(drawing.loop).not.toBeNull();
    frame(32);
    expect(drawing.renders).toHaveLength(2);
  });

  it("gives a still of a drawn box as the stage rests it, then draws the wall over it again", () => {
    const copied = vi.fn();
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation(() =>
        Object.assign(Object.create(null), { drawImage: copied })
      );
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    expect(wall.pictureOf(element)).toBeNull();
    for (const load of pendingLoads) load.succeed();
    frame(0);
    drawing.renders.length = 0;
    drawing.viewports.length = 0;

    const picture = wall.pictureOf(element);

    expect(picture?.width).toBe(480);
    expect(picture?.height).toBe(480);
    expect(copied).toHaveBeenCalledTimes(1);
    expect(drawing.viewports[0]?.slice(2)).toEqual([480, 480]);
    // The still, then the wall as it was.
    expect(drawing.renders).toHaveLength(2);
    getContext.mockRestore();
  });

  it("gives no still of a box standing in the spine view, nor of a slot with none", () => {
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element, box: wallBox({ view: "spine" }) });
    for (const load of pendingLoads) load.succeed();
    frame(0);

    expect(wall.pictureOf(element)).toBeNull();
    expect(wall.pictureOf(slotAt(320))).toBeNull();
  });

  it("keeps a box hidden that the page hid before its slot was placed, as on a wall mounted mid-travel", () => {
    const wall = mountWall();
    const hidden = slotAt(0);
    wall.setHidden({ element: hidden, hidden: true });
    placeNear({ wall, element: hidden });
    placeNear({ wall, element: slotAt(320) });
    for (const load of pendingLoads) load.succeed();

    frame(16);

    expect(drawing.renders).toHaveLength(1);
  });

  it("scrolls with the page, and draws again only once the window nears the canvas's edge", () => {
    page.height = 5000;
    const wall = mountWall();
    placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();
    frame(0);
    expect(drawing.loop).toBeNull();
    const canvas = document.querySelector("canvas");
    // A quarter of the window past its top, held at the page's top, and past its bottom.
    expect(canvas?.style.top).toBe("0px");
    expect(canvas?.style.height).toBe("1200px");

    page.scrollTop = 120;
    document.dispatchEvent(new Event("scroll"));
    expect(drawing.loop).toBeNull();

    page.scrollTop = 1000;
    document.dispatchEvent(new Event("scroll"));
    expect(drawing.loop).not.toBeNull();
    frame(16);
    expect(canvas?.style.top).toBe("800px");
  });

  it("draws for a scroll that turns a column's boxes, or that scrolls something in the page", () => {
    page.height = 5000;
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    pendingLoads[0]?.succeed();
    frame(0);

    element.dispatchEvent(new Event("scroll"));
    expect(drawing.loop).not.toBeNull();
    frame(16);
    expect(drawing.loop).toBeNull();

    placeNear({
      wall,
      element: slotAt(320),
      box: wallBox({ view: "column" }),
    });
    pendingLoads[1]?.succeed();
    frame(32);
    document.dispatchEvent(new Event("scroll"));
    expect(drawing.loop).not.toBeNull();
  });

  it("reports a lost context once and draws no more", () => {
    const onFailure = vi.fn();
    const wall = mountWall({ onFailure });
    placeNear({ wall, element: slotAt(0) });
    const canvas = document.querySelector("canvas");

    canvas?.dispatchEvent(new Event("webglcontextlost"));
    canvas?.dispatchEvent(new Event("webglcontextlost"));
    window.dispatchEvent(new Event("scroll"));

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith("context-lost");
    expect(drawing.loop).toBeNull();
  });

  it("calls a wall slow once its drawn frames run over the probe's limit", () => {
    const onSlow = vi.fn();
    const wall = mountWall({ onSlow });
    placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();

    let time = 0;
    frame(time);
    for (
      let index = 0;
      index < PROBE_SKIPPED_FRAMES + PROBE_MEASURED_FRAMES;
      index++
    ) {
      time += 80;
      frame(time);
    }

    expect(onSlow).toHaveBeenCalledTimes(1);
    expect(drawing.loop).toBeNull();
  });

  it("frees every box, the context and the canvas on dispose, reporting nothing", () => {
    const onFailure = vi.fn();
    const wall = mountWall({ onFailure });
    placeNear({ wall, element: slotAt(0) });

    wall.dispose();

    expect(built.disposed).toEqual([0]);
    expect(document.querySelector("canvas")).toBeNull();
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("takes a box away when its slot is removed", () => {
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });

    wall.removeBox(element);

    expect(built.disposed).toEqual([0]);
    expect(observer().observed.has(element)).toBe(false);
  });
});

/** Each light of a scene as the shader reads it: its kind, colour, intensity and place. */
function lightsOf(scene: Object3D): string[] {
  const lights: string[] = [];
  scene.traverse((child) => {
    if (child instanceof Light) {
      lights.push(
        `${child.type} ${child.color.getHexString()} ${child.intensity} ${child.position
          .toArray()
          .map((value) => value.toFixed(3))
          .join(",")}`
      );
    }
  });
  return lights;
}

function resizeObserver(): FakeResizeObserver {
  const made = FakeResizeObserver.made.at(-1);
  if (!made) throw new Error("The wall made no resize observer.");
  return made;
}

describe("BoxWallScene, when the page moves its slots", () => {
  it("draws a moved slot where it is now once redrawn, though nothing scrolled", () => {
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    pendingLoads[0]?.succeed();
    frame(0);
    expect(drawing.loop).toBeNull();
    const before = drawing.viewports.at(-1)?.[1] ?? 0;

    element.getBoundingClientRect = () => new DOMRect(100, 320, 200, 300);
    wall.redraw();

    // Drawn at once, in the frame the page moved it, with no loop left running.
    expect(drawing.viewports.at(-1)?.[1]).toBe(before - 320);
    expect(drawing.loop).toBeNull();
  });

  it("does not time a draw between frames, so a caller's redraws never make the wall look slow", () => {
    const onSlow = vi.fn();
    const wall = mountWall({ onSlow });
    placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();

    for (
      let index = 0;
      index < PROBE_SKIPPED_FRAMES + PROBE_MEASURED_FRAMES + 1;
      index++
    ) {
      wall.redraw();
    }

    expect(onSlow).not.toHaveBeenCalled();
    // The probe still wants the frames it measures.
    expect(drawing.loop).not.toBeNull();
  });

  it("draws at once when the page or a slot resizes, and stops watching a slot taken away", () => {
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    pendingLoads[0]?.succeed();
    frame(0);
    expect(drawing.loop).toBeNull();
    expect(resizeObserver().observed.has(document.documentElement)).toBe(true);
    expect(resizeObserver().observed.has(element)).toBe(true);

    drawing.renders.length = 0;
    resizeObserver().resize();
    expect(drawing.renders).toHaveLength(1);

    wall.removeBox(element);
    expect(resizeObserver().observed.has(element)).toBe(false);
  });
});

describe("BoxWallScene, keeping a slot's state", () => {
  it("lifts a box asked to lift before its package was built", () => {
    const wall = mountWall();
    const element = slotAt(0);
    wall.setBox({ element, box: wallBox(), onStatus: () => undefined });
    wall.setLifted({ element, lifted: true });
    expect(built.kinds).toHaveLength(0);

    observer().report({ target: element, near: true });
    pendingLoads[0]?.succeed();
    frame(0);
    frame(LIFT_MS + 16);
    const [group] = drawing.renders.at(-1) ?? [];

    expect(group && rotationOf(group)).toBeCloseTo(GRID_LIFT_YAW);
  });

  it("frees a box that fails while it is built, keeping nothing of it", () => {
    cards.fails = true;
    const wall = mountWall();
    const statuses = placeNear({
      wall,
      element: slotAt(0),
      box: wallBox({ game: { ...COVERED, covers: { front: CARD } } }),
    });

    expect(statuses.at(-1)).toMatchObject({ reason: "card-failed" });
    expect(built.disposed).toEqual([0]);

    cards.fails = false;
    placeNear({ wall, element: slotAt(320) });
    pendingLoads[0]?.succeed();
    frame(0);
    expect(
      drawing.scene?.children.filter((child) => child instanceof Group)
    ).toHaveLength(1);
  });

  it("keeps a failed box failed once it scrolls away, since it is not built again", () => {
    cards.fails = true;
    const wall = mountWall();
    const element = slotAt(0);
    const statuses = placeNear({
      wall,
      element,
      box: wallBox({ game: { ...COVERED, covers: { front: CARD } } }),
    });
    expect(statuses.at(-1)).toMatchObject({ kind: "failed" });

    observer().report({ target: element, near: false });
    observer().report({ target: element, near: true });

    expect(statuses.at(-1)).toMatchObject({ kind: "failed" });
  });

  it("builds a box placed again over the same element at once, without waiting for the observer", () => {
    const wall = mountWall();
    const element = slotAt(0);
    placeNear({ wall, element });
    wall.removeBox(element);

    wall.setBox({ element, box: wallBox(), onStatus: () => undefined });

    expect(built.kinds).toHaveLength(2);
  });

  it("shows a hang tab's loaded art again on the model rebuilt for the title card", () => {
    const wall = mountWall();
    placeNear({
      wall,
      element: slotAt(0),
      box: wallBox({
        game: {
          ...COVERED,
          shape: {
            kind: "box",
            hangTab: { url: "/tabs/catan.webp", heightFraction: 0.2 },
          },
        },
      }),
    });
    const tab = pendingLoads.find((load) => load.url === "/tabs/catan.webp");
    const front = pendingLoads.find((load) => load.url !== "/tabs/catan.webp");

    tab?.succeed();
    front?.fail();

    expect(built.kinds).toHaveLength(2);
    expect(built.shown[1]).toContainEqual({
      artwork: "hangTab",
      hasTexture: true,
    });
    expect(built.shown[1]).not.toContainEqual({
      artwork: "front",
      hasTexture: false,
    });
  });
});

describe("BoxWallScene's light", () => {
  it("lights a box as the stage does at rest: its lights, studio, tone mapping and exposure", () => {
    const wall = mountWall();
    placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();
    frame(0);
    const stage = new Scene();
    placeRestingFollowLight(
      addStudioLights({ scene: stage, castShadow: false })
    );

    if (!drawing.scene || !lastRenderer)
      throw new Error("The wall drew nothing.");
    expect(lightsOf(drawing.scene)).toEqual(lightsOf(stage));
    expect(drawing.scene).toMatchObject({ environment: expect.any(Texture) });
    expect(lastRenderer.toneMapping).toBe(ACESFilmicToneMapping);
    expect(lastRenderer.toneMappingExposure).toBe(STUDIO_EXPOSURE);
    expect(lastRenderer.outputColorSpace).toBe(SRGBColorSpace);
  });
});

describe("BoxWallScene first frame", () => {
  function catchUp(): void {
    for (const onCaughtUp of gpu.waits.splice(0)) onCaughtUp();
  }

  function nextProgram(): void {
    gpu.next.push({ getUniforms: () => undefined });
  }

  it("keeps a box waiting until its programs are linked, though its cover is there", () => {
    const wall = mountWall();
    nextProgram();
    const statuses = placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();
    wall.redraw();
    expect(statuses).not.toContainEqual({ kind: "drawn" });
    expect(drawing.renders).toEqual([]);

    catchUp();
    expect(statuses.filter(({ kind }) => kind === "drawn")).toHaveLength(1);
    frame(16);
    expect(drawing.renders).toHaveLength(1);
  });

  it("sizes the canvas before any program starts", () => {
    const setSize = vi.spyOn(WebGLRenderer.prototype, "setSize");
    const draw = vi.spyOn(PMREMGenerator.prototype, "fromScene");
    mountWall();
    const [sizedAt = Number.NaN] = setSize.mock.invocationCallOrder;
    expect(sizedAt).toBeLessThan(draw.mock.invocationCallOrder[0] ?? 0);
  });

  it("starts its programs in a task after the mount, for the boxes placed by then too", () => {
    gpu.holdTasks = true;
    const compile = vi.spyOn(WebGLRenderer.prototype, "compile");
    const wall = mountWall();
    const statuses = placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();
    expect(compile).not.toHaveBeenCalled();
    expect(statuses).not.toContainEqual({ kind: "drawn" });

    for (const task of gpu.tasks.splice(0)) task();
    expect(compile).toHaveBeenCalledOnce();
    expect(statuses.filter(({ kind }) => kind === "drawn")).toHaveLength(1);

    mountWall().dispose();
    expect(gpu.tasks).toEqual([]);
  });

  it("keeps a box waiting until its cover is uploaded", () => {
    gpu.holdUploads = true;
    const wall = mountWall();
    const statuses = placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();
    expect(statuses).not.toContainEqual({ kind: "drawn" });

    for (const upload of gpu.uploads.splice(0)) upload();
    expect(statuses.at(-1)).toEqual({ kind: "drawn" });
  });

  it("links a tin's title-card package before letting go of the one whose cover did not load", () => {
    const wall = mountWall();
    const compile = vi.spyOn(WebGLRenderer.prototype, "compile");
    const free = vi.spyOn(built.disposed, "push");
    const statuses = placeNear({
      wall,
      element: slotAt(0),
      box: wallBox({
        game: {
          ...COVERED,
          shape: { kind: "round-tin", diameter: 130, height: 45 },
        },
      }),
    });
    nextProgram();
    pendingLoads[0]?.fail();

    expect(built.kinds).toHaveLength(2);
    expect(built.disposed).toEqual([0]);
    expect(compile).toHaveBeenCalledTimes(2);
    expect(compile.mock.invocationCallOrder[1]).toBeLessThan(
      free.mock.invocationCallOrder[0] ?? 0
    );
    expect(statuses).not.toContainEqual({ kind: "drawn" });
    wall.redraw();
    expect(drawing.renders).toEqual([]);

    catchUp();
    expect(statuses.filter(({ kind }) => kind === "drawn")).toHaveLength(1);
  });

  it("reports a box once when its cover fails while its first programs are linking", () => {
    const wall = mountWall();
    nextProgram();
    const statuses = placeNear({ wall, element: slotAt(0) });
    nextProgram();
    pendingLoads[0]?.fail();
    expect(statuses).not.toContainEqual({ kind: "drawn" });

    catchUp();
    expect(statuses.filter(({ kind }) => kind === "drawn")).toHaveLength(1);
  });

  it("says nothing of a box taken away while its programs were linking", () => {
    const wall = mountWall();
    nextProgram();
    const element = slotAt(0);
    const statuses = placeNear({ wall, element });
    pendingLoads[0]?.succeed();
    wall.removeBox(element);
    catchUp();
    expect(statuses).not.toContainEqual({ kind: "drawn" });
  });

  it("reports a box once when its slot left the screen and came back meanwhile", () => {
    const wall = mountWall();
    nextProgram();
    const element = slotAt(0);
    const statuses = placeNear({ wall, element });
    observer().report({ target: element, near: false });
    observer().report({ target: element, near: true });
    pendingLoads.at(-1)?.succeed();
    catchUp();
    expect(statuses.filter(({ kind }) => kind === "drawn")).toHaveLength(1);
  });

  it("drops the wait and gives the context back when it is unmounted half way", () => {
    const wall = mountWall();
    nextProgram();
    const statuses = placeNear({ wall, element: slotAt(0) });
    pendingLoads[0]?.succeed();
    if (!lastRenderer) throw new Error("The wall has no renderer.");
    const loseContext = vi.spyOn(lastRenderer, "forceContextLoss");
    wall.dispose();

    expect(gpu.waits).toEqual([]);
    expect(loseContext).toHaveBeenCalledOnce();
    expect(document.querySelector("canvas")).toBeNull();
    expect(statuses).not.toContainEqual({ kind: "drawn" });
  });
});
