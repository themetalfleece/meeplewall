/** A box's outer dimensions in millimetres, in any order. */
export interface BoxSize {
  width: number;
  height: number;
  depth: number;
}

/** The box faces that carry artwork. Both long edge faces share the spine. */
export type BoxFace = "front" | "back" | "spine" | "top" | "bottom";

/**
 * A designed front for a game with no usable cover: its name and year on a flat
 * colour, drawn by the renderer.
 */
export interface TitleCard {
  name: string;
  /** Left off the card when null. */
  year: number | null;
  /** The card's colour, a CSS colour. */
  background: string;
  /** The text colour, a CSS colour. */
  ink: string;
}

/**
 * Artwork per face. Only the front is required: a cover URL, or a title card the
 * renderer draws. A missing face is painted a flat colour.
 */
export interface BoxCovers {
  front: string | TitleCard;
  back?: string;
  spine?: string;
  top?: string;
  bottom?: string;
}

/** Artwork the renderer loads: the box faces plus a hang tab's strip. */
export type PackageArtwork = BoxFace | "hangTab";

/** A punched hang hole: a rounded slot with a circle on its upper edge. Edges are fractions of the tab artwork, measured from its top left. */
export interface HangHole {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Circle radius as a fraction of the tab height. */
  circleRadius: number;
  /** Slot corner rounding as a fraction of its shorter half side. Defaults to 1, a stadium. */
  slotRounding?: number;
}

/** A retail hang tab standing on top of the box. */
export interface HangTab {
  /** Tab artwork, spanning the full box width. */
  url: string;
  /** Tab height as a fraction of the box height. */
  heightFraction: number;
  /** Tab width as a fraction of the box width, cropping the artwork's side margins. Defaults to 1. */
  widthFraction?: number;
  /** Rounding of the two free corners, as a fraction of the tab's shorter side. Defaults to 0.28. */
  cornerRadius?: number;
  hole?: HangHole;
}

/** The lid's circle within a cover photo, as fractions of the image: centre and radius. */
export interface LidCrop {
  centerX: number;
  centerY: number;
  radius: number;
}

/** A pouch silhouette, as points in fractions of the cutout image measured from its top left. */
export interface PouchOutline {
  /** Width over height of the silhouette. */
  aspect: number;
  points: ReadonlyArray<readonly [number, number]>;
}

/** A rectangular cardboard box, optionally with a hang tab. */
export interface BoxShape {
  kind: "box";
  hangTab?: HangTab;
}

/** A metal tin with a flat front and rounded corners. */
export interface RectTinShape {
  kind: "rect-tin";
  /** Corner radius as a fraction of the shorter front edge. Defaults to 0.07. */
  cornerRadius?: number;
}

/** A short round tin with the artwork on its lid. Dimensions are millimetres. */
export interface RoundTinShape {
  kind: "round-tin";
  diameter: number;
  height: number;
  /** Flat top-down lid art. When omitted the front cover is used, cropped by `lidCrop`. */
  label?: string;
  lidCrop?: LidCrop;
}

/** A cardboard tube with the artwork wrapped around it. Dimensions are millimetres. */
export interface TubeShape {
  kind: "tube";
  diameter: number;
  height: number;
  /** Flat wrap art. Defaults to the front cover. */
  label?: string;
}

/** A crimped foil snack bag with the front cover printed on it. */
export interface FoilBagShape {
  kind: "foil-bag";
}

/** A closed, puffed fabric pouch cut to a silhouette. */
export interface PouchShape {
  kind: "pouch";
  /** The silhouette artwork, opaque out to the outline. */
  cutout: string;
  outline: PouchOutline;
}

/** The game's real packaging. */
export type PackageShape =
  | BoxShape
  | RectTinShape
  | RoundTinShape
  | TubeShape
  | FoilBagShape
  | PouchShape;

/** Everything the renderer needs to draw one game's box. */
export interface GameBoxInput {
  /** Defaults to a plain box. */
  shape?: PackageShape;
  size: BoxSize;
  covers: BoxCovers;
  /** Fill for the front, spine and top while their art loads or when it is missing. Replaced by the card's colour when the front is a title card. */
  sideColor: string;
  /** Fill for the back and bottom while their art loads or when it is missing. Replaced by a darker shade of the card's colour when the front is a title card. */
  edgeColor: string;
  /**
   * Front cover width over height. When omitted it is read from the front image
   * once it loads. Ignored for a title card: that box stands with its long side upright.
   */
  coverAspect?: number;
}

