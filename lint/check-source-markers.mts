#!/usr/bin/env node
/**
 * Fails on two things no linter rule here can see, because they live in
 * comments and prose as much as in code: work markers (`TODO`, `FIXME`, `XXX`,
 * `HACK`) and issue-tracker keys (`ABC-123`).
 *
 * A marker in the tree is work nothing tracks, and it ages into a lie. An
 * issue key points at a process the code outlives. Biome's plugins match
 * syntax nodes and never see a comment, so this script reads the text.
 *
 * It checks every file git knows about or would add, outside the agents tree
 * and the lockfile. Markers are matched as whole upper-case words. Issue keys
 * are matched only for the prefixes given, since the bare shape (`UTF-8`,
 * `SHA-256`, `ISO-8601`) is too common to ban.
 *
 * Usage:
 *   node lint/check-source-markers.mts [--issue-prefix ABC]...
 *   --root <dir> names the repository. Exits 1 when anything is found.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

/** File extensions whose text is checked. */
const CHECKED_EXTENSIONS =
  /\.(?:ts|tsx|mts|cts|css|md|mdx|json|jsonc|json5|yml|yaml|sh|grit)$/;

/** Paths that are never checked: the tree that states these rules, this check, and locks. */
const IGNORED_PATHS =
  /^(?:\.agents\/|lint\/check-source-markers\.|pnpm-lock\.yaml$)/;

const MARKER = /\b(?:TODO|FIXME|XXX|HACK)\b/;

export type MarkerFinding = {
  file: string;
  line: number;
  kind: "marker" | "issue-key";
  text: string;
};

/** A pattern for the given prefixes, or `null` when there are none. */
export function issueKeyPattern(prefixes: string[]): RegExp | null {
  const safe = prefixes.filter((prefix) => /^[A-Z][A-Z0-9]*$/.test(prefix));

  return safe.length === 0
    ? null
    : new RegExp(`\\b(?:${safe.join("|")})-\\d+\\b`);
}

/** Every marker and issue key in one file's text. */
export function findMarkers({
  file,
  text,
  issueKeys,
}: {
  file: string;
  text: string;
  issueKeys: RegExp | null;
}): MarkerFinding[] {
  const findings: MarkerFinding[] = [];

  text.split("\n").forEach((content, index) => {
    const line = index + 1;
    const marker = MARKER.exec(content);

    if (marker) {
      findings.push({ file, line, kind: "marker", text: marker[0] });
    }

    const key = issueKeys?.exec(content);

    if (key) findings.push({ file, line, kind: "issue-key", text: key[0] });
  });

  return findings;
}

/** Whether a path is one this script reads. */
export function isChecked(path: string): boolean {
  return CHECKED_EXTENSIONS.test(path) && !IGNORED_PATHS.test(path);
}

const ADVICE = {
  marker:
    "Do the work, state the constraint as a fact about the code, or open an issue.",
  "issue-key":
    "State the constraint as a fact about the code. The tracker link belongs in the PR.",
};

/** One line per finding, with what to do about each kind. */
export function formatFindings(findings: MarkerFinding[]): string {
  return findings
    .map(
      (finding) =>
        `${finding.file}:${finding.line} ${finding.text}. ${ADVICE[finding.kind]}`
    )
    .join("\n");
}

function main(): void {
  const { values } = parseArgs({
    options: {
      root: { type: "string" },
      "issue-prefix": { type: "string", multiple: true },
    },
  });
  const root = values.root ?? process.cwd();
  const listing = spawnSync(
    "git",
    [
      "-C",
      root,
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );

  if (listing.status !== 0) {
    console.error(`${root} is not a git repository that can be read.`);
    process.exitCode = 1;
    return;
  }

  const issueKeys = issueKeyPattern(values["issue-prefix"] ?? []);
  const findings = listing.stdout
    .split("\0")
    .filter((path) => path !== "" && isChecked(path))
    .flatMap((file) => {
      let text: string;

      try {
        text = readFileSync(join(root, file), "utf8");
      } catch {
        // Listed by git but gone from disk: a deletion not yet staged.
        return [];
      }

      return findMarkers({ file, text, issueKeys });
    });

  if (findings.length === 0) return;

  console.error(formatFindings(findings));
  process.exitCode = 1;
}

if (import.meta.main) main();
