import {
  type DirectionalLight,
  Group,
  HalfFloatType,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  type ShadowMaterial,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { ArtworkLoader, imageAspect } from "../loading/ArtworkLoader.js";
import { FrameTimeProbe } from "../loading/FrameTimeProbe.js";
import { nextTask } from "../loading/nextTask.js";
import { ProgramLinker } from "../loading/ProgramLinker.js";
import { TextureUploads } from "../loading/TextureUploads.js";
import { whenCaughtUp } from "../loading/whenCaughtUp.js";
import { BoxMaterial } from "../material/BoxMaterial.js";
import { createPackageModel } from "../model/createPackageModel.js";
import type {
  ArtworkChange,
  PackageColors,
  PackageModel,
} from "../model/PackageModel.js";
import {
  artworkUrls,
  frontFaceAspect,
  frontTitleCard,
  layoutPackage,
  PACKAGE_ARTWORKS,
  type PackageLayout,
  packageFootprintRadius,
  packageHalfHeight,
  shapeOf,
  titleCardTextWidth,
  uprightAspect,
} from "../model/packageLayout.js";
import { BoxMotion } from "../motion/BoxMotion.js";
import {
  BoxTrackballControls,
  isZoomWheel,
} from "../motion/BoxTrackballControls.js";
import {
  frontFacingYaw,
  MAX_DISTANCE,
  MIN_DISTANCE,
  viewKeyFor,
} from "../motion/motionMath.js";
import { TitleCardTexture } from "../title-card/TitleCardTexture.js";
import {
  DEFAULT_TITLE_CARD_FONT,
  titleCardColors,
} from "../title-card/titleCard.js";
import type {
  CameraPosition,
  GameBoxInput,
  GameBoxKeyboard,
  GameBoxLoadResult,
  GameBoxOptions,
  PackageArtwork,
  ViewKey,
} from "../types.js";
import { RenderLoopGate } from "./RenderLoopGate.js";
import {
  createStageShadowMaterial,
  DEFAULT_BACKGROUND,
  type ShadowReach,
  StageOutputPass,
  StageRenderPass,
  shadowReach,
} from "./stageOutput.js";
import {
  addStudioLights,
  addTurnFill,
  applyStudioOutput,
  placeFollowLight,
  placeTurnFill,
  STUDIO_CAMERA,
  STUDIO_FOV_DEGREES,
  StudioEnvironment,
} from "./studio.js";
import { watchPixelRatio } from "./watchPixelRatio.js";

export const DEFAULT_CAMERA: CameraPosition = STUDIO_CAMERA;
const DEFAULT_MAX_PIXEL_RATIO = 2;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** Used to orient the box until the front image reports its real aspect. */
const ASSUMED_COVER_ASPECT = 1;

/** Where a title card's drawing stands. */
type CardDrawing =
  { kind: "drawing" } | { kind: "drawn" } | { kind: "failed"; cause: unknown };

/** Ids for the keyboard descriptions of the boxes on one page. */
let descriptionCount = 0;

/**
 * One game's package on its own canvas: studio lighting, a contact shadow, trackball
 * controls, keyboard steps and an MSAA plus SMAA pipeline. It draws only while the
 * box can be seen and is moving. Owns every GPU resource it creates, the renderer
 * it is handed included.
 */
export class GameBoxScene {
  readonly #element: HTMLElement;
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(STUDIO_FOV_DEGREES, 1, 0.1, 100);
  readonly #environment: StudioEnvironment;
  readonly #linker: ProgramLinker;
  readonly #uploads: TextureUploads;
  readonly #artwork: ArtworkLoader<PackageArtwork>;
  readonly #boxMaterial = new BoxMaterial();
  /** Carries the rest yaw and the swing, whichever package is inside. */
  readonly #turntable = new Group();
  readonly #ground: Mesh<PlaneGeometry, ShadowMaterial>;
  /** Read by the floor's material on every draw, so it is changed in place. */
  readonly #shadowReach: ShadowReach = { start: 0, end: 0 };
  readonly #followLight: DirectionalLight;
  readonly #turnFill: DirectionalLight;
  readonly #controls: BoxTrackballControls | null;
  readonly #motion: BoxMotion;
  readonly #gate: RenderLoopGate;
  readonly #probe: FrameTimeProbe | null;
  readonly #composer: EffectComposer;
  readonly #smaaPass = new SMAAPass();
  readonly #resizeObserver: ResizeObserver;
  readonly #intersectionObserver: IntersectionObserver | null;
  readonly #reducedMotionQuery: MediaQueryList | null;
  readonly #description: HTMLElement | null;
  readonly #options: GameBoxOptions;
  readonly #maxPixelRatio: number;
  /** Removes every DOM listener the scene added. */
  readonly #listeners = new AbortController();
  readonly #cameraDirection = new Vector3();
  #game: GameBoxInput;
  #frontUrl: string | undefined;
  #frontAspect: number | null = null;
  #model: PackageModel | null = null;
  /** The layout `#model` was built from, serialised, so an unchanged one is not rebuilt. */
  #modelKey = "";
  #layout: PackageLayout | null = null;
  /** What of the last game changes the picture, serialised, so an unchanged update does nothing. */
  #gameKey = "";
  #titleCard: TitleCardTexture | null = null;
  /** A settled load held back until the title card on the front has drawn. */
  #heldLoad: GameBoxLoadResult | null = null;
  /**
   * Where the title card's drawing stands: started and not yet finished, drawn,
   * or failed, with what it threw. Null while the front is not a card.
   */
  #cardDrawing: CardDrawing | null = null;
  /** Set while `update` runs, so a card that draws inside it reports once the new URLs are set. */
  #updating = false;
  /** Whether the card's drawing finished, or failed, inside the running `update`. */
  #cardSettledInUpdate = false;
  /** The loader's last settled result, which still holds while it has nothing in flight. */
  #lastSettled: GameBoxLoadResult | null = null;
  /**
   * Whether every program the package draws with is linked and the environment
   * has its picture. Until then nothing is drawn and no load is reported, so
   * the first frame a caller shows is a whole one.
   */
  #ready = false;
  /** Whether the mount has got to its programs, which it starts in tasks of their own. */
  #started = false;
  /** Drops the mount's next task, or its wait for the environment. */
  #cancelTask: (() => void) | null = null;
  /** Whether the environment was sent to be drawn, in place of the blank one programs compile against. */
  #environmentSent = false;
  /** Whether the browser has drawn it since, so the first frame does not wait behind it. */
  #environmentDrawn = false;
  /** Counts the times the scene had to link programs, so a wait another has replaced does nothing. */
  #preparation = 0;
  /** Whether a load has been reported, so the package has its art; nothing is drawn before. */
  #everLoaded = false;
  /** Whether a load settled while the scene was not ready, to report once it is. */
  #loadAwaitsReady = false;
  /** Counts the loads reported, so `update` can tell whether setting its URLs reported one. */
  #loadReports = 0;
  /** Whether the last load reported had the front failed because the title card could not draw. */
  #reportedCardFailure = false;
  /** The element's size and the pixel ratio the canvas was last sized to. */
  #size = "";
  #looping = false;
  #lastFrameTime: number | null = null;
  #resumeTimer: ReturnType<typeof setTimeout> | null = null;
  #contextLost = false;
  /** Set once the scene is torn down, so a late callback draws nothing. */
  #disposed = false;

  constructor({
    element,
    game,
    options,
    renderer,
  }: {
    element: HTMLElement;
    game: GameBoxInput;
    options: GameBoxOptions;
    /** From `GameBoxScene.createRenderer`. */
    renderer: WebGLRenderer;
  }) {
    this.#element = element;
    this.#game = game;
    this.#options = options;
    this.#maxPixelRatio = options.maxPixelRatio ?? DEFAULT_MAX_PIXEL_RATIO;

    this.#renderer = renderer;
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = PCFShadowMap;
    applyStudioOutput(this.#renderer);
    this.#renderer.domElement.style.display = "block";
    this.#renderer.domElement.style.width = "100%";
    this.#renderer.domElement.style.height = "100%";
    element.appendChild(this.#renderer.domElement);
    try {
      const { signal } = this.#listeners;
      this.#renderer.domElement.addEventListener(
        "webglcontextlost",
        () => this.#handleContextLost(),
        { signal }
      );

      const camera = options.cameraPosition ?? DEFAULT_CAMERA;
      this.#camera.position.set(camera.x, camera.y, camera.z);
      // The trackball aims the camera on its first update; a box without one is aimed here.
      this.#camera.lookAt(0, 0, 0);

      this.#linker = new ProgramLinker({ renderer: this.#renderer });
      this.#uploads = new TextureUploads({ renderer: this.#renderer });
      this.#environment = new StudioEnvironment({ renderer: this.#renderer });
      this.#followLight = addStudioLights({
        scene: this.#scene,
        castShadow: true,
      });
      this.#turnFill = addTurnFill(this.#scene);

      this.#artwork = new ArtworkLoader({
        artworks: PACKAGE_ARTWORKS,
        anisotropy: this.#renderer.capabilities.getMaxAnisotropy(),
        upload: (upload) => this.#uploads.add(upload),
        onTexture: (change) => this.#handleTexture(change),
        onSettled: (failedArtwork) => this.#handleSettled({ failedArtwork }),
      });
      this.#scene.add(this.#turntable);

      this.#ground = new Mesh(
        new PlaneGeometry(40, 40),
        createStageShadowMaterial({
          opacity: 0.42,
          reach: this.#shadowReach,
        })
      );
      this.#ground.rotation.x = -Math.PI / 2;
      this.#ground.receiveShadow = true;
      this.#scene.add(this.#ground);

      const interactive = options.interactive !== false;
      this.#reducedMotionQuery =
        typeof window.matchMedia === "function"
          ? window.matchMedia(REDUCED_MOTION_QUERY)
          : null;
      this.#controls = interactive
        ? this.#createControls({
            reducedMotion: this.#reducedMotionQuery?.matches ?? false,
          })
        : null;
      this.#motion = new BoxMotion({
        camera: this.#camera,
        turntable: this.#turntable,
        controls: this.#controls,
        restYaw: options.yaw ?? frontFacingYaw(camera),
        autoSwing: options.autoRotate ?? true,
        reducedMotion: this.#reducedMotionQuery?.matches ?? false,
        requestWake: (delayMs) => this.#scheduleWake(delayMs),
      });
      this.#probe = options.onSlow ? new FrameTimeProbe() : null;
      this.#gate = new RenderLoopGate({
        visible: document.visibilityState === "visible",
      });
      this.#description =
        interactive && options.keyboard
          ? this.#enableKeyboard(options.keyboard)
          : null;
      this.#listen();

      // MSAA on the half-float target smooths the silhouette. SMAA then cleans the
      // shader and texture seams on the bevels, which MSAA alone leaves jagged.
      // The scene clears to the stage colour with alpha 0, so alpha marks what the
      // package covers; StageOutputPass tone maps only that and applies the sRGB
      // transfer at the end.
      const target = new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        samples: 4,
      });
      this.#composer = new EffectComposer(this.#renderer, target);
      this.#composer.addPass(
        new StageRenderPass({
          scene: this.#scene,
          camera: this.#camera,
          stageColor: options.background ?? DEFAULT_BACKGROUND,
        })
      );
      this.#composer.addPass(this.#smaaPass);
      this.#composer.addPass(new StageOutputPass());

      // Before `update` starts the programs: resizing a canvas waits for all it was asked to do.
      this.#resize();
      this.update(game);

      this.#resizeObserver = new ResizeObserver(() => {
        this.#resize();
        this.#wake();
      });
      this.#resizeObserver.observe(element);
      this.#intersectionObserver =
        typeof IntersectionObserver === "function"
          ? new IntersectionObserver((entries) =>
              this.#handleIntersection(entries)
            )
          : null;
      this.#intersectionObserver?.observe(element);
      watchPixelRatio({
        signal: this.#listeners.signal,
        onChange: () => {
          this.#resize();
          this.#wake();
        },
      });
      this.#cancelTask = nextTask(() => this.#startEnvironment());
    } catch (error) {
      // A game it cannot lay out (a zero dimension) throws here, after the
      // canvas is on the page; the canvas and its context must not outlive it.
      this.#abandon();
      throw error;
    }
  }

  /**
   * Creates the WebGL renderer, or returns null when the browser cannot: no
   * WebGL, or a context it refuses. three.js throws for both.
   */
  static createRenderer(): WebGLRenderer | null {
    try {
      // The canvas is opaque, so premultiplying only matters to three's clear,
      // which would zero the stage colour cleared with alpha 0.
      return new WebGLRenderer({
        antialias: true,
        alpha: false,
        premultipliedAlpha: false,
      });
    } catch {
      return null;
    }
  }

  update(game: GameBoxInput): void {
    const urls = artworkUrls(game);
    // The web viewer refreshes an unchanged game while its cover is processed;
    // that must not wake the loop for a picture that stays the same.
    const gameKey = JSON.stringify({
      shape: shapeOf(game),
      size: game.size,
      coverAspect: game.coverAspect,
      urls,
      card: frontTitleCard(game),
      sideColor: game.sideColor,
      edgeColor: game.edgeColor,
    });
    if (gameKey === this.#gameKey) return;

    // A game it cannot lay out throws from the layout, before the rebuild
    // replaces anything. The scene keeps the last game it could lay out, so a
    // later texture still lays out, and the same bad game is tried, and throws,
    // again rather than being taken as unchanged.
    const previous = {
      game: this.#game,
      frontUrl: this.#frontUrl,
      frontAspect: this.#frontAspect,
    };
    if (urls.front !== this.#frontUrl) this.#frontAspect = null;
    this.#frontUrl = urls.front;
    this.#game = game;
    try {
      this.#rebuild();
    } catch (error) {
      this.#game = previous.game;
      this.#frontUrl = previous.frontUrl;
      this.#frontAspect = previous.frontAspect;
      throw error;
    }
    this.#gameKey = gameKey;
    this.#model?.paint(this.#colors());
    // The card goes first, so a load the new URLs settle at once is judged
    // against the new card rather than reported while the old one is drawn.
    this.#cardSettledInUpdate = false;
    this.#updating = true;
    try {
      this.#updateTitleCard();
    } finally {
      this.#updating = false;
    }
    const reportsBefore = this.#loadReports;
    this.#artwork.setUrls(urls);
    if (!this.#artwork.settled) {
      // The load the new URLs started supersedes one held for the old ones.
      this.#heldLoad = null;
    } else if (
      this.#cardSettledInUpdate &&
      this.#loadReports === reportsBefore
    ) {
      this.#reportCardOutcome();
    }
    this.#wake();
  }

  /** One view step, as its key does, whether or not the box takes keys. */
  step(action: ViewKey): void {
    this.#motion.key({ action, now: performance.now() });
    this.#wake();
  }

  /** Starts the swing over from the front (`BoxMotion.restartSwing`) and draws it. */
  restartSwing(): void {
    this.#motion.restartSwing();
    this.#wake();
  }

  dispose(): void {
    this.#disposed = true;
    this.#cancelTask?.();
    this.#stopLoop();
    this.#listeners.abort();
    if (this.#resumeTimer !== null) clearTimeout(this.#resumeTimer);
    this.#resizeObserver.disconnect();
    this.#intersectionObserver?.disconnect();
    this.#controls?.dispose();
    this.#titleCard?.dispose();
    this.#description?.remove();
    this.#model?.dispose();
    this.#boxMaterial.dispose();
    this.#artwork.dispose();
    this.#uploads.dispose();
    this.#linker.dispose();
    this.#ground.geometry.dispose();
    this.#ground.material.dispose();
    this.#environment.dispose();
    this.#smaaPass.dispose();
    this.#composer.dispose();
    this.#releaseRenderer();
  }

  /**
   * Frees what a constructor that threw had already made: anything that would
   * call back, the trackball's listeners, and the canvas with its context. A
   * field the constructor had not reached yet is still undefined, so each one
   * read here is reached through `?.`. What is left holds no listener or
   * context and is collected with the scene.
   */
  #abandon(): void {
    this.#disposed = true;
    this.#cancelTask?.();
    this.#stopLoop();
    this.#listeners.abort();
    if (this.#resumeTimer !== null) clearTimeout(this.#resumeTimer);
    this.#resizeObserver?.disconnect();
    this.#intersectionObserver?.disconnect();
    this.#controls?.dispose();
    this.#titleCard?.dispose();
    this.#description?.remove();
    this.#artwork?.dispose();
    this.#uploads?.dispose();
    this.#linker?.dispose();
    this.#environment?.dispose();
    this.#releaseRenderer();
  }

  /**
   * Gives the WebGL context back at once rather than at garbage collection, so
   * unmounted boxes do not pile up against the browser's context limit. The
   * listeners are already aborted, so the loss it causes is not reported.
   */
  #releaseRenderer(): void {
    this.#renderer.forceContextLoss();
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
  }

  /**
   * Rebuilds the package only when its layout actually changes. The new model
   * is built before the old one is let go, so a layout or model that throws
   * leaves the last package, its layout and its key in place.
   */
  #rebuild(): void {
    const layout = layoutPackage({
      shape: shapeOf(this.#game),
      size: this.#game.size,
      coverAspect: this.#coverAspect(),
      titleCardFront: frontTitleCard(this.#game) !== null,
    });
    const key = JSON.stringify(layout);
    if (key === this.#modelKey) {
      this.#layout = layout;
      return;
    }

    const model = createPackageModel({
      layout,
      boxMaterial: this.#boxMaterial,
    });
    const previous = this.#model;
    if (previous) this.#turntable.remove(previous.object);
    this.#layout = layout;
    this.#model = model;
    this.#modelKey = key;
    this.#turntable.add(model.object);
    this.#ground.position.y = -packageHalfHeight(layout);
    Object.assign(
      this.#shadowReach,
      shadowReach(packageFootprintRadius(layout))
    );
    model.paint(this.#colors());
    for (const artwork of PACKAGE_ARTWORKS) {
      model.showArtwork({ artwork, texture: this.#textureFor(artwork) });
    }
    this.#prepare();
    // Freed last: a program no material uses is deleted, and the new model may
    // draw with the old one's.
    previous?.dispose();
  }

  /**
   * The mount's second task: starts the environment's programs, whose blank map
   * the package's own are then compiled against in a third.
   */
  #startEnvironment(): void {
    if (this.#contextLost) return;

    this.#linker.link({
      draw: () => {
        this.#scene.environment = this.#environment.draw();
      },
      // The scene's own programs join the wait and answer for both.
      onLinked: () => undefined,
    });
    this.#cancelTask = nextTask(() => {
      this.#started = true;
      this.#prepare();
    });
  }

  /**
   * Links the programs the scene draws with now, and holds the drawing until
   * they are when any is new: every one of them at the mount, and those of
   * another kind of package after it.
   */
  #prepare(): void {
    if (!this.#started || this.#contextLost) return;

    this.#preparation += 1;
    const preparation = this.#preparation;
    this.#ready = false;
    this.#linker.link({
      draw: () => this.#composer.render(),
      onLinked: () => {
        if (preparation === this.#preparation) this.#handleLinked();
      },
    });
    if (!this.#ready) this.#stopLoop();
  }

  /**
   * Draws the environment, once, and lets the scene draw when the browser is
   * through with it: the first frame would block behind it, just as a caller
   * shows the box. An update may need new programs, or be done with them,
   * during that wait, so only the wait for the last of them lets it draw.
   */
  #handleLinked(): void {
    if (this.#contextLost || this.#disposed) return;
    if (this.#environmentDrawn) {
      this.#handleReady();
      return;
    }

    if (!this.#environmentSent) {
      this.#environmentSent = true;
      this.#scene.environment = this.#environment.draw();
      this.#environment.finish();
    }
    const preparation = this.#preparation;
    this.#cancelTask?.();
    this.#cancelTask = whenCaughtUp({
      renderer: this.#renderer,
      onCaughtUp: () => {
        this.#environmentDrawn = true;
        if (preparation === this.#preparation) this.#handleReady();
      },
    });
  }

  /** Reports a load that settled in the meantime and starts drawing. */
  #handleReady(): void {
    if (this.#contextLost || this.#disposed) return;

    this.#ready = true;
    const settled = this.#lastSettled;
    if (this.#loadAwaitsReady && settled && this.#artwork.settled)
      this.#handleSettled(settled);
    this.#wake();
  }

  #showFront(): void {
    this.#model?.showArtwork({
      artwork: "front",
      texture: this.#textureFor("front"),
    });
  }

  #textureFor(artwork: PackageArtwork): ArtworkChange["texture"] {
    if (artwork === "front" && this.#titleCard) return this.#titleCard.texture;

    return this.#artwork.texture(artwork);
  }

  #colors(): PackageColors {
    const card = frontTitleCard(this.#game);
    if (card) return titleCardColors(card);

    return { sideColor: this.#game.sideColor, edgeColor: this.#game.edgeColor };
  }

  /**
   * Draws, redraws or drops the title card for the current game and layout. A
   * card texture it drops or replaces is disposed, so the front is re-shown
   * rather than left bound to it.
   */
  #updateTitleCard(): void {
    const card = frontTitleCard(this.#game);
    const layout = this.#layout;
    if (!card || !layout) {
      this.#heldLoad = null;
      this.#cardDrawing = null;
      if (!this.#titleCard) return;

      this.#titleCard.dispose();
      this.#titleCard = null;
      this.#showFront();
      return;
    }

    const aspect = frontFaceAspect(layout);
    const textWidth = titleCardTextWidth(layout);
    if (this.#titleCard) {
      const shown = this.#titleCard.texture;
      const previous = this.#cardDrawing;
      // Until the redraw finishes the front still shows the old card, or
      // nothing, and the last drawing's failure belonged to that card. It is
      // set first because a card whose font is loaded draws, or fails, inside
      // `update`.
      this.#cardDrawing = { kind: "drawing" };
      const redrawing = this.#titleCard.update({
        card,
        aspect,
        textWidth,
      });
      if (!redrawing) this.#cardDrawing = previous;
      if (this.#titleCard.texture !== shown) this.#showFront();
      return;
    }
    this.#cardDrawing = { kind: "drawing" };
    this.#titleCard = new TitleCardTexture({
      card,
      aspect,
      textWidth,
      fontFamily: this.#options.titleCardFont ?? DEFAULT_TITLE_CARD_FONT,
      anisotropy: this.#renderer.capabilities.getMaxAnisotropy(),
      onDraw: (texture) => {
        this.#cardDrawing = { kind: "drawn" };
        this.#model?.showArtwork({ artwork: "front", texture });
        this.#wake();
        this.#afterCardDrawing();
      },
      onFailure: (cause) => {
        this.#cardDrawing = { kind: "failed", cause };
        this.#afterCardDrawing();
      },
    });
  }

  /** Reports what a finished card drawing settles, or leaves it to the running `update`. */
  #afterCardDrawing(): void {
    if (this.#updating) {
      this.#cardSettledInUpdate = true;
      return;
    }

    this.#reportCardOutcome();
  }

  /**
   * Releases a load held for the card. With nothing held or in flight, it
   * reports the last settled load again: with the front failed when the card
   * failed after the load was reported, so a caller can fall back, and
   * without the card's failure when a drawing succeeds after a report that
   * carried it, so a caller that stayed mounted learns the front recovered.
   * A failure the last report already carried, as when a card fails at the
   * font timeout and again once the font arrives, is not reported twice.
   */
  #reportCardOutcome(): void {
    if (this.#heldLoad) {
      this.#reportHeldLoad();
      return;
    }
    const drawing = this.#cardDrawing?.kind;
    const recovered = drawing === "drawn" && this.#reportedCardFailure;
    const newlyFailed = drawing === "failed" && !this.#reportedCardFailure;
    if (!newlyFailed && !recovered) return;

    const settled = this.#lastSettled;
    if (!settled || !this.#artwork.settled) return;

    this.#report(settled);
  }

  /**
   * Reports a settled load, unless the front is a title card whose drawing has
   * not finished: until it has, the front is only the card's colour or the old
   * card, so the load is held for that drawing. A card that could not draw
   * reports the front as failed, like a cover that did not load.
   */
  #handleSettled(result: GameBoxLoadResult): void {
    this.#lastSettled = result;
    if (this.#cardDrawing?.kind === "drawing") {
      this.#heldLoad = result;
      return;
    }

    this.#heldLoad = null;
    this.#report(result);
  }

  #reportHeldLoad(): void {
    const held = this.#heldLoad;
    if (!held) return;

    this.#heldLoad = null;
    this.#report(held);
  }

  /**
   * Tells the caller a load, or leaves it for `#handleReady` while the scene is
   * not ready to draw. What the caller's `onLoad` throws goes to the page's
   * error handlers instead of out of here, where it would read as a game the
   * scene could not lay out.
   */
  #report(result: GameBoxLoadResult): void {
    this.#loadReports += 1;
    this.#loadAwaitsReady = !this.#ready;
    if (this.#loadAwaitsReady) return;

    this.#everLoaded = true;
    this.#reportedCardFailure = this.#cardDrawing?.kind === "failed";
    try {
      this.#options.onLoad?.(this.#withCardFailure(result));
    } catch (error) {
      reportError(error);
    }
    this.#wake();
  }

  /**
   * The result with the front among the failed artwork when the title card
   * could not draw, and what its drawing threw, if it threw.
   */
  #withCardFailure(result: GameBoxLoadResult): GameBoxLoadResult {
    const drawing = this.#cardDrawing;
    if (drawing?.kind !== "failed") return result;

    return {
      failedArtwork: PACKAGE_ARTWORKS.filter(
        (artwork) =>
          artwork === "front" || result.failedArtwork.includes(artwork)
      ),
      frontFailureCause: drawing.cause,
    };
  }

  #coverAspect(): number {
    if (frontTitleCard(this.#game)) return uprightAspect(this.#game.size);

    const declared = this.#game.coverAspect;
    if (declared !== undefined) return declared;

    const measured = this.#frontAspect;
    if (measured !== null) return measured;

    return ASSUMED_COVER_ASPECT;
  }

  #handleTexture(change: ArtworkChange): void {
    this.#wake();
    // A title card owns the front; the loader has nothing for it but a clear.
    // That clear disposes a cover the model may still show, so the card's
    // texture, or nothing before it draws, is shown in its place.
    if (change.artwork === "front" && this.#titleCard) {
      this.#showFront();
      return;
    }

    this.#model?.showArtwork(change);
    if (change.artwork !== "front" || !change.texture) return;

    // The front image's real aspect can reorient the package, which rebuilds it.
    this.#frontAspect = imageAspect(change.texture);
    this.#rebuild();
  }

  // A trackball rather than orbit controls: orbit pins the up vector, so the box
  // could never be tumbled over to show its top and bottom.
  #createControls({
    reducedMotion,
  }: {
    reducedMotion: boolean;
  }): BoxTrackballControls {
    const controls = new BoxTrackballControls(
      this.#camera,
      this.#renderer.domElement
    );
    controls.rotateSpeed = 3;
    controls.zoomSpeed = 1.2;
    controls.noPan = true;
    // With reduced motion asked for, a drag stops where it is let go instead of coasting.
    controls.staticMoving = reducedMotion;
    // The share of the drift one 60 Hz frame takes off; `advance` scales it to each frame's time.
    controls.dynamicDampingFactor = 0.12;
    controls.minDistance = MIN_DISTANCE;
    controls.maxDistance = MAX_DISTANCE;
    controls.target.set(0, 0, 0);
    // The trackball turns off every touch gesture of the browser's, so a
    // vertical swipe starting on a full-width box would never scroll the page.
    // Vertical panning is handed back: the browser scrolls for a vertical
    // swipe, cancelling the pointer, and a sideways drag still turns the box.
    // `BoxTrackballControls` holds a touch's turn back until it moves sideways,
    // so the swipe's first moves before the cancel turn nothing, and ends the
    // gesture on that cancel, which three's trackball alone leaves running,
    // undoing any turn made before it. Pinch zoom is the browser's to refuse under `pan-y`; the zoom
    // buttons and keys cover it.
    this.#renderer.domElement.style.touchAction = "pan-y";
    return controls;
  }

  /** Makes the canvas a focus stop with a name and a description of its keys. */
  #enableKeyboard(keyboard: GameBoxKeyboard): HTMLElement {
    const canvas = this.#renderer.domElement;
    descriptionCount += 1;
    const description = document.createElement("span");
    description.id = `meeplewall-box-keys-${descriptionCount}`;
    description.hidden = true;
    description.textContent = keyboard.description;
    this.#element.appendChild(description);

    canvas.tabIndex = 0;
    // The application role makes a screen reader pass the arrow keys through to the box.
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", keyboard.label);
    canvas.setAttribute("aria-describedby", description.id);
    const classNames = keyboard.className?.split(/\s+/).filter(Boolean) ?? [];
    canvas.classList.add(...classNames);
    canvas.addEventListener("keydown", (event) => this.#handleKey(event), {
      signal: this.#listeners.signal,
    });
    return description;
  }

  #handleKey(event: KeyboardEvent): void {
    const action = viewKeyFor(event);
    if (!action) return;

    event.preventDefault();
    this.#motion.key({ action, now: performance.now() });
    this.#wake();
  }

  /** Input, page visibility and the reduced-motion preference. */
  #listen(): void {
    const { signal } = this.#listeners;
    const canvas = this.#renderer.domElement;

    if (this.#controls) {
      canvas.addEventListener(
        "pointerdown",
        (event) => {
          this.#motion.pointerDown({ pointerId: event.pointerId });
          this.#wake();
        },
        { signal }
      );
      // The trackball captures the pointer, but a second finger may lift elsewhere.
      // A release of a pointer never pressed on the box (a tap or a scroll
      // elsewhere on the page) changes nothing, so it does not wake the loop.
      const release = (event: PointerEvent) => {
        const released = this.#motion.pointerUp({
          pointerId: event.pointerId,
          now: performance.now(),
        });
        if (released) this.#wake();
      };
      // A touch cancelled for a page scroll was never a turn: the trackball puts
      // the camera back, and the swing carries on as if it had not happened.
      const cancel = (event: PointerEvent) => {
        if (event.pointerType !== "touch") {
          release(event);
          return;
        }
        const released = this.#motion.pointerCancel({
          pointerId: event.pointerId,
          now: performance.now(),
        });
        if (released) this.#wake();
      };
      document.addEventListener("pointerup", release, { signal });
      document.addEventListener("pointercancel", cancel, { signal });
      // A release the page swallows still ends the capture, so the box is not
      // left counting a pointer as held and drawing at full rate.
      canvas.addEventListener("lostpointercapture", release, { signal });
      // A plain wheel scrolls the page and leaves the box as it was.
      canvas.addEventListener(
        "wheel",
        (event) => {
          if (!isZoomWheel(event)) return;
          this.#motion.wheel(performance.now());
          this.#wake();
        },
        { signal, passive: true }
      );
    }

    document.addEventListener(
      "visibilitychange",
      () => {
        const visible = document.visibilityState === "visible";
        this.#gate.setVisible({ visible });
        if (visible) this.#wake();
        else this.#stopLoop();
      },
      { signal }
    );

    this.#reducedMotionQuery?.addEventListener(
      "change",
      (event) => {
        this.#motion.setReducedMotion({
          reduced: event.matches,
          now: performance.now(),
        });
        // Under staticMoving three keeps each drag move's angle and never decays
        // it, so switching it off would coast the camera on that old angle.
        if (this.#controls) {
          this.#controls.stopMomentum();
          this.#controls.staticMoving = event.matches;
        }
        this.#wake();
      },
      { signal }
    );
  }

  #handleIntersection(entries: IntersectionObserverEntry[]): void {
    const latest = entries.at(-1);
    if (!latest) return;

    this.#gate.setOnScreen({ onScreen: latest.isIntersecting });
    if (latest.isIntersecting) this.#wake();
    else this.#stopLoop();
  }

  #handleContextLost(): void {
    if (this.#contextLost) return;

    this.#contextLost = true;
    this.#stopLoop();
    this.#options.onFailure?.("context-lost");
  }

  /** Draws again for a change, and keeps drawing until the box comes to rest. */
  #wake(): void {
    if (this.#contextLost || this.#disposed) return;
    if (!this.#ready || !this.#everLoaded) return;
    if (!this.#gate.wake(performance.now())) return;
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

  #scheduleWake(delayMs: number): void {
    if (this.#resumeTimer !== null) clearTimeout(this.#resumeTimer);
    this.#resumeTimer = setTimeout(() => {
      this.#resumeTimer = null;
      this.#wake();
    }, delayMs);
  }

  #resize(): void {
    const width = this.#element.clientWidth;
    const height = this.#element.clientHeight;
    if (width === 0 || height === 0) return;

    const pixelRatio = Math.min(window.devicePixelRatio, this.#maxPixelRatio);
    // A resize clears the canvas and waits for the graphics card even when it
    // changes nothing, and an observer reports the size it starts from.
    const size = `${width} ${height} ${pixelRatio}`;
    if (size === this.#size) return;

    this.#size = size;
    this.#renderer.setPixelRatio(pixelRatio);
    this.#renderer.setSize(width, height, false);
    this.#composer.setPixelRatio(pixelRatio);
    this.#composer.setSize(width, height);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#controls?.handleResize();
  }

  /** `time` is the animation frame's timestamp, on the same clock as `performance.now()`. */
  #renderFrame(time: number): void {
    const previous = this.#lastFrameTime;
    this.#lastFrameTime = time;
    const deltaMs = previous === null ? 0 : time - previous;
    if (previous !== null) this.#recordFrameTime(deltaMs);
    // A caller may dispose the scene from `onSlow`; nothing is left to draw with.
    if (this.#disposed) return;

    const moving = this.#motion.frame({ now: time, deltaMs });

    // Hide the shadow floor once the camera drops below it, or it hides the bottom face.
    const floor = this.#ground.position.y;
    this.#ground.visible = this.#camera.position.y > floor + 0.02;

    this.#placeFollowLight();
    placeTurnFill({
      light: this.#turnFill,
      cameraPosition: this.#camera.position,
    });
    this.#composer.render();

    const active = moving || (this.#probe?.wantsFrames ?? false);
    if (!this.#gate.afterFrame({ now: time, active })) this.#stopLoop();
  }

  /** Feeds the probe the time between two frames drawn in one waking spell. */
  #recordFrameTime(frameMs: number): void {
    if (this.#probe?.record(frameMs) === "slow") this.#options.onSlow?.();
  }

  /** Parks the highlight up and to the side of the camera for a glancing specular lobe. */
  #placeFollowLight(): void {
    this.#camera.getWorldDirection(this.#cameraDirection);
    placeFollowLight({
      light: this.#followLight,
      cameraPosition: this.#camera.position,
      cameraDirection: this.#cameraDirection,
    });
  }
}
