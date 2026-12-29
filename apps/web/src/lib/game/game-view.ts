import type { BggGame } from "@meeplewall/db/schema/bgg-games";
import type { ImageAsset } from "@meeplewall/db/schema/image-assets";
import type { PackageShapeParams } from "@meeplewall/db/schema/package-shape";
import type {
  BoxSize,
  GameBoxInput,
  HangHole,
  HangTab,
  PackageShape,
  TitleCard,
} from "@meeplewall/renderer/types";
import { publicObjectUrl } from "@meeplewall/storage/public-url";

/**
 * Box fills until the image processor samples the real cover colours. WebGL needs hex colours,
 * so these cannot come from the stylesheet.
 */
/** The sides' colours of a box whose cover has given none, as the image processor would sample. */
export const FALLBACK_SIDE_COLOR = "#2a2a2e";
export const FALLBACK_EDGE_COLOR = "#1a1a1d";

/**
 * A same-origin flat front for the box while BGG's image waits to be processed. BGG's image CDN
 * sends no CORS headers, so a raw BGG URL cannot be a WebGL texture.
 */
export const PLACEHOLDER_COVER_PATH = "/placeholder-cover.png";

/** A processed cover shorter than this on its long side is replaced by the title card. */
export const MIN_COVER_LONG_SIDE_PX = 400;

/** Where a game's images come from right now. */
export interface GameImages {
  /** The best cover to show in an `<img>`: the processed one, else BGG's original. */
  coverUrl: string | null;
  /** The best small image for a grid card: the processed thumb, else BGG's. */
  thumbUrl: string | null;
  /** The processed cover only, the one image the 3D box can load across origins. */
  processedCoverUrl: string | null;
  /** BGG's original upload. Social images use it, since their renderer cannot read WebP. */
  originalUrl: string | null;
  sideColor: string | null;
  edgeColor: string | null;
}

/**
 * What the box's front shows: the processed cover, the placeholder while BGG's image waits to be
 * processed, or the title card when there is no cover worth showing.
 */
export type BoxFront =
  | {
      kind: "cover";
      url: string;
      aspect: number;
      /** The cover in its stored sizes, for a flat front that needs fewer pixels. */
      srcSet: string | undefined;
    }
  | { kind: "pending" }
  | { kind: "card" };

/** A game's box as stored, ready for the 3D renderer and the flat view alike. */
export interface GameBoxView {
  shape: PackageShape;
  /** Null for a game no sync or recompute has sized yet; it is shown flat only. */
  size: BoxSize | null;
  /**
   * Whether the size is the category and weight estimate, not BGG's dimensions or a hand edit.
   * False with no size.
   */
  sizeEstimated: boolean;
  front: BoxFront;
  /** The front's width over its height as the box stands, which the flat view is drawn at. */
  frontAspect: number;
  sideColor: string;
  edgeColor: string;
}

function assetOfKind({
  assets,
  kind,
}: {
  assets: ImageAsset[];
  kind: ImageAsset["kind"];
}): ImageAsset | undefined {
  return assets.find((asset) => asset.kind === kind);
}

function firstPresent(
  candidates: (string | null | undefined)[]
): string | null {
  return candidates.find((candidate) => typeof candidate === "string") ?? null;
}

/** Picks a game's images from its processed assets, falling back to BGG's own URLs. */
export function resolveGameImages({
  game,
  assets,
  publicBaseUrl,
}: {
  game: Pick<BggGame, "imageUrlRaw" | "thumbUrlRaw">;
  assets: ImageAsset[];
  publicBaseUrl: string;
}): GameImages {
  const cover = assetOfKind({ assets, kind: "cover" });
  const thumb = assetOfKind({ assets, kind: "thumb" });
  const processedCoverUrl =
    cover === undefined
      ? null
      : publicObjectUrl({ publicBaseUrl, key: cover.storageKey });
  const processedThumbUrl =
    thumb === undefined
      ? null
      : publicObjectUrl({ publicBaseUrl, key: thumb.storageKey });

  return {
    coverUrl: firstPresent([processedCoverUrl, game.imageUrlRaw]),
    thumbUrl: firstPresent([
      processedThumbUrl,
      game.thumbUrlRaw,
      processedCoverUrl,
    ]),
    processedCoverUrl,
    originalUrl: game.imageUrlRaw,
    sideColor: firstPresent([cover?.sideColor, thumb?.sideColor]),
    edgeColor: firstPresent([cover?.edgeColor, thumb?.edgeColor]),
  };
}

function storedSize(
  game: Pick<BggGame, "boxWidthMm" | "boxHeightMm" | "boxDepthMm">
): BoxSize | null {
  const { boxWidthMm, boxHeightMm, boxDepthMm } = game;
  if (boxWidthMm === null || boxHeightMm === null || boxDepthMm === null) {
    return null;
  }

  return { width: boxWidthMm, height: boxHeightMm, depth: boxDepthMm };
}

/** One stored size of a cover: its address and its real width in pixels. */
export interface CoverSize {
  url: string;
  width: number;
}

