/** A rating out of 10 as BGG shows it: `8`, `7.5`. */
export function formatRating(rating: number): string {
  return Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
}

const pluralRules = new Intl.PluralRules("en-GB");
const countFormat = new Intl.NumberFormat("en-GB");

/** A noun as it reads after a count of one and after any other. */
export interface CountedNoun {
  one: string;
  other: string;
}

/** The form of `noun` that follows `count`: `player` after 1, `players` after 4. */
export function nounFor({
  count,
  noun,
}: {
  count: number;
  noun: CountedNoun;
}): string {
  return pluralRules.select(count) === "one" ? noun.one : noun.other;
}

/** A count with its noun: `1 game`, `1,284 games`. */
export function formatCounted({
  count,
  noun,
}: {
  count: number;
  noun: CountedNoun;
}): string {
  return `${formatCount(count)} ${nounFor({ count, noun })}`;
}

/** A range such as `2 to 4 players`, collapsing equal ends, or null when both are unknown. */
export function formatRange({
  min,
  max,
  unit,
}: {
  min: number | null;
  max: number | null;
  unit: CountedNoun;
}): string | null {
  const ends = [min, max].filter((end) => end !== null);
  if (ends.length === 0) {
    return null;
  }

  const low = Math.min(...ends);
  const high = Math.max(...ends);

  if (low === high) {
    return formatCounted({ count: low, noun: unit });
  }

  return `${formatCount(low)} to ${formatCount(high)} ${unit.other}`;
}

/** BGG's 1 to 5 complexity weight, to two decimals. */
export function formatWeight(weight: number): string {
  return `${weight.toFixed(2)} / 5`;
}

/** A count as people read it: `12,345`. */
export function formatCount(count: number): string {
  return countFormat.format(count);
}
