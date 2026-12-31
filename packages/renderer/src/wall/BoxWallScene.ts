import {
  type DirectionalLight,
  PerspectiveCamera,
  Scene,
  Vector2,
  WebGLRenderer,
} from "three";
import { FrameTimeProbe } from "../loading/FrameTimeProbe.js";
import { nextTask } from "../loading/nextTask.js";
import { ProgramLinker } from "../loading/ProgramLinker.js";
import { TextureUploads } from "../loading/TextureUploads.js";
import {
  addStudioLights,
  applyStudioOutput,
  placeRestingFollowLight,
  STUDIO_CAMERA,
  STUDIO_FOV_DEGREES,
  StudioEnvironment,
} from "../scene/studio.js";
import { watchPixelRatio } from "../scene/watchPixelRatio.js";
import { DEFAULT_TITLE_CARD_FONT } from "../title-card/titleCard.js";
import type {
  BoxWallOptions,
  WallBoxPlacement,
  WallBoxStatus,
} from "../types.js";
import { WallBox } from "./WallBox.js";
import {
  type CanvasBand,
  canvasBand,
  frameSlot,
  type GlRect,
  type ScreenRect,
  screenOffsetOf,
  WALL_FOV_DEGREES,
} from "./wallFraming.js";
import { driftsWithScroll } from "./wallPose.js";

const DEFAULT_MAX_PIXEL_RATIO = 2;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/**
 * How far past the screen a slot's box is mounted: one screen above and one
 * below, so a box is drawn before it scrolls in and freed once it is well out.
 */
export const NEAR_SCREEN_MARGIN = "100% 0px";

/** How far the canvas may be from its place before it is moved, under a layout engine's smallest step. */
const PLACEMENT_TOLERANCE = 0.05;

/** The longest side of a box's still (`pictureOf`), in CSS pixels: about the widest stage's. */
const PICTURE_MAX_SIZE = 480;

/** A placed box: where it draws, what it is, and its package while it is near the screen. */
interface WallSlot {
  placement: WallBoxPlacement;
  box: WallBox | null;
  /** Whether the programs its package draws with are linked, so drawing it does not hold up the page. */
  linked: boolean;
  near: boolean;
  /** Whether it is lifted, kept while its package is not built so the package takes it. */
  lifted: boolean;
  /** Set once its package could not be built, so it is not tried again until it is placed anew. */
  failed: boolean;
  /** Whether the page has the box away from its slot, as while a copy of it travels, so it is not drawn. */
  hidden: boolean;
}

/**
 * Every box of a collection view on one shared canvas: the canvas lies in the
 * page over the window and a little past it, so it scrolls with the slots, under
 * them and above nothing they show, and each box is drawn in its own viewport over its slot (three.js's multiple-elements pattern),
 * so a page holds one WebGL context however many boxes it shows. Only the boxes
 * of slots within a screen of the window are built; the others hold nothing. It
 * draws on demand: for a scroll that nears the canvas's edge or turns a box with
 * it, a resize of the window, the page or a slot, a texture, a lift, a caller's
 * `redraw` (the slots moved in the page), and while a lift turns or the frame-time probe measures, and stops otherwise. Owns every GPU
 * resource it creates, the renderer it is handed included.
 */