/** The stored size of `kind` among a game's images, or null where the processor stored none. */
export function coverSizeOf({
  assets,
  kind,
  publicBaseUrl,
}: {
  assets: ImageAsset[];
  kind: ImageAsset["kind"];
  publicBaseUrl: string;
}): CoverSize | null {
  const asset = assetOfKind({ assets, kind });
  if (asset === undefined) {
    return null;
  }

  return {
    url: publicObjectUrl({ publicBaseUrl, key: asset.storageKey }),
    width: asset.width,
  };
}

/**
 * An image's `srcset` from a cover's stored sizes, each named by its real width, or undefined for
 * a cover with no smaller size. A cover narrower than a size's own limit is stored as it is in
 * both, so a smaller size no narrower than the cover is left out.
 */
export function coverSrcSetOf({
  cover,
  smaller,
}: {
  cover: CoverSize;
  smaller: (CoverSize | null)[];
}): string | undefined {
  const narrower = smaller
    .filter((size) => size !== null)
    .filter((size) => size.width < cover.width);
  if (narrower.length === 0) {
    return undefined;
  }

  return [...narrower, cover]
    .map((size) => `${size.url} ${size.width}w`)
    .join(", ");
}

/**
 * Picks the front: a processed cover at least 400 px on its long side; the placeholder while BGG's
 * image waits for the image processor; otherwise the title card, at once for an image the
 * processor has given up on. Never BGG's own image. A cover stored before the processor gave up on
 * a later try still shows.
 */
export function chooseFront({
  imageUrlRaw,
  coverGaveUpAt,
  cover,
  coverUrl,
  srcSet,
}: {
  imageUrlRaw: string | null;
  /** When the image processor stopped trying BGG's image, or null while it may still store one. */
  coverGaveUpAt: Date | null;
  cover: Pick<ImageAsset, "width" | "height"> | undefined;
  coverUrl: string | null;
  /** The cover's stored sizes as a `srcset`, or undefined for one size. */
  srcSet: string | undefined;
}): BoxFront {
  if (cover !== undefined && coverUrl !== null) {
    const longSide = Math.max(cover.width, cover.height);
    if (longSide < MIN_COVER_LONG_SIDE_PX) {
      return { kind: "card" };
    }

    return {
      kind: "cover",
      url: coverUrl,
      aspect: cover.width / cover.height,
      srcSet,
    };
  }
  if (imageUrlRaw !== null && coverGaveUpAt === null) {
    return { kind: "pending" };
  }

  return { kind: "card" };
}

type StoredHangTab = NonNullable<PackageShapeParams["hangTab"]>;

function hangHoleOf(stored: NonNullable<StoredHangTab["hole"]>): HangHole {
  const hole: HangHole = {
    left: stored.left,
    top: stored.top,
    right: stored.right,
    bottom: stored.bottom,
    circleRadius: stored.circleRadius,
  };
  if (stored.slotRounding !== undefined) {
    hole.slotRounding = stored.slotRounding;
  }

  return hole;
}

function hangTabOf(stored: StoredHangTab): HangTab {
  const tab: HangTab = {
    url: stored.url,
    heightFraction: stored.heightFraction,
  };
  if (stored.widthFraction !== undefined) {
    tab.widthFraction = stored.widthFraction;
  }
  if (stored.cornerRadius !== undefined) {
    tab.cornerRadius = stored.cornerRadius;
  }
  if (stored.hole !== undefined) {
    tab.hole = hangHoleOf(stored.hole);
  }

  return tab;
}

/**
 * A tube's or round tin's diameter and height: from its params where they give them, else from
 * the stored size. A tube stands on its end, so it falls back to the shorter side of the footprint
 * (width by depth) across and the longest stored side tall. A round tin lies with its lid to the
 * front, so it falls back to the longest stored side across and the shortest stored side deep.
 */
function cylinderOf({
  kind,
  params,
  size,
}: {
  kind: "round-tin" | "tube";
  params: PackageShapeParams | null;
  size: BoxSize;
}): { diameter: number; height: number } {
  const sides = [size.width, size.height, size.depth];
  const longest = Math.max(...sides);
  const fallback =
    kind === "tube"
      ? { diameter: Math.min(size.width, size.depth), height: longest }
      : { diameter: longest, height: Math.min(...sides) };

  return {
    diameter: params?.diameter ?? fallback.diameter,
    height: params?.height ?? fallback.height,
  };
}

/**
 * The renderer's shape for a stored one. A game with no stored shape is a box. A cylinder needs a
 * size to fall back on, and a pouch its cutout and outline: without them each is drawn as a box.
 */
