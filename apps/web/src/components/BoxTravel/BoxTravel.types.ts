/** A box on the screen, in CSS pixels from the window's top left. */
export interface ScreenBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What the visitor last saw of a game's box as they followed its link in a collection's view. */
export interface CarriedBox {
  bggId: number;
  /** The box in 3D as the stage draws it at rest, or null where the view showed it flat or as a spine. */
  picture: HTMLCanvasElement | null;
  /** Whether a flat copy of its front is on its way to the stage now, which the flat front then follows. */
  isFlat: boolean;
}

/** What the travel needs of the window and the split to guess where the stage will stand. */
export interface StageEstimateInput {
  viewportWidth: number;
  viewportHeight: number;
  /** The sheet's height in percent below 1200 px, or null where the game opens beside the collection. */
  sheetPercent: number | null;
  /** The page's side padding, around the sheet's content. */
  pagePaddingPx: number;
  /**
   * The split from 1200 px, as it stands once a game opens: its top, where its right edge comes
   * to, the room the view and the pane share, the pane's share of it in percent and the pane's
   * padding before its content; null where it is not on the page.
   */
  split: {
    top: number;
    right: number;
    roomPx: number;
    share: number;
    panePaddingPx: number;
    /** The pane's room for a scroll bar drawn over its edge. */
    paneEndPaddingPx: number;
  } | null;
}
