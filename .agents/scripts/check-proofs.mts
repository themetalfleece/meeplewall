#!/usr/bin/env node
/**
 * Fails when a spec cites as proof a test title that no longer names a test.
 * A retitled test leaves a "Proved by" row that still reads as proof, and
 * nothing else notices (`specs` skill, "The spec changes with the code").
 *
 * It reads each "Proved by" section of `docs/specs/*.md` and each "proved by"
 * or "proved in" clause of `SECURITY_MODEL.md`, skipping either when it is
 * absent. A quoted title is checked against the test file it is tied to: in
 * a spec's row, and in a security-model clause that opens with a file, the
 * backticked test file before it (`path`: "title", "title"); in any other
 * security-model clause, the one after it ("title" in `file`). A quoted
 * string tied to no test file is reported, never skipped: those places quote
 * test titles only. A title not found in its file passes when another test
 * file named in the same row or clause holds it, since prose sometimes cites
 * a file's title after naming a different file. A file named by its base
 * name alone is looked up among the test files in the working tree,
 * untracked ones included.
 *
 * A title may carry its describe blocks' titles before it, joined by spaces;
 * a whole describe title counts too, since a describe block proves its
 * tests. A parametrised title (`%s`, `$name`, `${value}`) is a pattern, so a
 * row may cite it as written or with a value filled in.
 *
 * Usage:
 *   node .agents/scripts/check-proofs.mts [--root <dir>]
 *   --root names the repository (default: the working directory). Exits 1 when
 *   a cited title or file is missing.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

/** A backticked path that names a test file. */
const TEST_FILE_PATTERN = /\.(?:test|spec)\.(?:ts|tsx|mts)$/;

/** One cited title, with the test file it is tied to and the others nearby. */
export type Citation = {
  /** Where the citation is, as `file:line`. */
  source: string;
  title: string;
  /**
   * The test file the title is tied to, as written, or `undefined` when
   * none is, which is reported: a quoted string there is a title or must
   * not be quoted.
   */
  file: string | undefined;
  /** Every test file named in the same row or clause, as written. */
  nearbyFiles: string[];
};

type Token =
  | { kind: "file"; value: string; end: number }
  | { kind: "title"; value: string; start: number; end: number };