export function packageShapeOf({
  shape,
  params,
  size,
}: {
  shape: BggGame["packageShape"];
  params: PackageShapeParams | null;
  size: BoxSize | null;
}): PackageShape {
  if (shape === null || shape === "box") {
    if (params?.hangTab === undefined) {
      return { kind: "box" };
    }

    return { kind: "box", hangTab: hangTabOf(params.hangTab) };
  }
  if (shape === "rect-tin") {
    if (params?.cornerRadius === undefined) {
      return { kind: "rect-tin" };
    }

    return { kind: "rect-tin", cornerRadius: params.cornerRadius };
  }
  if (shape === "round-tin") {
    if (size === null) {
      return { kind: "box" };
    }

    return {
      kind: "round-tin",
      ...cylinderOf({ kind: "round-tin", params, size }),
    };
  }
  if (shape === "tube") {
    if (size === null) {
      return { kind: "box" };
    }

    return { kind: "tube", ...cylinderOf({ kind: "tube", params, size }) };
  }
  if (shape === "foil-bag") {
    return { kind: "foil-bag" };
  }
  if (shape === "pouch") {
    if (params?.cutout === undefined || params.outline === undefined) {
      return { kind: "box" };
    }

    return {
      kind: "pouch",
      cutout: params.cutout,
      outline: params.outline,
    };
  }

  const unreachable: never = shape;
  throw new Error(`Unhandled package shape: ${String(unreachable)}`);
}

/**
 * The front's width over its height as the renderer stands the box: a landscape cover lays the
 * box on its long side, anything else stands it upright.
 */
function boxFrontAspect({
  size,
  landscape,
}: {
  size: BoxSize;
  landscape: boolean;
}): number {
  const [longest = 1, middle = 1] = [size.width, size.height, size.depth].sort(
    (first, second) => second - first
  );

  return landscape ? longest / middle : middle / longest;
}

/** The front's proportions as the renderer draws the shape. */
export function frontAspectOf({
  shape,
  size,
  front,
}: {
  shape: PackageShape;
  size: BoxSize | null;
  front: BoxFront;
}): number {
  const coverAspect = front.kind === "cover" ? front.aspect : null;
  if (shape.kind === "tube") {
    return shape.diameter / shape.height;
  }
  if (shape.kind === "round-tin") {
    return 1;
  }
  // A pouch's face is its cutout stretched over the outline's bounds, whatever its size.
  if (shape.kind === "pouch") {
    return shape.outline.aspect;
  }
  if (size === null) {
    return coverAspect ?? 1;
  }
  if (
    shape.kind === "box" ||
    shape.kind === "rect-tin" ||
    shape.kind === "foil-bag"
  ) {
    return boxFrontAspect({
      size,
      landscape: coverAspect !== null && coverAspect >= 1,
    });
  }

  const unreachable: never = shape;
  throw new Error(`Unhandled package shape: ${String(unreachable)}`);
}

/** Everything the game page needs to draw a game's box, read from its stored row and images. */
export function toGameBoxView({
  game,
  assets,
  images,
  publicBaseUrl,
}: {
  game: Pick<
    BggGame,
    | "imageUrlRaw"
    | "coverGaveUpAt"
    | "packageShape"
    | "packageShapeParams"
    | "boxWidthMm"
    | "boxHeightMm"
    | "boxDepthMm"
    | "boxSizeSource"
  >;
  assets: ImageAsset[];
  images: GameImages;
  publicBaseUrl: string;
}): GameBoxView {
  const size = storedSize(game);
  const shape = packageShapeOf({
    shape: game.packageShape,
    params: game.packageShapeParams,
    size,
  });
  const cover = coverSizeOf({ assets, kind: "cover", publicBaseUrl });
  const front = chooseFront({
    imageUrlRaw: game.imageUrlRaw,
    coverGaveUpAt: game.coverGaveUpAt,
    cover: assetOfKind({ assets, kind: "cover" }),
    coverUrl: images.processedCoverUrl,
    srcSet:
      cover === null
        ? undefined
        : coverSrcSetOf({
            cover,
            smaller: [
              coverSizeOf({ assets, kind: "thumb", publicBaseUrl }),
              coverSizeOf({ assets, kind: "medium", publicBaseUrl }),
            ],
          }),
  });

  return {
    shape,
    size,
    // A hand edit that clears a side leaves no size to call estimated.
    sizeEstimated: size !== null && game.boxSizeSource === "estimated",
    front,
    frontAspect: frontAspectOf({ shape, size, front }),
    sideColor: images.sideColor ?? FALLBACK_SIDE_COLOR,
    edgeColor: images.edgeColor ?? FALLBACK_EDGE_COLOR,
  };
}

/**
 * The renderer's input for a box with a size, with its front resolved by the viewer: the cover's
 * URL, the placeholder, or a title card in the colours the page resolved.
 */
export function toGameBoxInput({
  box,
  size,
  front,
}: {
  box: GameBoxView;
  size: BoxSize;
  front: string | TitleCard;
}): GameBoxInput {
  const input: GameBoxInput = {
    shape: box.shape,
    size,
    covers: { front },
    sideColor: box.sideColor,
    edgeColor: box.edgeColor,
  };
  // A pouch prints its cutout, never the cover, so it stands by its outline as its flat view does,
  // whether its cover is processed or not.
  if (box.shape.kind === "pouch") {
    input.coverAspect = box.frontAspect;
    return input;
  }
  // The placeholder is square, so it stands the box as the flat view does instead of by its own
  // proportions. A title card always stands upright.
  if (box.front.kind === "cover") {
    input.coverAspect = box.front.aspect;
  }
  if (box.front.kind === "pending") {
    input.coverAspect = box.frontAspect;
  }

  return input;
}
