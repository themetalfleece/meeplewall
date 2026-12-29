/** The spine view's scale: 1 px for every 0.5 mm, so a box keeps its real proportions. */
export const SPINE_PX_PER_MM = 2;

/** The image `sizes` of a column slot, as wide as the column's box tokens make it. */
export const COLUMN_IMAGE_SIZES = "(min-width: 768px) 200px, 128px";

/** The image `sizes` of a grid cell, about as wide as its narrowest track. */
export const GRID_IMAGE_SIZES = "200px";

/** Stable keys for the loading view's placeholder slots. */
export const SKELETON_SLOT_KEYS = [...Array(4).keys()].map(
  (index) => `slot-${index}`
);

/**
 * localStorage key the collection views keep their own 3D choice and slow verdict under, apart
 * from the game page's: `{ "mode": "3d" | "2d", "by": "visitor" | "check" }`. Listed on the
 * privacy page.
 */
export const COLLECTION_3D_STORAGE_KEY = "meeplewall:collection-3d";

/** How many entries at the top of a view load their cover at once and first, for the first paint. */
export const EAGER_ENTRY_COUNT = 3;
