const CENTIMETRES_PER_INCH = 2.54;

/** No boxed game has a side over about 15in (38cm), so a larger number must already be cm. */
const LARGEST_SIDE_IN_INCHES = 15;

/** Hardly any game box has a side over 50 cm, so a larger number must be in millimetres. */
const LARGEST_SIDE_IN_CENTIMETRES = 50;

/** A box read from millimetres that comes out with its longest side under this was not in them. */
const SMALLEST_LONGEST_SIDE_IN_CENTIMETRES = 8;

const MILLIMETRES_PER_CENTIMETRE = 10;

/** Versions whose longest side is within this fraction of the median agree with each other. */
const CLUSTER_TOLERANCE = 0.2;

const SIZE_VARIANT_WORDS = [
  "xxl",
  "big box",
  "giant",
  "jumbo",
  "travel",
  "pocket",
  "mini",
  "deluxe",
  "anniversary",
  "collector",
] as const;

type SizeVariantWord = (typeof SIZE_VARIANT_WORDS)[number];

const SIZE_VARIANT_EDITION =
  /XXL|big box|bigbox|giant|jumbo|travel|pocket|mini\b|deluxe|anniversary|collector|kickstarter|legacy tin|tin\b|metal|20th|25th/i;
const GREEK_TEXT = /[Ͱ-Ͽἀ-῿]/;
const GREEK_PUBLISHER = /kaissa|desyllas|greek/i;

/** Contributor-entered and unit-less: some editions are in inches, some in centimetres. */
export type VersionDimensions = {
  length: number;
  width: number;
  depth: number;
};

/** One edition of a game, as the box check reads it: its name and its dimensions where known. */
export type BoxCheckVersion = {
  name: string;
  dimensions: VersionDimensions | null;
};

/** A box in centimetres, with the front face upright: `height` is its longer side. */
export type BoxSize = { width: number; height: number; depth: number };

export type BoxSizeSource =
  "bgg-median" | "bgg-greek-edition" | `bgg-variant:${SizeVariantWord}`;

export type BoxSizeEstimate = {
  size: BoxSize;
  source: BoxSizeSource;
  /** How many versions fed the median. */
  versionsUsed: number;
  versionsWithDimensions: number;
  /** 1 when every version used has the same longest side, falling to 0 as they spread. */
  agreement: number;
};

type MeasuredVersion = { name: string; size: BoxSize };

/**
 * How many centimetres one unit of a version's dimensions is. BGG stores inches and converts what
 * is typed as centimetres, so millimetres typed as inches arrive as they are, in whole numbers,
 * and millimetres typed as centimetres arrive divided by 2.54.
 */
function centimetresPerUnit(dimensions: VersionDimensions): number {
  const sides = [dimensions.length, dimensions.width, dimensions.depth];
  const largestSide = Math.max(...sides);
  if (largestSide <= LARGEST_SIDE_IN_INCHES) {
    return CENTIMETRES_PER_INCH;
  }
  if (largestSide <= LARGEST_SIDE_IN_CENTIMETRES) {
    return 1;
  }
  const convertedScale = CENTIMETRES_PER_INCH / MILLIMETRES_PER_CENTIMETRE;
  if (
    sides.every(Number.isInteger) ||
    largestSide * convertedScale > LARGEST_SIDE_IN_CENTIMETRES
  ) {
    return 1 / MILLIMETRES_PER_CENTIMETRE;
  }

  return convertedScale;
}

/**
 * Converts one version's contributor-entered dimensions to centimetres. A version whose largest
 * side is 15 or less is read as inches, one up to 50 as centimetres and a larger one as
 * millimetres. Returns null for one that is no game box's size in any of them, or whose depth
 * alone is that large, which is a slip in the depth and says nothing of the unit.
 */
export function normaliseToCentimetres(
  dimensions: VersionDimensions
): BoxSize | null {
  const { length, width, depth } = dimensions;
  const scale = centimetresPerUnit(dimensions);
  const largestSide = Math.max(length, width, depth);
  const longestSide = largestSide * scale;
  if (
    depth > LARGEST_SIDE_IN_CENTIMETRES &&
    Math.max(length, width) <= LARGEST_SIDE_IN_CENTIMETRES
  ) {
    return null;
  }
  if (
    largestSide > LARGEST_SIDE_IN_CENTIMETRES &&
    (longestSide > LARGEST_SIDE_IN_CENTIMETRES ||
      longestSide < SMALLEST_LONGEST_SIDE_IN_CENTIMETRES)
  ) {
    return null;
  }

  return {
    width: Math.min(length, width) * scale,
    height: Math.max(length, width) * scale,
    depth: depth * scale,
  };
}

