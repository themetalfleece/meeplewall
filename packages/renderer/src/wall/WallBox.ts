import { Group } from "three";
import {
  ArtworkLoader,
  type ArtworkTexture,
} from "../loading/ArtworkLoader.js";
import type { TextureUpload } from "../loading/TextureUploads.js";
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
  shapeOf,
  titleCardTextWidth,
  uprightAspect,
} from "../model/packageLayout.js";
import { EASE } from "../motion/easing.js";
import { frontFacingYaw } from "../motion/motionMath.js";
import { STUDIO_CAMERA } from "../scene/studio.js";
import { TitleCardTexture } from "../title-card/TitleCardTexture.js";
import { titleCardColors } from "../title-card/titleCard.js";
import type {
  GameBoxInput,
  PackageArtwork,
  WallBoxInput,
  WallBoxStatus,
} from "../types.js";
import {
  type FacingFace,
  facingFace,
  showsSpine,
  stepLift,
  type TurnRoom,
  turnRoom,
  wallPose,
} from "./wallPose.js";

/** The cover aspect a box is stood by when none is given, since the wall never reads it from the image. */
const ASSUMED_COVER_ASPECT = 1;

/**
 * One package on a wall: its model, its artwork and its title card, turned as its
 * view stands it. It reports `drawn` once its front can show: the cover loaded,
 * or the title card drawn. A cover that does not load is replaced by the title
 * card; a shape that prints its own art in place of the cover (a pouch's cutout,
 * a cylinder's label) cannot take the card, so it reports `failed` instead, as
 * does a card that cannot paint. A box standing spine out shows no front at all,
 * so it loads nothing and is painted in its card's colours, as the flat spine is.
 * The constructor throws for a game it cannot lay out, freeing what it made.
 */
export class WallBox {
  readonly group = new Group();
  readonly #input: WallBoxInput;
  readonly #fontFamily: string;
  readonly #anisotropy: number;
  readonly #upload: (upload: TextureUpload) => void;
  readonly #onStatus: (status: WallBoxStatus) => void;
  readonly #requestFrame: () => void;
  readonly #onRebuild: () => void;
  readonly #boxMaterial = new BoxMaterial();
  readonly #artwork: ArtworkLoader<PackageArtwork>;
  #model: PackageModel | null = null;
  #layout: PackageLayout;
  #face: FacingFace;
  #titleCard: TitleCardTexture | null = null;
  /** The title card as last painted, from its painting on; null while there is none. */
  #cardTexture: ArtworkTexture | null = null;
  #cardDrawn = false;
  #coverFailed = false;
  #frontLoaded = false;
  #status: WallBoxStatus["kind"] = "waiting";
  #lift = 0;
  #lifted = false;
  #disposed = false;