/** Fixed screenshot viewpoint, in world units. */
export interface CameraPosition {
  x: number;
  y: number;
  z: number;
}

/**
 * Reported once every requested texture has loaded or failed, at once when the
 * game requests none. A title card front is waited for too, until it has
 * drawn, a redraw for a changed card included; a card that cannot draw (no 2D
 * canvas context, or painting throws) puts `"front"` in `failedArtwork`.
 */
export interface GameBoxLoadResult {
  failedArtwork: PackageArtwork[];
  /**
   * What a title card front's painting threw, set only when it threw. A card
   * with no 2D canvas context leaves it unset.
   */
  frontFailureCause?: unknown;
}

/** Why a mounted box cannot be shown in 3D. */
export type GameBoxFailure =
  /** The browser could not create a WebGL context. */
  | "no-webgl"
  /** The WebGL context was lost after the box was drawn. */
  | "context-lost"
  /** The game could not be laid out or drawn, such as one with a zero dimension. */
  | "scene-failed";

/** Makes the box focusable and turnable from the keyboard. */
export interface GameBoxKeyboard {
  /** The box's accessible name. */
  label: string;
  /** The accessible description, naming the keys: the arrows turn and tilt, plus and minus zoom, Home resets. */
  description: string;
  /** Class names for the focusable canvas, space separated, so the caller can draw its focus ring. */
  className?: string;
}

/** Mount-time settings. Changing one means unmounting and mounting again. */
export interface GameBoxOptions {
  /** Trackball drag-to-rotate, and zoom by a wheel with Control or Meta held or a trackpad pinch. Defaults to true. */
  interactive?: boolean;
  /**
   * Swing gently from side to side around the front, and again 5 seconds after
   * the visitor lets go. Defaults to true. Never while the visitor prefers
   * reduced motion, which is followed live.
   */
  autoRotate?: boolean;
  /** Rest rotation about the vertical axis, in radians, and the centre of the swing. Defaults to the front facing the camera. */
  yaw?: number;
  cameraPosition?: CameraPosition;
  /** Scene clear colour. Defaults to the gallery background. */
  background?: string;
  /** Upper bound on the device pixel ratio. Defaults to 2. */
  maxPixelRatio?: number;
  /** Focus and keyboard turning. Needs `interactive`; without it the box takes no focus. */
  keyboard?: GameBoxKeyboard;
  /**
   * The CSS font-family list a title card is drawn in, such as the resolved value
   * of the display font's custom property. Defaults to `Comfortaa, sans-serif`.
   */
  titleCardFont?: string;
  /**
   * Reported in a task after the mount, once the box can be drawn whole: its
   * artwork is uploaded or failed, a title card is painted and its shaders are
   * linked. The canvas is empty until then, and the next frame draws the box.
   * Reported again after an update that loads artwork.
   */
  onLoad?: (result: GameBoxLoadResult) => void;
  /**
   * Reported once when the box cannot be shown in 3D. `mountGameBox` never throws
   * for missing WebGL; the `GameBox` component never throws at all, and reports a
   * game it cannot lay out as `"scene-failed"`, with what was thrown as
   * `cause`. `"no-webgl"` and `"context-lost"` carry no cause.
   */
  onFailure?: (reason: GameBoxFailure, cause?: unknown) => void;
  /**
   * Reported once when the box draws too slowly for 3D: a median frame time over
   * 50 ms across 60 drawn frames, after the first 10. The frames are measured
   * only when this is given, so leave it out to turn the check off.
   */
  onSlow?: () => void;
}

/**
 * One step of the view, as a key or a turn button asks for it: Left and Right
 * turn the box, Up and Down tilt it, plus and minus zoom, Home resets it.
 */
export type ViewKey =
  | "turn-left"
  | "turn-right"
  | "tilt-up"
  | "tilt-down"
  | "zoom-in"
  | "zoom-out"
  | "reset";

/** The handle `mountGameBox` returns. */
export interface GameBoxHandle {
  /** Redraw for a new or changed game without recreating the WebGL context. */
  update: (game: GameBoxInput) => void;
  /**
   * One view step, exactly as its key does: eased, or instant under reduced
   * motion, stopping the swing until 5 seconds after it, and ignored while a
   * pointer is held on the box. It needs no `keyboard` option and moves no focus.
   */
  step: (action: ViewKey) => void;
  /**
   * Starts the swing over from the front, at rest, coming up from still, as a box that has just
   * appeared does: for a caller that shows the box in one step after covering it. A swing an
   * interaction or reduced motion stopped stays as it is.
   */
  restartSwing: () => void;
  /** Stop rendering, free every GPU resource and remove the canvas and its description. */
  unmount: () => void;
}

