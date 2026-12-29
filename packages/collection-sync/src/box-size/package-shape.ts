import type { BggCredit } from "@meeplewall/boardgamegeek/thing";
import type { PackageShape } from "@meeplewall/db/schema/package-shape";

const CONTAINER_PREFIX = "containers:";

/**
 * The words that name a container in a "Containers:" family, in the order that wins when a game
 * has several: a tube over a tin over a bag. A pouch draws as a foil bag, since the pouch shape
 * needs a cutout and an outline that only a hand edit supplies.
 */
const CONTAINER_WORDS: readonly {
  word: string;
  plural: string;
  shape: PackageShape;
}[] = [
  { word: "tube", plural: "tubes", shape: "tube" },
  { word: "tin", plural: "tins", shape: "rect-tin" },
  { word: "bag", plural: "bags", shape: "foil-bag" },
  { word: "pouch", plural: "pouches", shape: "foil-bag" },
];

/**
 * The word that makes a tin a round one: BGG files a round tin under both "Containers: Tin/Metal
 * Box" and "Containers: Round Boxes". Alone it changes nothing, since a round box may be cardboard.
 */
const ROUND_WORD = "round";

/** The part of a "Containers:" family's name after the prefix, lower-cased, or null for another family. */
function containerName(family: BggCredit): string | null {
  const name = family.name.trim().toLowerCase();
  if (!name.startsWith(CONTAINER_PREFIX)) {
    return null;
  }

  return name.slice(CONTAINER_PREFIX.length);
}

/** The words of a lower-cased name, split on anything that is not a letter. */
function wordsOf(name: string): string[] {
  return name.split(/[^a-z]+/).filter((word) => word !== "");
}

/**
 * The package shape BGG's families give a game: the container a "Containers:" family names, or a
 * box when none does. The match is case-insensitive and on whole words, singular or plural, so
 * "Containers: Tins" and "Containers: Tin Boxes" both give a tin and "Containers: Rotating Lids"
 * gives none. A tin with a container family that says "round" is a round tin.
 */
export function packageShapeFromFamilies(families: BggCredit[]): PackageShape {
  const containerWords = new Set(
    families.flatMap((family) => {
      const name = containerName(family);

      return name === null ? [] : wordsOf(name);
    })
  );
  const container = CONTAINER_WORDS.find(
    ({ word, plural }) => containerWords.has(word) || containerWords.has(plural)
  );
  if (container === undefined) {
    return "box";
  }
  if (container.shape === "rect-tin" && containerWords.has(ROUND_WORD)) {
    return "round-tin";
  }

  return container.shape;
}
