import type { NameWithYearProps } from "./GameDetail.types";

/**
 * A game's name, then its year in brackets when known. The space sits in the name's own text
 * node: Chrome drops a whitespace-only node at an inline boundary from accessible names, which
 * read "Catan(1995)" otherwise.
 */
export function NameWithYear({ name, year, yearClassName }: NameWithYearProps) {
  if (year === null) {
    return name;
  }

  return (
    <>
      {`${name} `}
      <span className={yearClassName}>({year})</span>
    </>
  );
}
