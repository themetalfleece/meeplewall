import type { ComponentType, RefObject } from "react";
import type { CollectionShelf } from "@meeplewall/db/shelves";
import type { GameBoxProps } from "@meeplewall/renderer/GameBox/types";
import type { TitleCard, ViewKey } from "@meeplewall/renderer/types";
import type { GameBoxView } from "@/lib/game/game-view";

export interface GameBoxViewerProps {
  /** The game's BoardGameGeek id, which a failure the app must fix is logged with. */
  bggId: number;
  box: GameBoxView;
  name: string;
  year: number | null;
  /** The shelf whose colour the title card takes; null for coral, as on the game's own page. */
  cardShelf: CollectionShelf | null;
}

export interface UseGameBoxViewerOptions extends GameBoxViewerProps {
  /** The class of the focusable canvas, which draws its focus ring. */
  focusClassName: string;
}

/** The custom properties a title card's colour and text colour are read from. */
export interface CardTokens {
  background: string;
  ink: string;
}

export interface SceneStyleOptions {
  /** The custom properties the title card's colours are read from. */
  cardTokens: CardTokens;
  /** Runs when the colour scheme changes, before React re-renders for it. */
  onSchemeChange?: () => void;
}

/**
 * What the front shows right now: the cover, the placeholder while it waits, the title card, or a
 * pouch's cutout, which the 3D pouch draws as its front whatever the cover is.
 */
export type DisplayedFront =
  | {
      kind: "cover";
      url: string;
      /** The cover in its stored sizes, for the flat front; the 3D box draws `url`. */
      srcSet: string | undefined;
    }
  | { kind: "placeholder" }
  | { kind: "card" }
  | { kind: "cutout"; url: string };

export interface FlatBoxProps {
  name: string;
  year: number | null;
  front: DisplayedFront;
  /** The front's width over its height. */
  aspect: number;
  cardTokens: CardTokens;
  /** Hidden from assistive technology while the 3D box stands over it. */
  covered: boolean;
}

/**
 * What the square shows while a game opened within the site waits for its 3D box: the still of the
 * box carried from the collection, or a spinner. Undefined where the flat front shows.
 */
export type AwaitingLook = "still" | "spinner" | undefined;

export interface BoxStillProps {
  picture: HTMLCanvasElement;
}

export interface UseFlatImageOptions {
  front: DisplayedFront;
  /** The game's name, which the image's alt text names. */
  name: string;
}

/** What the flat front's `<img>` loads and how it is named. */
export interface FlatImageSource {
  src: string;
  /** The cover's stored sizes, or undefined for an image of one size. */
  srcSet: string | undefined;
  alt: string;
}

/** The flat front's image as it shows now, and what the `<img>` takes to report a failure. */
export interface FlatImage {
  /** Null for the title card, which also stands in for an image that failed to load. */
  image: FlatImageSource | null;
  imageRef: RefObject<HTMLImageElement | null>;
  handleError: () => void;
}

export type BoxViewMode = "3d" | "2d";

/** The choice kept on the device, and who made it. */
export interface StoredBoxView {
  mode: BoxViewMode;
  by: "visitor" | "check";
}

/** What the throwaway WebGL context said about the device. */
export type DeviceCheck = { webgl: false } | { webgl: true; weak: boolean };

/** The hints the browser gives about the device's memory and cores. */
export interface DeviceHints {
  /** Gigabytes, rounded down by the browser. Null where the browser does not say. */
  deviceMemory: number | null;
  hardwareConcurrency: number;
}

/** The part of a WebGL context the device check reads. */
export interface WebglProbe {
  readonly RENDERER: number;
  readonly MAX_TEXTURE_SIZE: number;
  getParameter(name: number): unknown;
  getExtension(name: string): unknown;
  isContextLost(): boolean;
}

/** Everything the box view is decided from, for one visit. */
export interface BoxViewSnapshot {
  /** Null until the device has been checked, after the page mounts. */
  device: DeviceCheck | null;
  choice: StoredBoxView | null;
  /** The WebGL context was lost this visit. */
  contextLost: boolean;
  /**
   * The renderer could not create a context this visit, though the check could. Kept until the
   * visitor asks for 3D again.
   */
  webglFailed: boolean;
}

/**
 * Why the flat cover shows. `webgl-failed` is the renderer not starting WebGL though the device
 * check could, which another try may get past, unlike `no-webgl`. `load-failed` is the 3D box's
 * code not loading, `cover-failed` its front texture not loading, `card-failed` its title card
 * not painting, whether it threw or had no 2D canvas context, and `draw-failed` a box the renderer could not lay out. The last
 * three hold for this box only, the first two of them until its front changes, and all of these
 * until the visitor tries 3D again.
 */
export type FlatReason =
  | "visitor"
  | "slow"
  | "no-webgl"
  | "webgl-failed"
  | "context-lost"
  | "load-failed"
  | "cover-failed"
  | "card-failed"
  | "draw-failed";

/** What went wrong with this one box in 3D, which the tab's store does not hold. */
export type BoxFailure = Extract<
  FlatReason,
  "cover-failed" | "card-failed" | "draw-failed"
>;

/**
 * What the line says about 3D on its way: `loading` from the visitor's "Try 3D", or from
 * `LOADING_LINE_DELAY_MS` into 3D that has not shown otherwise, until the box shows, `ready` from
 * then until the next switch press or a fallback, and `none` before either and after.
 */
export type LoadLine = "none" | "loading" | "ready";

/** The 3D box's component, from `@meeplewall/renderer/GameBox`. */
export type GameBoxComponent = ComponentType<GameBoxProps>;

/** How far the 3D box's component has loaded. */
export type GameBoxLoad =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "loaded"; GameBox: GameBoxComponent }
  | { kind: "failed" };

/** Which view the box shows. */
export type BoxViewState =
  | { kind: "checking" }
  /** `probe` measures the frame time, unless the visitor chose 3D themselves. */
  | { kind: "3d"; probe: boolean }
  | { kind: "2d"; reason: FlatReason };

/** The colours read from the stylesheet that the 3D box needs. */
export interface SceneStyle {
  background: string;
  card: Pick<TitleCard, "background" | "ink">;
  font: string;
}

/** One of the buttons beside the switch that step the 3D box as its keys do. */
export interface TurnButtonSpec {
  action: ViewKey;
  /** The button's accessible name. */
  label: string;
  /**
   * The path data of what the button shows, stroked in a 24 by 24 view box and hidden from
   * assistive technology, which reads `label`.
   */
  glyphPath: string;
}

export interface TurnButtonsProps {
  onStep: (action: ViewKey) => void;
  /**
   * Runs when the buttons go while one of them has focus, before they leave the page, with that
   * button's place among them.
   */
  onFocusDropped: (index: number) => void;
}

export interface BoxTurnsProps extends TurnButtonsProps {
  /** Whether the 3D box shows, so its buttons do; their room is held either way. */
  shown: boolean;
  roomRef: RefObject<HTMLDivElement | null>;
}

export interface GlyphProps {
  /** The path data, stroked in a 24 by 24 view box. */
  path: string;
}

export interface BoxLineProps {
  line: string;
}

export interface BoxSwitchProps {
  /** What pressing the switch does, or null while there is nothing to switch, which hides it. */
  label: string | null;
  switchRef: RefObject<HTMLButtonElement | null>;
  onPress: () => void;
}

export interface TurnButtonProps {
  button: TurnButtonSpec;
  onStep: (action: ViewKey) => void;
}