export class BoxWallScene {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(WALL_FOV_DEGREES, 1, 0.1, 100);
  /** The game page's camera at rest, for a box's still. */
  readonly #stageCamera = new PerspectiveCamera(
    STUDIO_FOV_DEGREES,
    1,
    0.1,
    100
  );
  readonly #environment: StudioEnvironment;
  readonly #linker: ProgramLinker;
  readonly #uploads: TextureUploads;
  readonly #followLight: DirectionalLight;
  readonly #slots = new Map<HTMLElement, WallSlot>();
  /** The elements the page has the box away from, kept for a slot placed after it asked. */
  readonly #hiddenElements = new Set<HTMLElement>();
  /**
   * Whether each slot element was last seen near the screen, kept after its box
   * is taken away, so a box placed again over the same element is built at once
   * rather than after the observer's next report.
   */
  readonly #nearness = new WeakMap<HTMLElement, boolean>();
  readonly #resizeObserver: ResizeObserver | null;
  readonly #probe: FrameTimeProbe | null;
  readonly #options: BoxWallOptions;
  readonly #fontFamily: string;
  readonly #maxPixelRatio: number;
  readonly #listeners = new AbortController();
  readonly #drawingSize = new Vector2();
  /** The canvas's `left` and `top`, from the page's element it is placed against. */
  readonly #canvasOffset = new Vector2();
  /** The part of the page the canvas covers, or null until it is placed. */
  #band: CanvasBand | null = null;
  readonly #nearObserver: IntersectionObserver | null;
  readonly #reducedMotionQuery: MediaQueryList | null;
  /** Drops the mount's second task. */
  #cancelStart: (() => void) | null = null;
  /** Whether that task has run, so programs can be compiled. */
  #started = false;
  /** Whether the environment has its picture; until then no box is drawn. */
  #environmentDrawn = false;
  #looping = false;
  #lastFrameTime: number | null = null;
  #visible: boolean;
  #contextLost = false;
  #disposed = false;

  constructor({
    container,
    options,
    renderer,
  }: {
    /** Where the canvas goes. It is placed by the window, so the container's own box does not matter. */
    container: HTMLElement;
    options: BoxWallOptions;
    /** From `BoxWallScene.createRenderer`. */
    renderer: WebGLRenderer;
  }) {
    this.#options = options;
    this.#fontFamily = options.titleCardFont ?? DEFAULT_TITLE_CARD_FONT;
    this.#maxPixelRatio = options.maxPixelRatio ?? DEFAULT_MAX_PIXEL_RATIO;
    this.#renderer = renderer;
    this.#renderer.autoClear = false;
    this.#renderer.setClearColor(0x000000, 0);
    applyStudioOutput(this.#renderer);
    BoxWallScene.#styleCanvas(this.#renderer.domElement);
    container.appendChild(this.#renderer.domElement);
    try {
      this.#linker = new ProgramLinker({ renderer: this.#renderer });
      this.#uploads = new TextureUploads({ renderer: this.#renderer });
      this.#environment = new StudioEnvironment({ renderer: this.#renderer });
      this.#followLight = addStudioLights({
        scene: this.#scene,
        castShadow: false,
      });
      placeRestingFollowLight(this.#followLight);
      this.#stageCamera.position.set(
        STUDIO_CAMERA.x,
        STUDIO_CAMERA.y,
        STUDIO_CAMERA.z
      );
      this.#stageCamera.lookAt(0, 0, 0);
      this.#probe = options.onSlow ? new FrameTimeProbe() : null;
      this.#visible = document.visibilityState === "visible";
      this.#reducedMotionQuery =
        typeof window.matchMedia === "function"
          ? window.matchMedia(REDUCED_MOTION_QUERY)
          : null;
      this.#nearObserver =
        typeof IntersectionObserver === "function"
          ? new IntersectionObserver(
              (entries) => this.#handleNearness(entries),
              { rootMargin: NEAR_SCREEN_MARGIN }
            )
          : null;
      // A slot that grows, or a page that grows above the slots (a disclosure
      // opening), moves boxes without a scroll or a window resize. The report
      // comes before the paint, so the boxes are drawn in the frame that moves them.
      this.#resizeObserver =
        typeof ResizeObserver === "function"
          ? new ResizeObserver(() => this.#drawNow())
          : null;
      this.#resizeObserver?.observe(document.documentElement);
      this.#listen();
      // Sized before any program starts: resizing a canvas waits for all it was asked to do.
      this.#placeCanvas();
      this.#cancelStart = nextTask(() => this.#start());
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /**
   * Creates the WebGL renderer for a transparent canvas, or returns null when the
   * browser cannot: no WebGL, or a context it refuses. three.js throws for both.
   */
  static createRenderer(): WebGLRenderer | null {
    try {
      return new WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return null;
    }
  }

  setBox(placement: WallBoxPlacement): void {
    const previous = this.#slots.get(placement.element);
    if (previous) {
      this.#release(previous);
    } else {
      this.#nearObserver?.observe(placement.element);
      this.#resizeObserver?.observe(placement.element);
    }
    const slot: WallSlot = {
      placement,
      box: null,
      linked: false,
      near: this.#isNear(placement.element),
      lifted: previous?.lifted ?? false,
      failed: false,
      hidden: this.#hiddenElements.has(placement.element),
    };
    this.#slots.set(placement.element, slot);
    placement.onStatus({ kind: "waiting", near: slot.near });
    if (slot.near) this.#mount(slot);
  }

  removeBox(element: HTMLElement): void {
    const slot = this.#slots.get(element);
    if (!slot) return;

    this.#nearObserver?.unobserve(element);
    this.#resizeObserver?.unobserve(element);
    this.#release(slot);
    this.#slots.delete(element);
    this.#wake();
  }

  setLifted({
    element,
    lifted,
  }: {
    element: HTMLElement;
    lifted: boolean;
  }): void {
    const slot = this.#slots.get(element);
    if (!slot) return;

    slot.lifted = lifted;
    slot.box?.setLifted({ lifted });
  }

  /**
   * Stops drawing the box over `element`, or draws it again, keeping it built either way; a slot
   * placed over `element` later starts hidden too.
   */
  setHidden({
    element,
    hidden,
  }: {
    element: HTMLElement;
    hidden: boolean;
  }): void {
    if (hidden) {
      this.#hiddenElements.add(element);
    } else {
      this.#hiddenElements.delete(element);
    }
    const slot = this.#slots.get(element);
    if (!slot || slot.hidden === hidden) return;

    slot.hidden = hidden;
    this.#wake();
  }

  /**
   * A still of the box over `element` as the game page's stage rests it. It is drawn on the wall's
   * own canvas, copied off and drawn over again before the browser paints.
   */
  pictureOf(element: HTMLElement): HTMLCanvasElement | null {
    const slot = this.#slots.get(element);
    if (!slot?.box || !this.#canDraw(slot)) return null;
    if (this.#contextLost || this.#disposed || !this.#visible) return null;
    if (!slot.box.placeAsStage()) return null;

    const drawn = this.#renderer.getSize(this.#drawingSize);
    const size = Math.floor(Math.min(drawn.x, drawn.y, PICTURE_MAX_SIZE));
    const side = Math.floor(size * this.#renderer.getPixelRatio());
    const picture = document.createElement("canvas");
    picture.width = side;
    picture.height = side;
    const context = picture.getContext("2d");
    if (context === null || side === 0) return null;

    const corner = { x: 0, y: drawn.y - size, width: size, height: size };
    this.#renderer.setScissorTest(false);
    this.#renderer.clear();
    this.#renderer.setScissorTest(true);
    this.#render({
      box: slot.box,
      viewport: corner,
      scissor: corner,
      camera: this.#stageCamera,
    });
    context.drawImage(
      this.#renderer.domElement,
      0,
      0,
      side,
      side,
      0,
      0,
      side,
      side
    );
    this.#drawNow();
    return picture;
  }

  /**
   * Draws again at once: for a caller whose slots moved in the page without a
   * scroll or a resize, as when the list is reordered.
   */
  redraw(): void {
    this.#drawNow();
  }

  dispose(): void {
    this.#disposed = true;
    this.#cancelStart?.();
    this.#stopLoop();
    this.#listeners.abort();
    this.#nearObserver?.disconnect();
    this.#resizeObserver?.disconnect();
    for (const slot of this.#slots.values()) this.#release(slot);
    this.#slots.clear();
    this.#uploads?.dispose();
    this.#linker?.dispose();
    this.#environment?.dispose();
    // The listeners are aborted, so the loss this causes is not reported.
    this.#renderer.forceContextLoss();
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
  }

  /** Builds a near slot's package; one that cannot be laid out is reported and left flat. */
  #mount(slot: WallSlot): void {
    if (slot.box || slot.failed || this.#contextLost || this.#disposed) return;

    const { placement } = slot;
    const report = (status: WallBoxStatus) => {
      if (status.kind !== "failed" && !this.#canDraw(slot)) return;
      if (status.kind === "failed") slot.failed = true;
      placement.onStatus(status);
      this.#wake();
    };
    try {
      const box = new WallBox({
        box: placement.box,
        fontFamily: this.#fontFamily,
        anisotropy: this.#renderer.capabilities.getMaxAnisotropy(),
        upload: (upload) => this.#uploads.add(upload),
        onStatus: report,
        requestFrame: () => this.#wake(),
        onRebuild: () => {
          // One rebuilt while it is made has no slot yet, and is linked below.
          if (slot.box) this.#link({ slot, box: slot.box });
        },
      });
      // A box that failed while it was built holds nothing worth keeping.
      if (slot.failed) {
        box.dispose();
        return;
      }
      box.setLifted({ lifted: slot.lifted });
      box.group.visible = false;
      this.#scene.add(box.group);
      slot.box = box;
      this.#link({ slot, box });
    } catch (cause) {
      slot.failed = true;
      placement.onStatus({ kind: "failed", reason: "scene-failed", cause });
    }
    this.#wake();
  }

  /**
   * The mount's second task: starts the environment's programs, whose blank map
   * the packages' own are compiled against, and those of the boxes placed so far.
   */
  #start(): void {
    if (this.#contextLost) return;

    this.#started = true;
    this.#linker.link({
      draw: () => {
        this.#scene.environment = this.#environment.draw();
      },
      onLinked: () => this.#handleEnvironmentLinked(),
    });
    for (const slot of this.#slots.values()) {
      if (slot.box) this.#link({ slot, box: slot.box });
    }
  }

  /** Links the programs a new package draws with, and shows it once they are; before `#start`, which does it then. */
  #link({ slot, box }: { slot: WallSlot; box: WallBox }): void {
    slot.linked = false;
    if (!this.#started) return;

    this.#linker.link({
      draw: () => this.#renderer.compile(box.group, this.#camera, this.#scene),
      onLinked: () => {
        // The slot may have let this box go, or taken another, in the meantime,
        // and a box rebuilt during the wait is told of by both of its links.
        if (slot.box !== box || slot.linked || this.#contextLost) return;

        slot.linked = true;
        this.#showLinked(slot);
      },
    });
  }

  /** Draws the environment, in a task of its own, and shows the boxes that waited for it. */
  #handleEnvironmentLinked(): void {
    if (this.#contextLost || this.#disposed) return;

    this.#scene.environment = this.#environment.draw();
    this.#environment.finish();
    this.#environmentDrawn = true;
    for (const slot of this.#slots.values()) this.#showLinked(slot);
  }

  /** Reports a box whose artwork came before it could be drawn, which was not reported then. */
  #showLinked(slot: WallSlot): void {
    if (!this.#canDraw(slot)) return;

    slot.placement.onStatus({ kind: "drawn" });
    this.#wake();
  }

  /** Whether a slot's box can be drawn whole: its artwork, its programs and the light it stands in. */
  #canDraw({ box, linked }: WallSlot): boolean {
    return this.#environmentDrawn && linked && (box?.isDrawn ?? false);
  }

  /** Whether an element is near the screen, as last seen; with no observer every slot is. */
  #isNear(element: HTMLElement): boolean {
    if (this.#nearObserver === null) return true;

    return this.#nearness.get(element) ?? false;
  }

  /**
   * Frees a slot's package, so its slot shows its flat front again, and says it
   * waits; a slot whose box failed stays failed, since it is not built again.
   */
  #release(slot: WallSlot): void {
    const { box } = slot;
    if (box) {
      slot.box = null;
      this.#scene.remove(box.group);
      box.dispose();
    }
    if (this.#disposed || slot.failed) return;

    slot.placement.onStatus({ kind: "waiting", near: slot.near });
  }

  #handleNearness(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      if (!(entry.target instanceof HTMLElement)) continue;
      const slot = this.#slots.get(entry.target);
      if (!slot) continue;

      this.#nearness.set(entry.target, entry.isIntersecting);
      const wasNear = slot.near;
      slot.near = entry.isIntersecting;
      if (slot.near) {
        // It now loads, so the caller waits on it until it draws or fails.
        if (!wasNear && !slot.failed && !this.#contextLost) {
          slot.placement.onStatus({ kind: "waiting", near: true });
        }
        this.#mount(slot);
      } else {
        this.#release(slot);
      }
    }
  }

  /** A scroll nears the canvas's edge and a resize moves the slots under it; visibility and the motion preference change what draws. */
  #listen(): void {
    const { signal } = this.#listeners;
    const wake = () => this.#wake();
    // Capturing, so a scroll inside any scrolling box moves the boxes too.
    window.addEventListener(
      "scroll",
      (event) => this.#handleScroll(event.target),
      { signal, passive: true, capture: true }
    );
    window.addEventListener("resize", wake, { signal });
    watchPixelRatio({ signal, onChange: wake });
    this.#renderer.domElement.addEventListener(
      "webglcontextlost",
      () => this.#handleContextLost(),
      { signal }
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        this.#visible = document.visibilityState === "visible";
        if (this.#visible) this.#wake();
        else this.#stopLoop();
      },
      { signal }
    );
    this.#reducedMotionQuery?.addEventListener("change", wake, { signal });
  }

  #handleContextLost(): void {
    if (this.#contextLost) return;

    this.#contextLost = true;
    this.#stopLoop();
    this.#options.onFailure?.("context-lost");
  }

  /** Draws again for a change, and keeps drawing while a box turns or the probe measures. */
  #wake(): void {
    if (this.#contextLost || this.#disposed || !this.#visible) return;
    if (this.#looping) return;

    this.#looping = true;
    this.#lastFrameTime = null;
    this.#renderer.setAnimationLoop((time) => this.#renderFrame(time));
  }

  #stopLoop(): void {
    if (!this.#looping) return;

    this.#looping = false;
    this.#renderer.setAnimationLoop(null);
  }

  /**
   * Puts the canvas over the band of the page round the window and sizes its
   * drawing to it, and returns where the canvas and the window are. The canvas
   * lies in the page, so a scroll carries it along with the slots under it.
   */
  #placeCanvas(): { canvas: ScreenRect; windowHeight: number } {
    const canvas = this.#renderer.domElement;
    const root = document.documentElement;
    const page = root.getBoundingClientRect();
    const width = root.clientWidth;
    const windowHeight = root.clientHeight;
    this.#band = this.#bandNow();
    const { height } = this.#band;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    // The element it is placed against is the page's own, so it is moved by how
    // far it is from where it should be.
    const placed = canvas.getBoundingClientRect();
    const left = page.left;
    const top = page.top + this.#band.top;
    if (
      Math.abs(left - placed.left) > PLACEMENT_TOLERANCE ||
      Math.abs(top - placed.top) > PLACEMENT_TOLERANCE
    ) {
      this.#canvasOffset.x += left - placed.left;
      this.#canvasOffset.y += top - placed.top;
      canvas.style.left = `${this.#canvasOffset.x}px`;
      canvas.style.top = `${this.#canvasOffset.y}px`;
    }

    const pixelRatio = Math.min(window.devicePixelRatio, this.#maxPixelRatio);
    if (this.#renderer.getPixelRatio() !== pixelRatio) {
      this.#renderer.setPixelRatio(pixelRatio);
    }
    const size = this.#renderer.getSize(this.#drawingSize);
    if (size.x !== width || size.y !== height) {
      this.#renderer.setSize(width, height, false);
    }
    return { canvas: { left, top, width, height }, windowHeight };
  }

  /** The band of the page the canvas should cover now: the one it covers while that still does. */
  #bandNow(): CanvasBand {
    const root = document.documentElement;
    const page = root.getBoundingClientRect();
    return canvasBand({
      windowTop: -page.top,
      windowHeight: root.clientHeight,
      pageHeight: page.height,
      current: this.#band,
    });
  }

  /**
   * A scroll of the page carries the canvas with its slots, so it draws only
   * once the window nears the canvas's edge, or while a box turns with its place
   * on the screen.
   */
  #handleScroll(target: EventTarget | null): void {
    const isPageScroll = target === document || target === window;
    const drifts =
      !(this.#reducedMotionQuery?.matches ?? false) &&
      [...this.#slots.values()].some(
        ({ box, placement }) =>
          box !== null && driftsWithScroll(placement.box.view)
      );
    if (isPageScroll && !drifts && this.#bandNow() === this.#band) return;

    this.#wake();
  }

  /**
   * Draws at once, so a change of the page's layout and the boxes over it show
   * in the same frame, and starts the loop only for what still moves. It is no
   * frame of the loop's, so the probe does not time it.
   */
  #drawNow(): void {
    if (this.#contextLost || this.#disposed || !this.#visible) return;

    const { drew, moving } = this.#draw({ deltaMs: 0 });
    if (moving || (drew && (this.#probe?.wantsFrames ?? false))) this.#wake();
  }

  /** `time` is the animation frame's timestamp, on the same clock as `performance.now()`. */
  #renderFrame(time: number): void {
    const previous = this.#lastFrameTime;
    this.#lastFrameTime = time;
    const deltaMs = previous === null ? 0 : time - previous;

    const { drew, moving } = this.#draw({ deltaMs });
    if (drew && previous !== null) this.#recordFrameTime(deltaMs);
    // A caller may unmount the wall from `onSlow`; nothing is left to draw with.
    if (this.#disposed) return;

    const measuring = drew && (this.#probe?.wantsFrames ?? false);
    if (!moving && !measuring) this.#stopLoop();
  }

  /** Draws every box over its slot, turned on by `deltaMs`; says whether any drew and any still turns. */
  #draw({ deltaMs }: { deltaMs: number }): { drew: boolean; moving: boolean } {
    const { canvas, windowHeight } = this.#placeCanvas();
    const reducedMotion = this.#reducedMotionQuery?.matches ?? false;
    this.#renderer.setScissorTest(false);
    this.#renderer.clear();
    this.#renderer.setScissorTest(true);

    let drew = false;
    let moving = false;
    for (const slot of this.#slots.values()) {
      const { box } = slot;
      if (!box || !this.#canDraw(slot) || slot.hidden) continue;

      const rect = slot.placement.element.getBoundingClientRect();
      box.place({
        screenOffset: screenOffsetOf({
          slot: rect,
          screenHeight: windowHeight,
        }),
        deltaMs,
        reducedMotion,
      });
      moving ||= box.isMoving;
      const frame = frameSlot({
        slot: {
          left: rect.left - canvas.left,
          top: rect.top - canvas.top,
          width: rect.width,
          height: rect.height,
        },
        canvas,
        face: box.face,
        room: box.room,
      });
      if (!frame) continue;

      this.#drawBox({ box, frame });
      drew = true;
    }

    return { drew, moving };
  }

  #drawBox({
    box,
    frame,
  }: {
    box: WallBox;
    frame: NonNullable<ReturnType<typeof frameSlot>>;
  }): void {
    const { viewport, scissor } = frame;
    this.#camera.aspect = frame.aspect;
    this.#camera.position.set(0, 0, frame.cameraZ);
    this.#camera.far = frame.cameraZ + 20;
    this.#camera.lookAt(0, 0, 0);
    this.#camera.updateProjectionMatrix();
    this.#render({ box, viewport, scissor, camera: this.#camera });
  }

  #render({
    box,
    viewport,
    scissor,
    camera,
  }: {
    box: WallBox;
    viewport: GlRect;
    scissor: GlRect;
    camera: PerspectiveCamera;
  }): void {
    this.#renderer.setViewport(
      viewport.x,
      viewport.y,
      viewport.width,
      viewport.height
    );
    this.#renderer.setScissor(
      scissor.x,
      scissor.y,
      scissor.width,
      scissor.height
    );
    // Each box has its own camera, so one box's depth must not hide another's.
    this.#renderer.clearDepth();
    box.group.visible = true;
    this.#renderer.render(this.#scene, camera);
    box.group.visible = false;
  }

  /** Feeds the probe the time between two frames drawn in one waking spell. */
  #recordFrameTime(frameMs: number): void {
    if (this.#probe?.record(frameMs) === "slow") this.#options.onSlow?.();
  }

  /**
   * Placed in the page by `#placeCanvas`, and transparent to the pointer, so the page's links
   * under it take every click. The browser never holds the page still by it (`overflow-anchor`):
   * it covers the window, so it would be picked before the entries, and stays put as they move.
   */
  static #styleCanvas(canvas: HTMLCanvasElement): void {
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.position = "absolute";
    canvas.style.top = "0px";
    canvas.style.left = "0px";
    canvas.style.width = "0px";
    canvas.style.height = "0px";
    canvas.style.display = "block";
    canvas.style.pointerEvents = "none";
    canvas.style.setProperty("overflow-anchor", "none");
  }
}
