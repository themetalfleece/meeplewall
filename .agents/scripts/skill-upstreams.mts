#!/usr/bin/env node
/**
 * Reports, for every forked skill in `skill-lock.json`, whether its upstream
 * source has moved since the fork. A fork never tracks upstream by itself, so
 * this is how a maintenance pass finds the diffs worth reading.
 *
 * For each entry it asks GitHub, through the `gh` CLI, three things: whether
 * the repository is archived, whether `sourcePath` still exists on the default
 * branch, and whether the newest commit touching `sourcePath` is later than
 * `sourceRef`. It writes nothing and changes no skill.
 *
 * Exits 1 when an upstream could not be read, is archived or has lost its
 * source file, so a scheduled run notices a repository that moved or ended.
 * Drift alone exits 0: it is information, not a failure.
 *
 * Usage:
 *   node scripts/skill-upstreams.mts            a line per forked skill
 *   node scripts/skill-upstreams.mts --json     the same as JSON
 *   node scripts/skill-upstreams.mts --root <dir>
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { isRecord, resolveLayout } from "./agents-layout.mts";

/** The lock fields this report reads. The validator guarantees them. */
export type LockEntry = {
  source: string;
  sourcePath: string;
  sourceRef: string;
};

/** What GitHub said about one entry. `null` means the call failed. */
export type UpstreamFacts = {
  archived: boolean | null;
  pathExists: boolean | null;
  latestPathCommit: string | null;
  /** GitHub's compare status of `sourceRef...latestPathCommit`. */
  compareStatus: string | null;
};

export type UpstreamState =
  | "current"
  | "changed"
  | "path-gone"
  | "archived"
  | "unreadable";

export type UpstreamReport = {
  skill: string;
  state: UpstreamState;
  source: string;
  sourcePath: string;
  /** Where to read the upstream change, when there is one. */
  compareUrl?: string;
  /** The source path's own history, which a large comparison can leave out. */
  historyUrl?: string;
};

/**
 * One `gh api` call's outcome. `missing` is GitHub answering 404. `failed` is
 * everything else that went wrong (no `gh`, no auth, a rate limit, a network
 * error), which must never be read as "the file is gone".
 */
export type GitHubAnswer =
  | { state: "ok"; body: unknown }
  | { state: "missing" }
  | { state: "failed"; reason: string };

/** Runs `gh api <path>`, optionally reduced by a jq filter. */
export type GitHubReader = (request: {
  path: string;
  jq?: string;
}) => Promise<GitHubAnswer>;

/** The body of an answer that succeeded, otherwise `null`. */
function bodyOf(answer: GitHubAnswer): unknown {
  return answer.state === "ok" ? answer.body : null;
}

/**
 * One entry's state. The order is what a maintainer acts on first: a source
 * that cannot be read, then one that is archived, then a file that is gone,
 * then ordinary drift.
 */
export function upstreamState(facts: UpstreamFacts): UpstreamState {
  if (facts.archived === null || facts.pathExists === null) return "unreadable";
  if (facts.archived) return "archived";
  if (!facts.pathExists) return "path-gone";
  if (facts.latestPathCommit === null || facts.compareStatus === null) {
    return "unreadable";
  }

  // "ahead" and "diverged" both mean the path has a commit the fork never saw.
  const isCurrent =
    facts.compareStatus === "identical" || facts.compareStatus === "behind";

  return isCurrent ? "current" : "changed";
}

/** Asks GitHub about one entry. */
export async function readUpstreamFacts({
  entry,
  read,
}: {
  entry: LockEntry;
  read: GitHubReader;
}): Promise<UpstreamFacts> {
  const repository = bodyOf(await read({ path: `repos/${entry.source}` }));
  const archived =
    isRecord(repository) && typeof repository.archived === "boolean"
      ? repository.archived
      : null;

  if (archived === null) {
    return {
      archived,
      pathExists: null,
      latestPathCommit: null,
      compareStatus: null,
    };
  }

  const [commitsAnswer, contents] = await Promise.all([
    read({
      path: `repos/${entry.source}/commits?path=${encodeURIComponent(entry.sourcePath)}&per_page=1`,
    }),
    read({
      path: `repos/${entry.source}/contents/${entry.sourcePath.split("/").map(encodeURIComponent).join("/")}`,
      jq: 'if type == "array" then "directory" else .sha end',
    }),
  ]);
  const commits = bodyOf(commitsAnswer);
  const newest = Array.isArray(commits) ? commits[0] : undefined;
  const latestPathCommit =
    isRecord(newest) && typeof newest.sha === "string" ? newest.sha : null;

  // Only a 404 means the file is gone. A failed call is unknown.
  const pathExists =
    contents.state === "failed" ? null : contents.state === "ok";

  // The comparison lists every changed file and runs to megabytes, so only
  // its status is asked for.
  const comparison =
    latestPathCommit === null
      ? null
      : bodyOf(
          await read({
            path: `repos/${entry.source}/compare/${entry.sourceRef}...${latestPathCommit}`,
            jq: ".status",
          })
        );
  const compareStatus = typeof comparison === "string" ? comparison : null;

  return { archived, pathExists, latestPathCommit, compareStatus };
}

