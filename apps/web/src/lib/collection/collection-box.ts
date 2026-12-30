import { FAMILY_BOX_SIZE_MM } from "@meeplewall/collection-sync/box-estimate";
import type { BggGame } from "@meeplewall/db/schema/bgg-games";
import type { ImageAsset } from "@meeplewall/db/schema/image-assets";
import type { BoxSize, PackageShape } from "@meeplewall/renderer/types";
import {
  type CoverSize,
  chooseFront,
  coverSrcSetOf,
  FALLBACK_EDGE_COLOR,
  FALLBACK_SIDE_COLOR,
  frontAspectOf,
  packageShapeOf,
} from "@/lib/game/game-view";

/**
 * What a box's front shows in the collection views: the processed cover (and its smaller sizes, for
 * a small slot), the placeholder while BGG's image waits to be processed, or the title card when
 * there is no cover worth showing. Never BGG's own image, so the 2D views and the 3D boxes over
 * them show the same front.
 */
export type CollectionFront =
  | {
      kind: "cover";
      url: string;
      /** The cover in its stored sizes, or undefined for one size. */
      srcSet: string | undefined;
    }
  | { kind: "pending" }
  | { kind: "card" };

/**
 * What the 3D box over a slot is drawn from: the package, its size, how its front stands, and the
 * colours its sides take until a title card paints them.
 */
export interface CollectionBoxModel {
  shape: PackageShape;
  /** The stored size, or the estimate's family box for a game no sync has sized yet. */
  size: BoxSize;
  /**
   * The front's width over its height as the renderer stands it: the cover's own, a pouch's
   * outline, or for a cover still pending the front as the slot draws it. Undefined for a title
   * card, which stands upright.
   */
  coverAspect: number | undefined;
  sideColor: string;
  edgeColor: string;
}

/** A base game's box as the collection views lay it out, in millimetres. */
export interface CollectionBox {
  front: CollectionFront;
  model: CollectionBoxModel;
  /** The front's width and height as the box stands, which the column and the grid draw. */
  frontWidthMm: number;
  frontHeightMm: number;
  /** The spine as the package stands on a shelf, whatever its shape: its shortest side wide, its longest side tall. */
  spineWidthMm: number;
  spineHeightMm: number;
}

/**
 * The largest front the collection views draw, about the biggest boxes games come in: a big
 * square box is about 300 mm a side, and a long one about 400 mm on its longer side. The views share one scale, set by
 * the largest box, so a single wrong size on BGG would otherwise shrink every other box to a speck.
 */
const LARGEST_DRAWN_FRONT_MM = { shorterSide: 320, longerSide: 400 };

/** The longest spine the views draw, the longer side of the largest front. */
const LONGEST_DRAWN_SPINE_MM = LARGEST_DRAWN_FRONT_MM.longerSide;

type BoxedGame = Pick<
  BggGame,
  | "imageUrlRaw"
  | "coverGaveUpAt"
  | "packageShape"
  | "packageShapeParams"
  | "boxWidthMm"
  | "boxHeightMm"
  | "boxDepthMm"
>;

/** The stored size, or the estimate's family box for a game no sync has sized yet. */
function viewSizeOf(game: BoxedGame): BoxSize {
  const { boxWidthMm, boxHeightMm, boxDepthMm } = game;
  if (boxWidthMm === null || boxHeightMm === null || boxDepthMm === null) {
    return {
      width: FAMILY_BOX_SIZE_MM.widthMm,
      height: FAMILY_BOX_SIZE_MM.heightMm,
      depth: FAMILY_BOX_SIZE_MM.depthMm,
    };
  }

  return { width: boxWidthMm, height: boxHeightMm, depth: boxDepthMm };
}

/** The front's sides as the renderer stands the shape, from its proportions. */
function frontSidesOf({
  shape,
  size,
  aspect,
}: {
  shape: PackageShape;
  size: BoxSize;
  aspect: number;
}): { width: number; height: number } {
  if (shape.kind === "tube") {
    return { width: shape.diameter, height: shape.height };
  }
  if (shape.kind === "round-tin") {
    return { width: shape.diameter, height: shape.diameter };
  }

  const [longest = 1, middle = 1] = [size.width, size.height, size.depth].sort(
    (first, second) => second - first
  );
  // A pouch's face is its outline's proportions over its longest side, whatever its size.
  if (shape.kind === "pouch") {
    return { width: longest * aspect, height: longest };
  }
  if (aspect >= 1) {
    return { width: longest, height: middle };
  }

  return { width: middle, height: longest };
}

