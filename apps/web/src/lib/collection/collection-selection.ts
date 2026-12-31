import type { CollectionTag } from "./collection-search";
import {
  type CollectionEntry,
  type CollectionQuery,
  type CollectionRecord,
  selectCollectionEntries,
} from "./collection-state";

interface Selected<Game extends CollectionRecord> {
  records: Game[];
  tags: readonly CollectionTag[];
  query: CollectionQuery;
  entries: CollectionEntry<Game>[];
}

function isSameEntry<Game extends CollectionRecord>({
  first,
  second,
}: {
  first: CollectionEntry<Game>;
  second: CollectionEntry<Game>;
}): boolean {
  return (
    first.isContext === second.isContext &&
    first.expansions.length === second.expansions.length &&
    first.expansions.every(
      (expansion, index) => expansion === second.expansions[index]
    )
  );
}

/**
 * The entries a page's collection shows, state after state. The last state asked for is kept, so
 * its count and its list are selected once between them, and a game shown as it was before keeps
 * its entry object, so a new order or filter redraws only the entries it changes.
 */
export class CollectionSelection<Game extends CollectionRecord> {
  readonly #entryByRecord = new WeakMap<Game, CollectionEntry<Game>>();
  #last: Selected<Game> | null = null;

  select({
    records,
    tags,
    query,
  }: {
    records: Game[];
    tags: readonly CollectionTag[];
    query: CollectionQuery;
  }): CollectionEntry<Game>[] {
    const last = this.#last;
    if (
      last !== null &&
      last.records === records &&
      last.tags === tags &&
      last.query === query
    ) {
      return last.entries;
    }

    const entries = selectCollectionEntries({ records, tags, query }).map(
      (entry) => this.#kept(entry)
    );
    this.#last = { records, tags, query, entries };
    return entries;
  }

  /** The entry the game was last shown as, where `entry` says the same. */
  #kept(entry: CollectionEntry<Game>): CollectionEntry<Game> {
    const known = this.#entryByRecord.get(entry.record);
    if (known !== undefined && isSameEntry({ first: known, second: entry })) {
      return known;
    }

    this.#entryByRecord.set(entry.record, entry);
    return entry;
  }
}