/** The test file paths and quoted titles of one stretch of text, in order. */
function tokensOf(text: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /`([^`]+)`|"([^"]+)"/g;

  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    const end = start + match[0].length;
    const code = match[1];
    const quoted = match[2];

    if (code !== undefined && TEST_FILE_PATTERN.test(code)) {
      tokens.push({ kind: "file", value: code, end });
    }

    if (quoted !== undefined) {
      tokens.push({ kind: "title", value: quoted, start, end });
    }
  }

  return tokens;
}

/**
 * The citations of one row or clause. `order` says where a title's file
 * is: `before` it (`file`: "title") or `after` it ("title" in `file`).
 */
export function citationsOf({
  text,
  source,
  order,
}: {
  text: string;
  source: string;
  order: "before" | "after";
}): Citation[] {
  const tokens = tokensOf(text);
  const files = tokens
    .filter((token) => token.kind === "file")
    .map(({ value }) => value);
  const citations: Citation[] = [];

  tokens.forEach((token, index) => {
    if (token.kind !== "title") {
      return;
    }

    citations.push({
      source,
      title: token.value,
      file: tiedFile({ tokens, index, order }),
      nearbyFiles: files,
    });
  });

  return citations;
}

function tiedFile({
  tokens,
  index,
  order,
}: {
  tokens: Token[];
  index: number;
  order: "before" | "after";
}): string | undefined {
  const before = tokens
    .slice(0, index)
    .reverse()
    .find((token) => token.kind === "file");
  const after = tokens.slice(index + 1).find((token) => token.kind === "file");

  if (order === "before" && before !== undefined) {
    return before.value;
  }

  if (after !== undefined) {
    return after.value;
  }

  return before?.value;
}

/** Every row of every "Proved by" section of a spec file. */
export function specCitations({
  content,
  file,
}: {
  content: string;
  file: string;
}): Citation[] {
  const citations: Citation[] = [];
  let inSection = false;

  content.split("\n").forEach((line, index) => {
    if (line.startsWith("## ")) {
      inSection = /^## Proved by\s*$/i.test(line);
      return;
    }

    if (inSection && line.trim() !== "") {
      citations.push(
        ...citationsOf({
          text: line,
          source: `${file}:${index + 1}`,
          order: "before",
        })
      );
    }
  });

  return citations;
}

/**
 * Every "proved by" or "proved in" clause of the security model, up to the
 * end of its sentence. A clause that opens with a backticked test file is read as a
 * spec row (`file`: "title"; `file`: "title"); any other as "title" in
 * `file`.
 */
export function securityModelCitations({
  content,
  file,
}: {
  content: string;
  file: string;
}): Citation[] {
  const citations: Citation[] = [];

  content.split("\n").forEach((line, index) => {
    for (const match of line.matchAll(/proved (?:by|in)/gi)) {
      const rest = line.slice(match.index + match[0].length);
      const opensWithFile = TEST_FILE_OPENING.test(rest);

      citations.push(
        ...citationsOf({
          text: clauseOf(rest),
          source: `${file}:${index + 1}`,
          order: opensWithFile ? "before" : "after",
        })
      );
    }
  });

  return citations;
}

/** A clause that opens with a backticked test file, as a spec row does. */
const TEST_FILE_OPENING = /^\s*:?\s*`[^`]+\.(?:test|spec)\.(?:ts|tsx|mts)`/;

/** Abbreviations whose full stop ends no sentence. */
const ABBREVIATION_BEFORE = /\b(?:e\.g|i\.e|etc|vs|cf|approx)$/i;

/**
 * Whether the full stop at `index` ends a sentence: a space and a capital
 * letter follow it, and it closes no abbreviation such as "e.g.".
 */
function isSentenceEnd({
  text,
  index,
}: {
  text: string;
  index: number;
}): boolean {
  if (text[index] !== "." || text[index + 1] !== " ") {
    return false;
  }

  if (!/\p{Lu}/u.test(text[index + 2] ?? "")) {
    return false;
  }

  return !ABBREVIATION_BEFORE.test(text.slice(0, index));
}

/**
 * Text up to the first sentence end outside quotes and code, so every quoted
 * string of the clause is read: a semicolon or an abbreviation's full stop
 * does not end it.
 */
function clauseOf(text: string): string {
  let quote: string | undefined;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (quote !== undefined) {
      if (character === quote) {
        quote = undefined;
      }

      continue;
    }

    if (character === '"' || character === "`") {
      quote = character;
      continue;
    }

    if (isSentenceEnd({ text, index })) {
      return text.slice(0, index);
    }
  }

  return text;
}

/** What a JavaScript string literal's escapes stand for. */
function unescapeLiteral(literal: string): string {
  return literal.replace(/\\(.)/g, "$1");
}

/**
 * A regular expression source for a parenthesised argument list nested up to
 * `depth` levels, such as an `.each(...)` table that calls helpers.
 */
function balancedParentheses(depth: number): string {
  let inner = "[^()]*";

  for (let level = 0; level < depth; level += 1) {
    inner = String.raw`(?:[^()]|\(${inner}\))*`;
  }

  return String.raw`\(${inner}\)`;
}

/**
 * `source` with its line and block comments blanked out, keeping string and
 * template literals whole and every line break, so a commented-out test is
 * not taken for a test.
 */
export function withoutComments(source: string): string {
  let result = "";
  let quote: string | undefined;
  let index = 0;

  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];

    if (quote !== undefined) {
      result += character;

      if (character === "\\") {
        result += next ?? "";
        index += 2;
        continue;
      }

      if (character === quote) {
        quote = undefined;
      }

      index += 1;
      continue;
    }

    if (character === '"' || character === "'" || character === "`") {
      quote = character;
      result += character;
      index += 1;
      continue;
    }

    if (character === "/" && next === "/") {
      const lineEnd = source.indexOf("\n", index);
      const end = lineEnd === -1 ? source.length : lineEnd;

      index = end;
      continue;
    }

    if (character === "/" && next === "*") {
      const close = source.indexOf("*/", index + 2);
      const end = close === -1 ? source.length : close + 2;

      result += source.slice(index, end).replace(/[^\n]/g, " ");
      index = end;
      continue;
    }

    result += character;
    index += 1;
  }

  return result;
}