/** How the renderer stands the front, as the game page's 3D box does. */
function coverAspectOf({
  shape,
  front,
  frontAspect,
}: {
  shape: PackageShape;
  front: ReturnType<typeof chooseFront>;
  frontAspect: number;
}): number | undefined {
  if (shape.kind === "pouch") {
    return frontAspect;
  }
  if (front.kind === "cover") {
    return front.aspect;
  }
  if (front.kind === "pending") {
    return frontAspect;
  }

  return undefined;
}

function viewFrontOf({
  shape,
  front,
}: {
  shape: PackageShape;
  front: ReturnType<typeof chooseFront>;
}): CollectionFront {
  // A pouch shows its cutout, as the 3D pouch draws it whatever the cover is.
  if (shape.kind === "pouch") {
    return { kind: "cover", url: shape.cutout, srcSet: undefined };
  }
  if (front.kind === "cover") {
    return {
      kind: "cover",
      url: front.url,
      srcSet: front.srcSet,
    };
  }

  return front;
}

/** A front's sides, shrunk at their own proportions to the largest front the views draw. */
function drawnFrontOf({ width, height }: { width: number; height: number }): {
  width: number;
  height: number;
} {
  const shrink = Math.min(
    1,
    LARGEST_DRAWN_FRONT_MM.shorterSide / Math.min(width, height),
    LARGEST_DRAWN_FRONT_MM.longerSide / Math.max(width, height)
  );

  return { width: width * shrink, height: height * shrink };
}

/**
 * A base game's box as the collection views draw it, from its stored row and processed images. A
 * game with no stored size takes the estimate's family box, so it still stands among the others. A
 * box larger than games come in is drawn at the largest that makes sense, at its own proportions.
 */
export function collectionBoxOf({
  game,
  cover,
  coverUrl,
  smaller,
}: {
  game: BoxedGame;
  /**
   * The game's processed cover asset, whose size decides whether it is worth showing and whose
   * sampled colours paint the 3D box's sides.
   */
  cover:
    | Pick<ImageAsset, "width" | "height" | "sideColor" | "edgeColor">
    | undefined;
  /** The processed cover's URL, the one front image the views draw. */
  coverUrl: string | null;
  /** The cover's smaller stored sizes, narrowest first, which a small slot loads in its place. */
  smaller: (CoverSize | null)[];
}): CollectionBox {
  const size = viewSizeOf(game);
  const shape = packageShapeOf({
    shape: game.packageShape,
    params: game.packageShapeParams,
    size,
  });
  const front = chooseFront({
    imageUrlRaw: game.imageUrlRaw,
    coverGaveUpAt: game.coverGaveUpAt,
    cover,
    coverUrl,
    srcSet:
      cover === undefined || coverUrl === null
        ? undefined
        : coverSrcSetOf({
            cover: { url: coverUrl, width: cover.width },
            smaller,
          }),
  });
  const frontAspect = frontAspectOf({ shape, size, front });
  const sides = drawnFrontOf(
    frontSidesOf({ shape, size, aspect: frontAspect })
  );

  // The front stands its two longer sides out, so the shortest is the box's thickness.
  const [shortest = size.depth, , longest = size.height] = [
    size.width,
    size.height,
    size.depth,
  ].sort((first, second) => first - second);
  const spineShrink = Math.min(1, LONGEST_DRAWN_SPINE_MM / longest);

  return {
    front: viewFrontOf({ shape, front }),
    model: {
      shape,
      size,
      coverAspect: coverAspectOf({ shape, front, frontAspect }),
      sideColor: cover?.sideColor ?? FALLBACK_SIDE_COLOR,
      edgeColor: cover?.edgeColor ?? FALLBACK_EDGE_COLOR,
    },
    frontWidthMm: sides.width,
    frontHeightMm: sides.height,
    spineWidthMm: shortest * spineShrink,
    spineHeightMm: longest * spineShrink,
  };
}
