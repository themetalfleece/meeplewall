import {
  CANCEL_3D_LABEL,
  TRY_3D_LABEL,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";

/** The switch while the boxes show in 3D. */
export const SHOW_FLAT_COVERS_LABEL = "Show flat covers";

/**
 * Every label the switch can show, laid out unseen in its place, so its width never changes. The
 * stylesheet draws those unseen copies (`WallSwitchSizers`), so `CollectionWall.module.css`
 * repeats each label, in this order.
 */
export const WALL_SWITCH_LABELS = [
  SHOW_FLAT_COVERS_LABEL,
  CANCEL_3D_LABEL,
  TRY_3D_LABEL,
];

/**
 * What the line says once the boxes it said were loading draw. It is visually hidden and takes
 * no room, an announcement through the line's status role, and leaves the tree after
 * `READY_LINE_CLEAR_MS`.
 */
export const READY_3D_BOXES_LINE = "3D boxes ready.";

/** How long the ready line stays in the tree once it shows, for a screen reader to announce it. */
export const READY_LINE_CLEAR_MS = 5000;