/** The forked skills in a parsed lock, skipping anything malformed. */
export function lockEntries(lock: unknown): Record<string, LockEntry> {
  if (!isRecord(lock) || !isRecord(lock.skills)) return {};

  const entries: Record<string, LockEntry> = {};

  for (const [skill, entry] of Object.entries(lock.skills)) {
    if (!isRecord(entry)) continue;

    const { source, sourcePath, sourceRef } = entry;

    if (
      typeof source === "string" &&
      typeof sourcePath === "string" &&
      typeof sourceRef === "string"
    ) {
      entries[skill] = { source, sourcePath, sourceRef };
    }
  }

  return entries;
}

/** How many skills are looked up at once: quick, and gentle on GitHub. */
const SKILLS_AT_ONCE = 8;

async function reportUpstream({
  skill,
  entry,
  read,
}: {
  skill: string;
  entry: LockEntry;
  read: GitHubReader;
}): Promise<UpstreamReport> {
  const facts = await readUpstreamFacts({ entry, read });
  const state = upstreamState(facts);
  const isChanged = state === "changed";

  return {
    skill,
    state,
    source: entry.source,
    sourcePath: entry.sourcePath,
    compareUrl: isChanged
      ? `https://github.com/${entry.source}/compare/${entry.sourceRef}...${facts.latestPathCommit}`
      : undefined,
    historyUrl: isChanged
      ? `https://github.com/${entry.source}/commits/${facts.latestPathCommit}/${entry.sourcePath}`
      : undefined,
  };
}

/** Every forked skill's report, in lock order. */
export async function reportUpstreams({
  lock,
  read,
}: {
  lock: unknown;
  read: GitHubReader;
}): Promise<UpstreamReport[]> {
  const entries = Object.entries(lockEntries(lock));
  const reports: UpstreamReport[] = [];
  let nextIndex = 0;

  async function work() {
    while (nextIndex < entries.length) {
      const index = nextIndex++;
      const [skill, entry] = entries[index];

      reports[index] = await reportUpstream({ skill, entry, read });
    }
  }

  await Promise.all(Array.from({ length: SKILLS_AT_ONCE }, work));

  return reports;
}

/** One line per skill, with the compare link under a changed one. */
export function formatReports(reports: UpstreamReport[]): string {
  if (reports.length === 0) return "No forked skills in skill-lock.json.\n";

  const width = Math.max(...reports.map((report) => report.skill.length));
  const lines = reports.flatMap((report) => {
    const line = `${report.skill.padEnd(width)}  ${report.state.padEnd(10)}  ${report.source}:${report.sourcePath}`;

    const links = [report.compareUrl, report.historyUrl].filter(
      (link) => link !== undefined
    );

    return [line, ...links.map((link) => `  ${link}`)];
  });

  return `${lines.join("\n")}\n`;
}

/** States that mean a maintainer has to act before the fork can be compared. */
const FAILING_STATES: UpstreamState[] = ["unreadable", "archived", "path-gone"];

/** The first failure reason seen, kept so the run can say why rows are unreadable. */
let firstFailure: string | undefined;

/** Runs `gh`. `error` is set when it could not start or exited non-zero. */
function runGh(
  args: string[]
): Promise<{ error: Error | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile("gh", args, { encoding: "utf8" }, (error, stdout, stderr) => {
      resolve({ error, stdout, stderr });
    });
  });
}

async function ghReader({
  path,
  jq,
}: {
  path: string;
  jq?: string;
}): Promise<GitHubAnswer> {
  const args = jq === undefined ? ["api", path] : ["api", path, "--jq", jq];
  const { error, stdout, stderr } = await runGh(args);

  if (error) {
    if (/HTTP 404/.test(stderr)) return { state: "missing" };

    const isNotInstalled = "code" in error && error.code === "ENOENT";
    const reason = isNotInstalled
      ? "the `gh` CLI is not installed or not on PATH"
      : stderr.trim().split("\n")[0] || error.message;

    firstFailure ??= reason;
    return { state: "failed", reason };
  }

  const text = stdout.trim();

  try {
    return { state: "ok", body: JSON.parse(text) as unknown };
  } catch {
    // A jq filter prints a bare string, which is not JSON.
    return { state: "ok", body: text };
  }
}

async function main() {
  const { values } = parseArgs({
    options: { json: { type: "boolean" }, root: { type: "string" } },
  });
  const layout = resolveLayout(values.root ?? process.cwd());

  if (layout === null) {
    console.error("No agents tree found from here.");
    process.exitCode = 1;
    return;
  }

  const lockFile = join(layout.agentsDir, "skill-lock.json");
  let lock: unknown;

  try {
    lock = JSON.parse(readFileSync(lockFile, "utf8")) as unknown;
  } catch (error) {
    console.error(
      `Cannot read ${lockFile}: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
    return;
  }

  const reports = await reportUpstreams({ lock, read: ghReader });

  process.stdout.write(
    values.json
      ? `${JSON.stringify(reports, null, 2)}\n`
      : formatReports(reports)
  );

  if (firstFailure !== undefined) {
    console.error(`Some upstreams could not be read: ${firstFailure}`);
  }

  if (reports.some((report) => FAILING_STATES.includes(report.state))) {
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