/** What the `GameBox` component's `ref` reaches: the mounted box's view steps and its swing. */
export type GameBoxStepper = Pick<GameBoxHandle, "step" | "restartSwing">;

/**
 * How a collection view stands its boxes: the column turns them a little to the
 * side and drifts them as the page scrolls, the grid faces them front, both turn
 * one a little further while it is lifted (hovered or focused), and the spine view stands
 * boxes and rectangular tins spine out and every other shape front out.
 */
export type WallView = "column" | "grid" | "spine";

/** One box of a wall: the game, the title card its front falls back to, and its view. */
export interface WallBoxInput {
  game: GameBoxInput;
  /**
   * Drawn on the front when the cover does not load. In the spine view its
   * colour also paints the sides of a box standing spine out, as the flat spine is.
   */
  card: TitleCard;
  view: WallView;
}

/**
 * Where one box of a wall stands: `drawn` once its package is built, its shaders
 * are linked and its front has loaded or drawn, so it shows over its slot; `waiting` while it is far from
 * the screen (`near` false: it is not built and says nothing more until it is
 * near) or still loading (`near` true), when the slot's own flat front shows; a
 * failed box stays `failed` when it scrolls away; `failed` when
 * it cannot be drawn: the game could not be laid out (`scene-failed`), its title
 * card could not paint (`card-failed`), or the art a shape prints in place of the
 * cover did not load (`cover-failed`), with what was thrown as `cause` when
 * something threw.
 */
export type WallBoxStatus =
  | { kind: "drawn" }
  | { kind: "waiting"; near: boolean }
  | {
      kind: "failed";
      reason: "scene-failed" | "card-failed" | "cover-failed";
      cause?: unknown;
    };

/** Mount-time settings of a wall. Changing one means unmounting and mounting again. */
export interface BoxWallOptions {
  /** Upper bound on the device pixel ratio. Defaults to 2. */
  maxPixelRatio?: number | undefined;
  /** The CSS font-family list title cards are drawn in. Defaults to `Comfortaa, sans-serif`. */
  titleCardFont?: string | undefined;
  /**
   * Reported once when the wall cannot be shown in 3D: no WebGL context, or the
   * context lost after it drew. `mountBoxWall` never throws for either.
   */
  onFailure?:
    | ((reason: Exclude<GameBoxFailure, "scene-failed">) => void)
    | undefined;
  /**
   * Reported once when the wall draws too slowly for 3D, measured as the game
   * box's probe measures. Only measured when this is given.
   */
  onSlow?: (() => void) | undefined;
}

/** One box placed on a wall, over the element whose box it draws in. */
export interface WallBoxPlacement {
  /**
   * The slot the box draws over: its front, or in the spine view the face it
   * shows, fills the element's box at the element's size.
   */
  element: HTMLElement;
  box: WallBoxInput;
  /** Called each time the box's status changes, and with `waiting` once it is placed. */
  onStatus: (status: WallBoxStatus) => void;
}

/** The handle `mountBoxWall` returns. */
export interface BoxWallHandle {
  /** Places a box over `element`, or replaces the one placed there. */
  setBox: (placement: WallBoxPlacement) => void;
  /** Takes the box over `element` away and frees what it held. */
  removeBox: (element: HTMLElement) => void;
  /** Lifts the column or grid box over `element`, turning it a little, or lets it back down. */
  setLifted: (lift: { element: HTMLElement; lifted: boolean }) => void;
  /**
   * Stops drawing the box over `element`, or draws it again, keeping it built:
   * for the page to take the box away from its slot for a moment, as while a
   * copy of its front travels elsewhere.
   */
  setHidden: (hide: { element: HTMLElement; hidden: boolean }) => void;
  /**
   * A still of the box over `element` as a game box's stage draws it at rest: a square canvas
   * holding all the stage's square does but its background and floor shadow, for the page to show
   * until the stage's own box draws. Null while the box is not drawn, and for a spine view's box,
   * which has no front.
   */
  pictureOf: (element: HTMLElement) => HTMLCanvasElement | null;
  /**
   * Draws again, for slots that moved in the page without a scroll or a resize,
   * as when the list is reordered.
   */
  redraw: () => void;
  /** Stops drawing, frees every box and GPU resource and removes the canvas. */
  unmount: () => void;
}
