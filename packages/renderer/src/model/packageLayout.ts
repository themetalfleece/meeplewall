import { isTitleCard } from "../title-card/titleCard.js";
import type {
  BoxCovers,
  BoxSize,
  GameBoxInput,
  HangHole,
  HangTab,
  LidCrop,
  PackageArtwork,
  PackageShape,
  TitleCard,
} from "../types.js";
import {
  assertPositive,
  MILLIMETRES_PER_UNIT,
  type OrientedBox,
  orientBox,
} from "./dimensions.js";

const DEFAULT_TIN_CORNER_RADIUS = 0.07;
/** The flat title card's 12 px corners against the 200 px a card's shorter side is about. */
const TITLE_CARD_CORNER_RADIUS = 0.06;
const DEFAULT_TAB_CORNER_RADIUS = 0.28;
const MIN_TAB_THICKNESS = 0.03;
const FOIL_PUFF = 0.18;
const POUCH_PUFF = 0.22;
const FULL_LID: LidCrop = { centerX: 0.5, centerY: 0.5, radius: 0.5 };

/** A hang tab in world units, standing on the box's top face. */
export interface HangTabLayout {
  width: number;
  artWidth: number;
  height: number;
  thickness: number;
  cornerRadius: number;
  hole: HangHole | null;
}

/** A repeat and offset of texture coordinates about the image centre, as three.js `Texture` defines them. */
export interface TextureTransform {
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
}

/** Everything a package mesh is built from, in world units. */
export type PackageLayout =
  | {
      kind: "box";
      box: OrientedBox;
      hangTab: HangTabLayout | null;
      /** The rounding of a title card front's corners, as a fraction of its shorter side; null behind a cover. */
      cardCornerRadius: number | null;
    }
  | { kind: "rect-tin"; box: OrientedBox; cornerRadius: number }
  | { kind: "round-tin"; radius: number; height: number; lid: TextureTransform }
  | { kind: "tube"; radius: number; height: number }
  | { kind: "foil-bag"; width: number; height: number; puff: number }
  | {
      kind: "pouch";
      width: number;
      height: number;
      puff: number;
      points: ReadonlyArray<readonly [number, number]>;
    };

/** Every artwork key, in the order load failures are reported. */
export const PACKAGE_ARTWORKS: readonly PackageArtwork[] = [
  "front",
  "back",
  "spine",
  "top",
  "bottom",
  "hangTab",
];

const BOX_SHAPE: PackageShape = { kind: "box" };

/** The game's package shape, a plain box when it has none. */
export function shapeOf(game: Pick<GameBoxInput, "shape">): PackageShape {
  return game.shape ?? BOX_SHAPE;
}

/**
 * Sizes a package in world units. Box-like shapes orient to the cover;
 * cylinders use their own dimensions. An unlabelled round tin's lid is cropped
 * from the cover by `lidCrop`, but shows a title card front whole, since the
 * crop was measured on a cover image.
 */
export function layoutPackage({
  shape,
  size,
  coverAspect,
  titleCardFront,
}: {
  shape: PackageShape;
  size: BoxSize;
  coverAspect: number;
  /** Whether the front is a title card the renderer draws rather than a cover image. */
  titleCardFront: boolean;
}): PackageLayout {
  if (shape.kind === "box") {
    const box = orientBox({ size, coverAspect });
    return {
      kind: "box",
      box,
      hangTab: shape.hangTab
        ? layoutHangTab({ box, tab: shape.hangTab })
        : null,
      cardCornerRadius: titleCardFront ? TITLE_CARD_CORNER_RADIUS : null,
    };
  }
  if (shape.kind === "rect-tin") {
    const box = orientBox({ size, coverAspect });
    return {
      kind: "rect-tin",
      box,
      cornerRadius: shape.cornerRadius ?? DEFAULT_TIN_CORNER_RADIUS,
    };
  }
  if (shape.kind === "round-tin") {
    return {
      kind: "round-tin",
      ...cylinderUnits(shape),
      lid: lidTextureTransform(lidCropFor({ shape, titleCardFront })),
    };
  }
  if (shape.kind === "tube") return { kind: "tube", ...cylinderUnits(shape) };
  if (shape.kind === "foil-bag") {
    const { width, height } = orientBox({ size, coverAspect });
    return {
      kind: "foil-bag",
      width,
      height,
      puff: Math.min(width, height) * FOIL_PUFF,
    };
  }
  if (shape.kind === "pouch") {
    const { aspect, points } = shape.outline;
    assertPositive({
      value: aspect,
      requirement: "Pouch aspect must be a positive ratio",
    });
    const { width } = orientBox({ size, coverAspect });
    const height = width / aspect;
    return {
      kind: "pouch",
      width,
      height,
      puff: Math.min(width, height) * POUCH_PUFF,
      points,
    };
  }

  const unreachable: never = shape;
  throw new Error(`Unhandled package shape: ${String(unreachable)}`);
}

