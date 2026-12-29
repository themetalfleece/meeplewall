/** One of BGG's categories or mechanics, such as "Nautical" or "Cooperative Game", with its id. */
export interface CollectionTag {
  id: number;
  name: string;
}

/** What the search reads of a game. */
export interface SearchableGame {
  name: string;
  /** BGG's ids of its tags. */
  tagIds: readonly number[];
}

/** From how many letters and digits a search looks in the tags, so one key shows no crowd. */
const TAG_SEARCH_MIN_LENGTH = 3;

/**
 * How much of a search is read. An address can hold a search of any length, and the server runs
 * it too, so a longer one must cost no more.
 */
const SEARCH_READ_LENGTH = 100;

/** From how many letters and digits the start of an alias finds what the whole one does. */
const ALIAS_START_MIN_LENGTH = 5;

/**
 * Names players use for a tag that BGG files under words of its own, each written without
 * spaces, with words that find BGG's. "co-op" and "coop" need none: they start "Cooperative Game".
 */
const TAG_ALIASES: ReadonlyMap<string, string[]> = new Map([
  ["areacontrol", ["area", "majority"]],
  ["bagbuilder", ["bag", "building"]],
  ["bagbuilding", ["bag", "building"]],
  ["deckbuilder", ["deck", "building"]],
  ["deckbuilding", ["deck", "building"]],
  ["flipandwrite", ["paper", "pencil"]],
  ["flipwrite", ["paper", "pencil"]],
  ["rollandwrite", ["paper", "pencil"]],
  ["rollwrite", ["paper", "pencil"]],
]);

/** `text` as search compares it: lower case, with accents and other combining marks dropped. */
export function normaliseSearchText(text: string): string {
  return text.toLocaleLowerCase("en").normalize("NFD").replace(/\p{M}/gu, "");
}

/** The part of `search` that is read, trimmed. */
function readSearch(search: string): string {
  return search.trim().slice(0, SEARCH_READ_LENGTH).trim();
}

/** BGG's words for the tag `joined` is, or starts to be, a player's name for, or null. */
function aliasedWords(joined: string): string[] | null {
  if (joined.length < ALIAS_START_MIN_LENGTH) {
    return null;
  }
  for (const [alias, words] of TAG_ALIASES) {
    if (alias.startsWith(joined)) {
      return words;
    }
  }

  return null;
}

/** The words of `text` as search compares them, split at anything but a letter or a digit. */
function searchWords(text: string): string[] {
  // An apostrophe is inside its word: "Ra's" is one word.
  return normaliseSearchText(text)
    .replace(/['\u2019]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

/** Whether `words`, run together from the start of any of them, start with `joined`. */
function startsAtWord({
  words,
  joined,
}: {
  words: string[];
  joined: string;
}): boolean {
  return words.some((_, index) =>
    words.slice(index).join("").startsWith(joined)
  );
}

/** How many typos a typed word may hold: none in a short one or one with a digit in it. */
function allowedTypos(word: string): number {
  if (word.length < 4 || /\p{N}/u.test(word)) {
    return 0;
  }

  return word.length < 8 ? 1 : 2;
}

/**
 * Whether `typed` is the start of `word` give or take `limit` typos, each a letter missing, added,
 * wrong or swapped with the next. The start, so a word still being typed is forgiven too.
 */
function isCloseToStart({
  typed,
  word,
  limit,
}: {
  typed: string;
  word: string;
  limit: number;
}): boolean {
  if (word.startsWith(typed)) {
    return true;
  }
  // Each letter past the word's end is a typo by itself.
  if (limit === 0 || typed.length > word.length + limit) {
    return false;
  }

  // The edits from the first `row` letters typed to the first `column` letters of the word.
  const compared = word.slice(0, typed.length + limit);
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: compared.length + 1 }, (_, at) => at);
  for (let row = 1; row <= typed.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= compared.length; column += 1) {
      const isSame = typed[row - 1] === compared[column - 1];
      let edits = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + (isSame ? 0 : 1)
      );
      if (
        row > 1 &&
        column > 1 &&
        typed[row - 1] === compared[column - 2] &&
        typed[row - 2] === compared[column - 1]
      ) {
        edits = Math.min(edits, (beforePrevious[column - 2] ?? 0) + 1);
      }
      current.push(edits);
    }
    beforePrevious = previous;
    previous = current;
  }

  return Math.min(...previous) <= limit;
}