/**
 * The titles a test file gives its tests and describe blocks: the string
 * first argument of `describe`, `it`, `test` or a fixture-extended test
 * (`signedInTest`), each with any `.each(...)`, `.only`, `.skip` or
 * other modifier between the name and the call. A `test.step` title names a
 * step inside a test, not a test, so it is not collected.
 */
export function titlesOf(source: string): TitleSet {
  const pattern = new RegExp(
    String.raw`\b((?:describe|it|test|\w+Test)(?:\.(?!step\b)\w+)*)(?:${balancedParentheses(4)}|` +
      "`[^`]*`" +
      String.raw`)?\s*\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|` +
      "`((?:\\\\.|[^`\\\\])*)`" +
      String.raw`)\s*,`,
    "g"
  );
  const titles: TitleSet = { describes: [], tests: [] };

  for (const match of withoutComments(source).matchAll(pattern)) {
    const callee = match[1];
    const literal = match.slice(2).find((group) => group !== undefined);

    if (literal === undefined) {
      continue;
    }

    if (/(?:^|\.)describe\b/.test(callee)) {
      titles.describes.push(unescapeLiteral(literal));
      continue;
    }

    titles.tests.push(unescapeLiteral(literal));
  }

  return titles;
}

/** The titles of a test file's describe blocks and of its tests. */
export type TitleSet = { describes: string[]; tests: string[] };