function median(values: number[]): number {
  const sorted = values.toSorted((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }

  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function roundTo({
  value,
  decimals,
}: {
  value: number;
  decimals: number;
}): number {
  return Number(value.toFixed(decimals));
}

/**
 * Whether a side rounds to 0 at the size's precision (a tenth of a centimetre). Such an edition is
 * read as having no dimensions: a box with a side of 0 cannot be drawn, and the database refuses it.
 */
function hasVanishingSide(size: BoxSize): boolean {
  return [size.width, size.height, size.depth].some(
    (side) => roundTo({ value: side, decimals: 1 }) <= 0
  );
}

function findSizeVariantWord(title: string): SizeVariantWord | undefined {
  const lowerCaseTitle = title.toLowerCase();

  return SIZE_VARIANT_WORDS.find((word) => lowerCaseTitle.includes(word));
}

/**
 * Picks the versions that best represent the owned copy: the named size variant if the title has
 * one, else the Greek editions for a Greek title, else every standard-size edition.
 */
function selectVersions({
  measured,
  title,
}: {
  measured: MeasuredVersion[];
  title: string;
}): {
  pool: MeasuredVersion[];
  source: BoxSizeSource;
} {
  const variantWord = findSizeVariantWord(title);

  if (variantWord !== undefined) {
    const variantName = new RegExp(variantWord.replace(" ", "\\s*"), "i");
    const variants = measured.filter((version) =>
      variantName.test(version.name)
    );

    if (variants.length > 0) {
      return { pool: variants, source: `bgg-variant:${variantWord}` };
    }
  }

  if (GREEK_TEXT.test(title)) {
    const greekEditions = measured.filter(
      (version) =>
        GREEK_TEXT.test(version.name) || GREEK_PUBLISHER.test(version.name)
    );

    if (greekEditions.length > 0) {
      return { pool: greekEditions, source: "bgg-greek-edition" };
    }
  }

  const standardEditions = measured.filter(
    (version) => !SIZE_VARIANT_EDITION.test(version.name)
  );

  if (standardEditions.length > 0) {
    return { pool: standardEditions, source: "bgg-median" };
  }

  return { pool: measured, source: "bgg-median" };
}

/**
 * Cross-checks a game's editions to estimate the owned copy's box size in centimetres.
 *
 * Normalises every version with dimensions, narrows them to the editions that match the owned
 * copy (see `selectVersions`), drops unit-misentered outliers by keeping the versions whose
 * longest side is within 20% of the median, and takes the median of each side. An edition with a
 * side that rounds to 0, or no believable size, counts as having no dimensions. Returns null when
 * no version has any.
 */
export function crossCheckBoxSize({
  versions,
  title,
}: {
  versions: BoxCheckVersion[];
  title: string;
}): BoxSizeEstimate | null {
  const measured = versions.flatMap((version) => {
    if (version.dimensions === null) {
      return [];
    }
    const size = normaliseToCentimetres(version.dimensions);
    if (size === null || hasVanishingSide(size)) {
      return [];
    }

    return [{ name: version.name, size }];
  });

  if (measured.length === 0) {
    return null;
  }

  const { pool, source } = selectVersions({ measured, title });
  const medianHeight = median(pool.map((version) => version.size.height));
  const dominant = pool.filter(
    (version) =>
      Math.abs(version.size.height - medianHeight) <=
      CLUSTER_TOLERANCE * medianHeight
  );
  const used = dominant.length > 0 ? dominant : pool;
  const heights = used.map((version) => version.size.height);
  const spread =
    used.length > 1
      ? (Math.max(...heights) - Math.min(...heights)) / medianHeight
      : 0;

  return {
    size: {
      width: roundTo({
        value: median(used.map((version) => version.size.width)),
        decimals: 1,
      }),
      height: roundTo({ value: median(heights), decimals: 1 }),
      depth: roundTo({
        value: median(used.map((version) => version.size.depth)),
        decimals: 1,
      }),
    },
    source,
    versionsUsed: used.length,
    versionsWithDimensions: measured.length,
    agreement: roundTo({ value: 1 - Math.min(spread, 1), decimals: 2 }),
  };
}
