import type { ReactNode, RefObject } from "react";
import type {
  BoxWallHandle,
  BoxWallOptions,
  WallView,
} from "@meeplewall/renderer/types";
import type { CardTokens } from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionBox } from "@/lib/collection/collection-box";

/** `mountBoxWall` from `@meeplewall/renderer/mountBoxWall`. */
export type MountBoxWall = (wall: {
  container: HTMLElement;
  options?: BoxWallOptions;
}) => BoxWallHandle;

/** How far the wall's code has loaded. */
export type BoxWallLoad =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "loaded"; mountBoxWall: MountBoxWall }
  | { kind: "failed" };

/**
 * The colours and font the wall's title cards are drawn in, as the root's computed style
 * resolves the card tokens in the current scheme: each token's value by its name.
 */
export interface WallPalette {
  colors: ReadonlyMap<string, string>;
  font: string;
}

/**
 * How far a slot's box has got: far from the screen and not built (`far`), loading (`loading`),
 * or drawn or failed for good (`settled`).
 */
export type SlotProgress = "far" | "loading" | "settled";

/** What a view's slots place their boxes with, while the wall is mounted. */
export interface WallSlotHost {
  handle: BoxWallHandle;
  palette: WallPalette;
  /**
   * Called by a slot with how far its box has got, from each status the box reports, and with
   * "settled" for a slot the wall cannot be handed, so the line knows once every box near the
   * screen has drawn or will not.
   */
  reportProgress: (report: {
    element: HTMLElement;
    progress: SlotProgress;
  }) => void;
  /** Called by a slot whose box has drawn, so the switch offers flat covers. */
  reportDrawn: () => void;
  /** Called by a slot whose box is taken off the wall. */
  forgetSlot: (element: HTMLElement) => void;
}

/** What `useCollectionWall` gives the page: the switch, its line, and the wall's host. */
export interface CollectionWallState {
  /** Null while the switch is hidden, its room still held. */
  switchLabel: string | null;
  line: string | null;
  /** Whether a box has drawn, so the ready line is announced and not shown. */
  revealed: boolean;
  /** Whether the switch's room is held: false where no switch can show, so the line takes it. */
  holdsSwitchRoom: boolean;
  /** Whether the line's room is held for a line that may appear (`WALL_LINE_SIZERS`). */
  holdsLineRoom: boolean;
  /**
   * Called once the page has laid the view out again for a new order or query, so the wall draws
   * each box where its slot now is.
   */
  redraw: () => void;
  handleSwitch: () => void;
  /** The visitor's tries at 3D, which key the host so each gets a fresh element. */
  attempt: number;
  /** The host's callback ref: the wall mounts in the element it is given. */
  setHostElement: (element: HTMLDivElement | null) => void;
  /** Null while the view is flat. */
  host: WallSlotHost | null;
}

export interface CollectionWallProps {
  wall: CollectionWallState;
  /** Changes whenever the view's slots may move with no scroll or resize: its order or its query. */
  layoutKey: string;
  /** The view whose slots the wall draws over. */
  children: ReactNode;
}

export interface WallSwitchProps {
  wall: CollectionWallState;
}

export interface UseWallSlotOptions {
  bggId: number;
  box: CollectionBox;
  /**
   * The 2D front: the URL its image shows once loaded, null for the title card, or undefined
   * while the image has not loaded, so the box waits rather than fetch a file the slot may not use.
   */
  imageSrc: string | null | undefined;
  name: string;
  year: number | null;
  tokens: CardTokens;
  view: WallView;
  /** The element the box draws over. */
  slotRef: RefObject<HTMLElement | null>;
  /** What turns the box (`useBoxLift`); a box without one never turns. */
  liftRef: RefObject<BoxLift> | undefined;
}

/** Whether an entry's box is turned toward the visitor, and what tells its box. */
export interface BoxLift {
  hovered: boolean;
  focused: boolean;
  /** Null while the entry has no box on the wall. */
  apply: ((lift: { lifted: boolean }) => void) | null;
}

/** An entry's lift, and the handlers its link sets it with. */
export interface BoxLiftState {
  liftRef: RefObject<BoxLift>;
  handlePointerEnter: () => void;
  handlePointerLeave: () => void;
  handleFocus: () => void;
  handleBlur: () => void;
}

/** A slot's part in the wall. */
export interface WallSlot {
  /** The box draws over the slot, so the slot's own front hides. */
  isDrawn: boolean;
}
