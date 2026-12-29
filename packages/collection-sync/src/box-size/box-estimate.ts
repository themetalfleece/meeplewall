/**
 * The version of the estimate table below. Raise it whenever a size, a category list, a typical
 * weight or the scaling changes: the sync worker then recomputes every estimated size on its next
 * start (`./recompute-box-sizes.ts`).
 */
export const BOX_ESTIMATE_VERSION = 1;

/** A box in whole millimetres, the front upright: the width is the shorter front edge. */
export interface BoxSizeMm {
  widthMm: number;
  heightMm: number;
  depthMm: number;
}

interface EstimateRow {
  /** BGG category names, any one of which puts a game in this row. */
  categories: readonly string[];
  /** A typical box of the row at its typical weight. */
  size: BoxSizeMm;
  /** The BGG weight (1 to 5) the size is typical of. */
  typicalWeight: number;
}

const FAMILY_ROW: EstimateRow = {
  categories: ["Abstract Strategy", "City Building", "Puzzle"],
  size: { widthMm: 265, heightMm: 265, depthMm: 70 },
  typicalWeight: 2,
};

/**
 * The family row's typical box, which the collection views draw a game no sync has sized yet at,
 * so it still stands among the others at a likely size.
 */
export const FAMILY_BOX_SIZE_MM: BoxSizeMm = FAMILY_ROW.size;

/**
 * The estimate table, in the order that wins when a game's categories fall in several rows:
 * wargame, strategy, family, party or card, children's. BGG has no "Strategy" or "Family"
 * category, so those rows list the categories that usually mark one.
 */
const ESTIMATE_ROWS: readonly EstimateRow[] = [
  {
    categories: ["Wargame"],
    size: { widthMm: 229, heightMm: 305, depthMm: 51 },
    typicalWeight: 3,
  },
  {
    categories: ["Economic", "Civilization", "Industry / Manufacturing"],
    size: { widthMm: 297, heightMm: 297, depthMm: 72 },
    typicalWeight: 3,
  },
  FAMILY_ROW,
  {
    categories: ["Party Game", "Card Game", "Word Game"],
    size: { widthMm: 130, heightMm: 185, depthMm: 45 },
    typicalWeight: 1.5,
  },
  {
    categories: ["Children's Game"],
    size: { widthMm: 230, heightMm: 230, depthMm: 60 },
    typicalWeight: 1.2,
  },
];

/** How much each point of weight above or below the row's typical weight grows or shrinks every side. */
const SCALE_PER_WEIGHT_POINT = 0.1;
const MIN_SCALE = 0.85;
const MAX_SCALE = 1.2;

function rowOf(categories: string[]): EstimateRow {
  const row = ESTIMATE_ROWS.find((candidate) =>
    candidate.categories.some((category) => categories.includes(category))
  );
  if (row === undefined) {
    return FAMILY_ROW;
  }

  return row;
}

/** Heavier games come in bigger boxes: the row's size scaled by the weight's distance from typical. */
function scaleFor({
  weight,
  typicalWeight,
}: {
  weight: number | null;
  typicalWeight: number;
}): number {
  if (weight === null) {
    return 1;
  }
  const scale = 1 + SCALE_PER_WEIGHT_POINT * (weight - typicalWeight);

  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/**
 * The box size estimated for a game BGG lists no dimensions for, from its BGG categories and
 * weight. A game whose categories fall in no row, or that has none, takes the family row; a game
 * with no weight takes the row's size unscaled. Expansions use the same table.
 */
export function estimateBoxSize({
  categories,
  weight,
}: {
  categories: string[];
  weight: number | null;
}): BoxSizeMm {
  const row = rowOf(categories);
  const scale = scaleFor({ weight, typicalWeight: row.typicalWeight });

  return {
    widthMm: Math.round(row.size.widthMm * scale),
    heightMm: Math.round(row.size.heightMm * scale),
    depthMm: Math.round(row.size.depthMm * scale),
  };
}