/** Parametrised parts of a title: printf-style, `$name` and `${...}`. */
const PARAMETER_PATTERN = /%[sdifjoOc#%]|\$\{[^}]*\}|\$[A-Za-z_][\w.]*|\$\d+/g;

/**
 * A title as a regular expression source, each parameter matching
 * `parameter`: any text in a test's title, one word in a describe title,
 * so the repeated describe segments before a title never backtrack.
 */
function titleSource({
  title,
  parameter,
}: {
  title: string;
  parameter: string;
}): string {
  const parts = title.split(PARAMETER_PATTERN);

  return parts
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(parameter);
}

/**
 * Whether a title is nothing but parameters, such as `$route`, which would
 * match any text: allowed as a describe segment before a title, never as
 * the title a citation ends on.
 */
function isOnlyParameters(title: string): boolean {
  return title.replace(PARAMETER_PATTERN, "").trim() === "";
}

/**
 * Whether `cited` names a test among `titles`: one test title or a whole
 * describe title, after any number of describe titles joined by spaces. A
 * test or final describe title's parameters match any value or themselves; a
 * describe title's match one word each, and a describe title of parameters alone (`$route`) one or more words,
 * as its segment repeats. A final title of parameters alone never matches.
 * The describe segments are matched span by span over the cited words,
 * never as one repeated pattern, which backtracks exponentially on a near
 * miss.
 */
export function titleMatches({
  cited,
  titles,
}: {
  cited: string;
  titles: TitleSet;
}): boolean {
  // A describe block proves its tests, so a whole describe title ends a
  // citation as a test title does.
  const final = [...new Set([...titles.tests, ...titles.describes])]
    .filter((title) => !isOnlyParameters(title))
    .map((title) => titleSource({ title, parameter: ".+?" }))
    .join("|");

  if (final === "") {
    return false;
  }

  const finalPattern = new RegExp(`^(?:${final})$`);
  const leading = [...new Set(titles.describes)]
    .map((title) => titleSource({ title, parameter: String.raw`\S+` }))
    .join("|");
  const leadingPattern =
    leading === "" ? undefined : new RegExp(`^(?:${leading})$`);
  const words = cited.split(" ");
  // Which word positions the describe segments before the title can reach,
  // found one span at a time, so no pattern ever backtracks over the whole
  // cited title.
  const reachable = new Set([0]);

  for (let start = 0; start < words.length; start += 1) {
    if (!reachable.has(start)) {
      continue;
    }

    if (finalPattern.test(words.slice(start).join(" "))) {
      return true;
    }

    if (leadingPattern === undefined) {
      continue;
    }

    for (let end = start + 1; end < words.length; end += 1) {
      if (leadingPattern.test(words.slice(start, end).join(" "))) {
        reachable.add(end);
      }
    }
  }

  return false;
}

/**
 * Every test file in the working tree under `directory`: tracked ones and
 * untracked ones git does not ignore, since the gate runs before a new test
 * is committed. A tracked file deleted from the disk is left out.
 */
export function listTestFiles(directory: string): string[] {
  const result = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { cwd: directory, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );

  if (result.status !== 0) {
    throw new Error(`git ls-files failed: ${result.stderr}`);
  }

  const paths = result.stdout
    .split("\n")
    .filter((path) => TEST_FILE_PATTERN.test(path))
    .filter((path) => existsSync(join(directory, path)));

  return [...new Set(paths)];
}

/** Paths in the tree a cited file may mean: itself, or files of its base name. */
function resolveFile({
  root,
  file,
  testFiles,
}: {
  root: string;
  file: string;
  testFiles: string[];
}): string[] {
  if (existsSync(join(root, file))) {
    return [file];
  }

  return testFiles.filter((path) => basename(path) === basename(file));
}

/** Every stale citation, as a line naming where it is and what is missing. */
export function staleCitations({
  citations,
  titlesIn,
  resolve,
}: {
  citations: Citation[];
  titlesIn: (path: string) => TitleSet;
  resolve: (file: string) => string[];
}): string[] {
  const problems: string[] = [];

  for (const citation of citations) {
    if (citation.file === undefined) {
      problems.push(
        `${citation.source}: "${citation.title}" is tied to no test file`
      );
      continue;
    }

    const tied = resolve(citation.file);

    if (tied.length === 0) {
      problems.push(
        `${citation.source}: ${citation.file} does not exist (cited for "${citation.title}")`
      );
      continue;
    }

    const candidates = [
      ...tied,
      ...citation.nearbyFiles.flatMap((file) => resolve(file)),
    ];
    const found = candidates.some((path) =>
      titleMatches({ cited: citation.title, titles: titlesIn(path) })
    );

    if (!found) {
      problems.push(
        `${citation.source}: no test titled "${citation.title}" in ${citation.file}`
      );
    }
  }

  return problems;
}

/** Every citation in the repository's specs and security model. */
export function collectCitations(root: string): Citation[] {
  const citations: Citation[] = [];
  const specDirectory = join(root, "docs", "specs");

  if (existsSync(specDirectory)) {
    for (const name of readdirSync(specDirectory).sort()) {
      if (!name.endsWith(".md")) {
        continue;
      }

      const file = `docs/specs/${name}`;

      citations.push(
        ...specCitations({
          content: readFileSync(join(root, file), "utf8"),
          file,
        })
      );
    }
  }

  const securityModel = "SECURITY_MODEL.md";

  if (existsSync(join(root, securityModel))) {
    citations.push(
      ...securityModelCitations({
        content: readFileSync(join(root, securityModel), "utf8"),
        file: securityModel,
      })
    );
  }

  return citations;
}

function main(): void {
  const { values } = parseArgs({ options: { root: { type: "string" } } });
  const root = values.root ?? process.cwd();
  const citations = collectCitations(root);
  const testFiles = listTestFiles(root);
  const titleCache = new Map<string, TitleSet>();
  const problems = staleCitations({
    citations,
    resolve: (file) => resolveFile({ root, file, testFiles }),
    titlesIn: (path) => {
      const cached = titleCache.get(path);

      if (cached !== undefined) {
        return cached;
      }

      const titles = titlesOf(readFileSync(join(root, path), "utf8"));

      titleCache.set(path, titles);

      return titles;
    },
  });

  if (problems.length > 0) {
    console.error(
      `${problems.length} cited test title(s) name no test. Update each row to the test's current title (specs skill, "The spec changes with the code"):\n${problems.join("\n")}`
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Checked ${citations.length} cited test titles.`);
}

if (import.meta.main) {
  main();
}