/** The crop of the cover a round tin's lid shows, or none when the lid is not the cover. */
function lidCropFor({
  shape,
  titleCardFront,
}: {
  shape: Extract<PackageShape, { kind: "round-tin" }>;
  titleCardFront: boolean;
}): LidCrop | undefined {
  if (shape.label !== undefined || titleCardFront) return undefined;

  return shape.lidCrop;
}

function layoutHangTab({
  box,
  tab,
}: {
  box: OrientedBox;
  tab: HangTab;
}): HangTabLayout {
  return {
    width: box.width * (tab.widthFraction ?? 1),
    artWidth: box.width,
    height: box.height * tab.heightFraction,
    thickness: Math.max(box.depth * 0.12, MIN_TAB_THICKNESS),
    cornerRadius: tab.cornerRadius ?? DEFAULT_TAB_CORNER_RADIUS,
    hole: tab.hole ?? null,
  };
}

function cylinderUnits({
  diameter,
  height,
}: {
  diameter: number;
  height: number;
}): {
  radius: number;
  height: number;
} {
  for (const dimension of [diameter, height]) {
    assertPositive({
      value: dimension,
      requirement: "Cylinder dimensions must be positive millimetres",
    });
  }

  return {
    radius: diameter / 2 / MILLIMETRES_PER_UNIT,
    height: height / MILLIMETRES_PER_UNIT,
  };
}

/**
 * Maps a lid's circle in an image onto the tin's round cap. The cap's texture
 * up runs to world down once the lid is turned to face the camera, so v is flipped.
 */
export function lidTextureTransform(
  crop: LidCrop = FULL_LID
): TextureTransform {
  return {
    repeatX: 2 * crop.radius,
    repeatY: -2 * crop.radius,
    offsetX: crop.centerX - 0.5,
    offsetY: 0.5 - crop.centerY,
  };
}

/** Half the package's vertical extent, where the shadow floor sits below the centre. */
export function packageHalfHeight(layout: PackageLayout): number {
  if (layout.kind === "box" || layout.kind === "rect-tin")
    return layout.box.height / 2;
  // The tin lies on its side with the lid to the camera; the tube stands upright.
  if (layout.kind === "round-tin") return layout.radius;
  if (
    layout.kind === "tube" ||
    layout.kind === "foil-bag" ||
    layout.kind === "pouch"
  ) {
    return layout.height / 2;
  }

  const unreachable: never = layout;
  throw new Error(`Unhandled package layout: ${String(unreachable)}`);
}

/** The radius of the circle on the floor the package stands inside, however it is turned. */
export function packageFootprintRadius(layout: PackageLayout): number {
  if (layout.kind === "box" || layout.kind === "rect-tin")
    return Math.hypot(layout.box.width, layout.box.depth) / 2;
  // The tin lies on its side with the lid to the camera.
  if (layout.kind === "round-tin")
    return Math.hypot(2 * layout.radius, layout.height) / 2;
  if (layout.kind === "tube") return layout.radius;
  if (layout.kind === "foil-bag" || layout.kind === "pouch")
    return layout.width / 2;

  const unreachable: never = layout;
  throw new Error(`Unhandled package layout: ${String(unreachable)}`);
}

/**
 * The images a game's package draws, keyed by what each one paints. A title card
 * front is drawn, not loaded, so it has no URL here.
 */