  constructor({
    box,
    fontFamily,
    anisotropy,
    upload,
    onStatus,
    requestFrame,
    onRebuild,
  }: {
    box: WallBoxInput;
    fontFamily: string;
    anisotropy: number;
    /** Sends a texture to the graphics card, now or later. */
    upload: (upload: TextureUpload) => void;
    onStatus: (status: WallBoxStatus) => void;
    /** Asks the wall for a frame, after a texture lands or a lift starts. */
    requestFrame: () => void;
    /** Called once another model is in `group`, while the one it replaces still holds its shader programs. */
    onRebuild: () => void;
  }) {
    this.#input = box;
    this.#fontFamily = fontFamily;
    this.#anisotropy = anisotropy;
    this.#upload = upload;
    this.#onStatus = onStatus;
    this.#requestFrame = requestFrame;
    this.#onRebuild = onRebuild;
    this.#artwork = new ArtworkLoader({
      artworks: PACKAGE_ARTWORKS,
      anisotropy,
      upload,
      onTexture: (change) => this.#handleTexture(change),
      onSettled: (failed) => this.#handleSettled(failed),
    });
    try {
      this.#layout = this.#buildLayout();
      this.#face = facingFace({ view: box.view, layout: this.#layout });
      this.#buildModel();
      this.#startArtwork();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /** The face the box shows, in world units, which the wall fits to the slot. */
  get face(): FacingFace {
    return this.#face;
  }

  /** The room the box needs around its slot to turn as far as its view turns it. */
  get room(): TurnRoom {
    return turnRoom({ view: this.#input.view, face: this.#face });
  }

  get isDrawn(): boolean {
    return this.#status === "drawn";
  }

  /** Whether the box is still turning towards its lift. */
  get isMoving(): boolean {
    return this.#lifted ? this.#lift < 1 : this.#lift > 0;
  }

  setLifted({ lifted }: { lifted: boolean }): void {
    if (lifted === this.#lifted) return;

    this.#lifted = lifted;
    this.#requestFrame();
  }

  /** Moves the lift on by a frame's time and turns the box as its view stands it now. */
  place({
    screenOffset,
    deltaMs,
    reducedMotion,
  }: {
    screenOffset: number;
    deltaMs: number;
    reducedMotion: boolean;
  }): void {
    this.#lift = reducedMotion
      ? Number(this.#lifted)
      : stepLift({ lift: this.#lift, lifted: this.#lifted, deltaMs });
    const pose = wallPose({
      view: this.#input.view,
      layout: this.#layout,
      screenOffset,
      lift: EASE(this.#lift),
      reducedMotion,
    });
    this.group.rotation.set(pose.pitch, pose.yaw, pose.roll);
  }

  /**
   * Turns the box as a game box's stage rests it, its front to that stage's camera, until the next
   * `place`; false for a box in the spine view, whose front is not loaded.
   */
  placeAsStage(): boolean {
    if (this.#input.view === "spine") return false;

    this.group.rotation.set(0, frontFacingYaw(STUDIO_CAMERA), 0);
    return true;
  }

  dispose(): void {
    this.#disposed = true;
    this.#titleCard?.dispose();
    this.#titleCard = null;
    this.#cardTexture = null;
    this.#model?.dispose();
    this.#model = null;
    this.#artwork.dispose();
    this.#boxMaterial.dispose();
  }

  #spineOut(): boolean {
    return showsSpine({ view: this.#input.view, layout: this.#layout });
  }

  /** The game as drawn now: with the title card in place of a cover that did not load. */
  #game(): GameBoxInput {
    const { game, card } = this.#input;
    if (!this.#coverFailed) return game;

    return { ...game, covers: { ...game.covers, front: card } };
  }

  #buildLayout(): PackageLayout {
    const game = this.#game();
    const titleCardFront = frontTitleCard(game) !== null;

    return layoutPackage({
      shape: shapeOf(game),
      size: game.size,
      coverAspect: titleCardFront
        ? uprightAspect(game.size)
        : (game.coverAspect ?? ASSUMED_COVER_ASPECT),
      titleCardFront,
    });
  }

  #colors(): PackageColors {
    const game = this.#game();
    const card = frontTitleCard(game);
    if (this.#spineOut()) return titleCardColors(this.#input.card);
    if (card) return titleCardColors(card);

    return { sideColor: game.sideColor, edgeColor: game.edgeColor };
  }

  #buildModel(): void {
    const model = createPackageModel({
      layout: this.#layout,
      boxMaterial: this.#boxMaterial,
    });
    this.#model = model;
    this.group.add(model.object);
    model.paint(this.#colors());
  }

  /** Paints the title card, if the front shows one, and starts the game's artwork. */
  #startArtwork(): void {
    const game = this.#game();
    const card = this.#spineOut() ? null : frontTitleCard(game);
    this.#cardDrawn = false;
    if (card) {
      this.#titleCard = new TitleCardTexture({
        card,
        aspect: frontFaceAspect(this.#layout),
        textWidth: titleCardTextWidth(this.#layout),
        fontFamily: this.#fontFamily,
        anisotropy: this.#anisotropy,
        onDraw: (texture) => {
          this.#cardTexture = texture;
          this.#upload({
            texture,
            isWanted: () => this.#cardTexture === texture,
            onUploaded: () => this.#showCard(texture),
          });
        },
        onFailure: (cause) =>
          this.#setStatus({ kind: "failed", reason: "card-failed", cause }),
      });
    }
    this.#frontLoaded = false;
    this.#artwork.setUrls(this.#spineOut() ? {} : artworkUrls(game));
    // A model rebuilt for the title card shows the textures already loaded, a
    // hang tab's art among them, as the stage's rebuild does; the card shows on
    // the front once it draws.
    for (const artwork of PACKAGE_ARTWORKS) {
      if (artwork === "front" && this.#titleCard) continue;
      this.#model?.showArtwork({
        artwork,
        texture: this.#artwork.texture(artwork),
      });
    }
  }

  /** Shows a painted card once it is uploaded, unless the box has let it go since. */
  #showCard(texture: ArtworkTexture): void {
    if (this.#cardTexture !== texture) return;

    this.#cardDrawn = true;
    this.#model?.showArtwork({ artwork: "front", texture });
    this.#requestFrame();
    this.#reportIfDrawn();
  }

  #handleTexture(change: ArtworkChange): void {
    if (this.#disposed) return;
    if (change.artwork === "front" && this.#titleCard) return;

    this.#model?.showArtwork(change);
    this.#requestFrame();
  }

  #handleSettled(failed: PackageArtwork[]): void {
    if (this.#disposed) return;
    if (!failed.includes("front")) {
      this.#frontLoaded = true;
      this.#reportIfDrawn();
      return;
    }

    this.#replaceCover();
  }

  /**
   * Draws the title card in place of a cover that did not load. A shape that
   * prints its own art there would load it again rather than take the card, so it
   * cannot be drawn.
   */
  #replaceCover(): void {
    const withCard: GameBoxInput = {
      ...this.#input.game,
      covers: { ...this.#input.game.covers, front: this.#input.card },
    };
    if (this.#coverFailed || frontTitleCard(withCard) === null) {
      this.#setStatus({ kind: "failed", reason: "cover-failed" });
      return;
    }

    this.#coverFailed = true;
    this.#titleCard?.dispose();
    this.#titleCard = null;
    this.#cardTexture = null;
    const previous = this.#model;
    try {
      this.#layout = this.#buildLayout();
      this.#face = facingFace({ view: this.#input.view, layout: this.#layout });
      this.#buildModel();
      if (previous) this.group.remove(previous.object);
      this.#onRebuild();
      // Freed only now: a program no material uses is deleted, and the new
      // model may draw with the old one's.
      previous?.dispose();
      this.#startArtwork();
    } catch (cause) {
      this.#setStatus({ kind: "failed", reason: "scene-failed", cause });
    }
  }

  #reportIfDrawn(): void {
    if (!this.#frontLoaded) return;
    if (this.#titleCard && !this.#cardDrawn) return;

    this.#setStatus({ kind: "drawn" });
  }

  #setStatus(status: WallBoxStatus): void {
    if (this.#disposed || this.#status === "failed") return;
    if (status.kind === this.#status) return;

    this.#status = status.kind;
    this.#onStatus(status);
  }
}