/** Whether every typed word starts one of `words`, give or take its typos when `forgives`. */
function hasEveryWord({
  typed,
  words,
  forgives,
}: {
  typed: string[];
  words: string[];
  forgives: boolean;
}): boolean {
  return (
    typed.length > 0 &&
    typed.every((typedWord) => {
      const limit = forgives ? allowedTypos(typedWord) : 0;
      return words.some((word) =>
        isCloseToStart({ typed: typedWord, word, limit })
      );
    })
  );
}

/**
 * The tags `search` names, as typed or, when `forgives`, give or take typos: each typed word
 * starts one of the tag's, or they run together do, so "co-op" and "co op" both find
 * "Cooperative Game".
 */
function tagsNamed<Tag extends CollectionTag>({
  tags,
  search,
  forgives,
}: {
  tags: readonly Tag[];
  search: string;
  forgives: boolean;
}): Tag[] {
  const words = searchWords(search);
  const joined = words.join("");
  if (joined === "") {
    return [];
  }
  const aliased = aliasedWords(joined);

  return tags.filter((tag) => {
    const tagWords = searchWords(tag.name);
    return (
      startsAtWord({ words: tagWords, joined }) ||
      hasEveryWord({ typed: words, words: tagWords, forgives }) ||
      (aliased !== null &&
        hasEveryWord({ typed: aliased, words: tagWords, forgives }))
    );
  });
}

/**
 * The tags whose names `search` finds: as typed, else give or take typos. All of them for a
 * blank search.
 */
export function searchTags<Tag extends CollectionTag>({
  tags,
  search,
}: {
  tags: readonly Tag[];
  search: string;
}): readonly Tag[] {
  const text = readSearch(search);
  if (text === "") {
    return tags;
  }
  const exact = tagsNamed({ tags, search: text, forgives: false });
  if (exact.length > 0) {
    return exact;
  }

  return tagsNamed({ tags, search: text, forgives: true });
}

/** The ids of the tags a search of the games also finds games by. */
function tagIdsNamed({
  tags,
  search,
  forgives,
}: {
  tags: readonly CollectionTag[];
  search: string;
  forgives: boolean;
}): Set<number> {
  if (searchWords(search).join("").length < TAG_SEARCH_MIN_LENGTH) {
    return new Set();
  }

  return new Set(tagsNamed({ tags, search, forgives }).map(({ id }) => id));
}

/**
 * The games `search` finds, in their own order: those whose name contains it or that have a
 * tag it names. Only when there is none as typed, those a typo or two away, so a search spelt
 * right never brings near misses. All of them for a blank search.
 */
export function searchGames<Game extends SearchableGame>({
  games,
  tags,
  search,
}: {
  games: Game[];
  tags: readonly CollectionTag[];
  search: string;
}): Game[] {
  const text = readSearch(search);
  if (text === "") {
    return games;
  }

  const needle = normaliseSearchText(text);
  const typed = searchWords(text);
  const joined = typed.join("");
  const namedIds = tagIdsNamed({
    tags,
    search: text,
    forgives: false,
  });
  const exact = games.filter(
    (game) =>
      normaliseSearchText(game.name).includes(needle) ||
      (joined !== "" &&
        startsAtWord({ words: searchWords(game.name), joined })) ||
      game.tagIds.some((id) => namedIds.has(id))
  );
  if (exact.length > 0) {
    return exact;
  }

  const closeIds = tagIdsNamed({
    tags,
    search: text,
    forgives: true,
  });

  return games.filter(
    (game) =>
      hasEveryWord({ typed, words: searchWords(game.name), forgives: true }) ||
      game.tagIds.some((id) => closeIds.has(id))
  );
}