export function artworkUrls(
  game: GameBoxInput
): Partial<Record<PackageArtwork, string>> {
  const shape = shapeOf(game);
  if (shape.kind === "box")
    return withHangTab({ urls: coverUrls(game.covers), tab: shape.hangTab });
  if (shape.kind === "rect-tin") return coverUrls(game.covers);
  if (shape.kind === "round-tin" || shape.kind === "tube") {
    return frontOnly(shape.label ?? coverUrls(game.covers).front);
  }
  if (shape.kind === "foil-bag") return frontOnly(coverUrls(game.covers).front);
  if (shape.kind === "pouch") return { front: shape.cutout };

  const unreachable: never = shape;
  throw new Error(`Unhandled package shape: ${String(unreachable)}`);
}

/**
 * The title card the front shows, or null. A card stands in for the front cover
 * only: a pouch's cutout or a cylinder's label is still printed over it.
 */
export function frontTitleCard(game: GameBoxInput): TitleCard | null {
  const { front } = game.covers;
  if (!isTitleCard(front)) return null;
  if (artworkUrls(game).front !== undefined) return null;

  return front;
}

function coverUrls(covers: BoxCovers): Partial<Record<PackageArtwork, string>> {
  const urls: Partial<Record<PackageArtwork, string>> = {};
  if (!isTitleCard(covers.front)) urls.front = covers.front;
  if (covers.back !== undefined) urls.back = covers.back;
  if (covers.spine !== undefined) urls.spine = covers.spine;
  if (covers.top !== undefined) urls.top = covers.top;
  if (covers.bottom !== undefined) urls.bottom = covers.bottom;
  return urls;
}

function frontOnly(
  url: string | undefined
): Partial<Record<PackageArtwork, string>> {
  return url === undefined ? {} : { front: url };
}

/**
 * Width over height of the face the front artwork covers, so a drawn title card
 * fills it uncropped: the box front, the tube's whole wrap, the round lid, the
 * bag's face. A pouch prints its cutout, never the front, so it reports 1.
 */
export function frontFaceAspect(layout: PackageLayout): number {
  if (layout.kind === "box" || layout.kind === "rect-tin")
    return layout.box.width / layout.box.height;
  if (layout.kind === "tube")
    return (2 * Math.PI * layout.radius) / layout.height;
  if (layout.kind === "round-tin" || layout.kind === "pouch") return 1;
  if (layout.kind === "foil-bag") return layout.width / layout.height;

  const unreachable: never = layout;
  throw new Error(`Unhandled package layout: ${String(unreachable)}`);
}

/**
 * The share of a tube's wrap a title card's text may use, centred on the front.
 * Only about half the wrap faces the camera, and its edges turn away, so text
 * across the whole wrap would run round the sides out of view.
 */
export const TUBE_CARD_TEXT_WIDTH = 1 / 3;

/**
 * The share of a round lid's square card its text may use: the side of the
 * square inscribed in the circle the lid shows, so no line runs past its rim.
 */
export const ROUND_CARD_TEXT_WIDTH = Math.SQRT1_2;

/**
 * The share of the front artwork's width a title card's text may use, centred:
 * a third of a tube's wrap, the square inside a round lid, the whole face of
 * everything else.
 */
export function titleCardTextWidth(layout: PackageLayout): number {
  if (layout.kind === "tube") return TUBE_CARD_TEXT_WIDTH;
  if (layout.kind === "round-tin") return ROUND_CARD_TEXT_WIDTH;

  return 1;
}

/**
 * The cover aspect a title-card box is oriented by: portrait, so the box stands
 * on its short side with its long side upright, as its stored size says.
 */
export function uprightAspect(size: BoxSize): number {
  const [longest = 1, middle = 1] = [size.width, size.height, size.depth].sort(
    (first, second) => second - first
  );
  return middle / longest;
}

function withHangTab({
  urls,
  tab,
}: {
  urls: Partial<Record<PackageArtwork, string>>;
  tab: HangTab | undefined;
}): Partial<Record<PackageArtwork, string>> {
  if (tab) urls.hangTab = tab.url;
  return urls;
}
