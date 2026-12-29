import type {
  GameBoxInput,
  PackageShape,
  TitleCard,
  WallBoxInput,
  WallBoxStatus,
  WallView,
} from "@meeplewall/renderer/types";
import {
  CONTEXT_LOST_LINE,
  LOAD_FAILED_LINE,
  LOADING_3D_LINE,
  SHOW_FLAT_LABEL,
  SLOW_DEVICE_LINE,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";
import {
  flatLine,
  switchLabel,
} from "@/components/GameBoxViewer/GameBoxViewer.data";
import type {
  BoxViewState,
  CardTokens,
  LoadLine,
} from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionBox } from "@/lib/collection/collection-box";
import type {
  CollectionEntry,
  CollectionQuery,
} from "@/lib/collection/collection-state";
import type { CollectionCard } from "@/lib/collection/collections";
import {
  READY_3D_BOXES_LINE,
  SHOW_FLAT_COVERS_LABEL,
} from "./CollectionWall.constants";
import type {
  BoxWallLoad,
  SlotProgress,
  WallPalette,
} from "./CollectionWall.types";

/** The view once the wall's code is counted: code that could not load leaves it flat, with its line. */
export function wallViewOf({
  state,
  load,
}: {
  state: BoxViewState;
  load: BoxWallLoad;
}): BoxViewState {
  if (state.kind === "3d" && load.kind === "failed") {
    return { kind: "2d", reason: "load-failed" };
  }

  return state;
}

/**
 * What says the view's slots moved without a scroll or a resize: the query it shows and its
 * games and expansions in order.
 */
export function wallLayoutKeyOf({
  query,
  entries,
}: {
  query: CollectionQuery;
  entries: CollectionEntry<CollectionCard>[];
}): string {
  return JSON.stringify({
    query,
    order: entries.map((entry) => [
      entry.record.bggId,
      ...entry.expansions.map((expansion) => expansion.bggId),
    ]),
  });
}

/**
 * The lines a view that can still turn 3D may come to show: that 3D is loading, or why it went
 * flat, the slow device's verdict the longest, two lines at a narrow width. The stylesheet draws
 * the unseen copies that hold their room (`WallLineSizers`), keeping their words out of the
 * page's text, so `CollectionWall.module.css` repeats each line, in this order.
 */
export const WALL_LINE_SIZERS = [
  LOADING_3D_LINE,
  SLOW_DEVICE_LINE,
  CONTEXT_LOST_LINE,
  LOAD_FAILED_LINE,
];

/**
 * The room the switch and its line hold in a state: the switch's wherever a switch can show, so
 * the verdict landing moves nothing, and the line's as tall as the tallest line the view may come
 * to show while it can turn 3D (`WALL_LINE_SIZERS`, laid out by `WallLineSizers`). A flat view's
 * line shows from the moment it is flat, so it needs no room held; with no WebGL no switch can
 * show, so the line takes its place.
 */
export function wallRoomOf({
  state,
  isForcedColors,
}: {
  state: BoxViewState;
  /** Under forced colours the view stays flat and shows neither. */
  isForcedColors: boolean;
}): { holdsSwitchRoom: boolean; holdsLineRoom: boolean } {
  if (isForcedColors) {
    return { holdsSwitchRoom: false, holdsLineRoom: false };
  }
  if (state.kind === "2d") {
    return {
      holdsSwitchRoom: state.reason !== "no-webgl",
      holdsLineRoom: false,
    };
  }

  return { holdsSwitchRoom: true, holdsLineRoom: true };
}

/** How far a box has got, from the status the wall reports for it. */
export function slotProgressOf(status: WallBoxStatus): SlotProgress {
  if (status.kind === "waiting") {
    return status.near ? "loading" : "far";
  }

  return "settled";
}

/**
 * The line beside the switch: "Loading 3D…" while the boxes load, then that they are ready once
 * one has drawn, else why the view is flat, with the game page's lines, or null.
 */
export function wallLine({
  state,
  loadLine,
}: {
  state: BoxViewState;
  loadLine: LoadLine;
}): string | null {
  if (state.kind === "3d" && loadLine === "loading") {
    return LOADING_3D_LINE;
  }
  if (state.kind === "3d" && loadLine === "ready") {
    return READY_3D_BOXES_LINE;
  }

  return flatLine(state);
}

/** The game page's switch label, for the whole view: hidden, "Try 3D", "Cancel 3D" or "Show flat covers". */
export function wallSwitchLabel({
  state,
  revealed,
}: {
  state: BoxViewState;
  /** Whether a box has drawn over its slot. */
  revealed: boolean;
}): string | null {
  const label = switchLabel({ state, revealed });
  if (label === SHOW_FLAT_LABEL) {
    return SHOW_FLAT_COVERS_LABEL;
  }

  return label;
}

/** The title card a slot's box draws with, in the palette's colours, or null while they are unread. */
export function wallCardOf({
  name,
  year,
  tokens,
  palette,
}: {
  name: string;
  year: number | null;
  tokens: CardTokens;
  palette: WallPalette;
}): TitleCard | null {
  const background = palette.colors.get(tokens.background);
  const ink = palette.colors.get(tokens.ink);
  if (background === undefined || ink === undefined) {
    return null;
  }

  return { name, year, background, ink };
}

/**
 * The package as the spine view stands it: a tin with corners and a box as they are, and any
 * other shape as a plain box of its size, so every game shows a spine.
 */
function spineShapeOf(shape: PackageShape): PackageShape {
  if (shape.kind === "box" || shape.kind === "rect-tin") {
    return shape;
  }

  return { kind: "box" };
}

/**
 * What the wall draws over a slot: the collection's box with the front its 2D slot shows now, the
 * cover or the placeholder at its own proportions, or the title card upright.
 */
export function wallBoxInputOf({
  box,
  imageSrc,
  card,
  view,
}: {
  box: CollectionBox;
  imageSrc: string | null;
  card: TitleCard;
  view: WallView;
}): WallBoxInput {
  const { model } = box;
  const game: GameBoxInput = {
    shape: view === "spine" ? spineShapeOf(model.shape) : model.shape,
    size: model.size,
    covers: { front: imageSrc ?? card },
    sideColor: model.sideColor,
    edgeColor: model.edgeColor,
  };
  // A title card always stands upright, so only an image stands the box by its proportions.
  if (imageSrc !== null && model.coverAspect !== undefined) {
    game.coverAspect = model.coverAspect;
  }

  return { game, card, view };
}

/**
 * The log's reason for a box the wall could not draw, as the game page names it, or null for a
 * cover that did not load, which is the network's trouble and not logged.
 */
export function loggedFailureOf(
  status: Extract<WallBoxStatus, { kind: "failed" }>
): string | null {
  if (status.reason === "scene-failed") {
    return "scene_failed";
  }
  if (status.reason === "card-failed") {
    return "title_card_failed";
  }
  if (status.reason === "cover-failed") {
    return null;
  }

  const unknownReason: never = status.reason;
  throw new Error(`Unknown wall box failure: ${String(unknownReason)}`);
}
