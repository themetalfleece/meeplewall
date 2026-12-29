#!/usr/bin/env node
/**
 * Compares a project's copy of the agents tree with the upstream skills
 * repository it was installed from, file by file. It answers two questions a
 * fork has to keep answering: what did this project change that upstream might
 * want, and what has upstream changed that this project has not taken.
 *
 * Two files in the agents directory hold the state:
 *
 * - `UPSTREAM.json`: where the tree came from and the commit it is level with.
 * - `UPSTREAM.lock.json`: the content hash of every upstream file at that
 *   commit, and of every local change at the time it was logged (`null` for a
 *   deleted file). With it `--check` needs no clone of the upstream, so it runs
 *   on any machine and in CI, and it notices a later edit to a logged file.
 *
 * The reason for each local change lives in `LOCAL.md`, which names the file's
 * path in backticks, as `path`, `.agents/path` or a directory ending in `/`.
 *
 * Usage:
 *   node .agents/scripts/tree-status.mts [--upstream <path>]
 *       what differs from upstream now, grouped by what to do about it
 *   node .agents/scripts/tree-status.mts --check
 *       exit 1 if a local change is not logged, or an update is unfinished
 *   node .agents/scripts/tree-status.mts --log
 *       after writing LOCAL.md: accept the local changes it names as logged
 *   node .agents/scripts/tree-status.mts --upstream <path> --record
 *       after an install: record the upstream's current commit
 *   --json prints the result as JSON, --root <dir> names the project.
 *
 * `--upstream` is a local clone of the skills repository. Its path is a fact
 * about one machine, so it is remembered in the project's local git config
 * (`agents.upstream`) and never in a tracked file. `tree-update.mts` brings a
 * project to a newer upstream.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { gitEnv, isRecord, loadProject } from "./agents-layout.mts";

export const UPSTREAM_FILE = "UPSTREAM.json";
export const LOCK_FILE = "UPSTREAM.lock.json";
export const LOCAL_LOG_FILE = "LOCAL.md";
/** What an update left to settle. It exists only while one is unfinished. */
export const UPDATE_FILE = "UPDATE.md";

/** Files that belong to the project's copy alone and are never compared. */
export const LOCAL_ONLY_FILES = [
  UPSTREAM_FILE,
  LOCK_FILE,
  LOCAL_LOG_FILE,
  UPDATE_FILE,
];

/** Directories about the skills repository itself, which a copy leaves out. */
const OPTIONAL_DIRECTORIES = ["docs", "evals"];

/** The label of the project's side in a merge conflict marker. */
export const PROJECT_LABEL = "this-project";

const GIT_CONFIG_KEY = "agents.upstream";

/** Where the tree came from and which upstream commit it last matched. */
export type UpstreamRecord = {
  /** The upstream repository, as a URL or a name a person recognises. */
  source: string;
  /** A clone of it, in a record written before the path moved to git config. */
  path?: string;
  /** The upstream commit this copy was last brought level with. */
  ref: string;
  /** The date of that sync, `YYYY-MM-DD`. */
  syncedAt: string;
};

/** The content hashes `--check` compares with. */
export type UpstreamLock = {
  /** Every upstream file at the recorded commit. */
  base: Record<string, string>;
  /** Every logged local change, `null` where the file was deleted. */
  logged: Record<string, string | null>;
};

export type FileState =
  | "same"
  | "added-here"
  | "changed-here"
  | "deleted-here"
  | "new-upstream"
  | "changed-upstream"
  | "removed-upstream"
  | "changed-both";

/** The states that mean this project did something upstream has not seen. */
export const LOCAL_STATES: FileState[] = [
  "added-here",
  "changed-here",
  "deleted-here",
  "changed-both",
];

/** One file's content hash in each version, absent where the file is. */
export type FileVersions = { base?: string; head?: string; local?: string };

/**
 * One file's state. `base` is upstream at the recorded ref, `head` upstream
 * now, `local` the project's copy. A change made on both sides that ends in
 * the same content is `same`: there is nothing left to do about it.
 */
export function fileState({ base, head, local }: FileVersions): FileState {
  if (local === head) return "same";

  const isChangedHere = local !== base;
  const isChangedUpstream = head !== base;

  if (isChangedHere && isChangedUpstream) return "changed-both";

  if (isChangedHere) {
    if (base === undefined) return "added-here";
    if (local === undefined) return "deleted-here";

    return "changed-here";
  }

  if (base === undefined) return "new-upstream";
  if (head === undefined) return "removed-upstream";

  return "changed-upstream";
}

/** Git's blob id for a file's bytes, so a local file compares with `ls-tree`. */
export function blobId(content: Buffer): string {
  return createHash("sha1")
    .update(`blob ${content.length}\0`)
    .update(content)
    .digest("hex");
}

/** Parses `git ls-tree -r <ref>` into a map from path to blob id. */
export function parseTreeListing(listing: string): Record<string, string> {
  const blobs: Record<string, string> = {};

  for (const line of listing.split("\n")) {
    const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);

    if (match) blobs[match[2]] = match[1];
  }

  return blobs;
}

/**
 * Whether a project's copy is expected to hold an upstream path. A dot file at
 * the root is the skills repository's own tooling, and `docs/` and `evals/`
 * count only where the copy carries them, as a git subtree does.
 */
export function isInstalled({
  path,
  local,
}: {
  path: string;
  local: Record<string, string>;
}): boolean {
  if (path.startsWith(".")) return false;

  const top = path.split("/")[0];

  if (!OPTIONAL_DIRECTORIES.includes(top)) return true;

  return Object.keys(local).some((file) => file.startsWith(`${top}/`));
}

/** Every compared path's state, sorted by path, leaving out what matches. */
export function compareTrees({
  base,
  head,
  local,
}: {
  base: Record<string, string>;
  head: Record<string, string>;
  local: Record<string, string>;
}): Array<{ path: string; state: FileState }> {
  const paths = new Set([
    ...Object.keys(base),
    ...Object.keys(head),
    ...Object.keys(local),
  ]);

  return [...paths]
    .filter(
      (path) => !LOCAL_ONLY_FILES.includes(path) && isInstalled({ path, local })
    )
    .toSorted((left, right) => left.localeCompare(right))
    .map((path) => ({
      path,
      state: fileState({
        base: base[path],
        head: head[path],
        local: local[path],
      }),
    }))
    .filter((entry) => entry.state !== "same");
}

/** Whether the log names a path, itself or by a directory above it. */
export function isNamedInLog({
  path,
  localLog,
}: {
  path: string;
  localLog: string;
}): boolean {
  const segments = path.split("/");
  const names = [
    path,
    ...segments
      .slice(0, -1)
      .map((_, index) => `${segments.slice(0, index + 1).join("/")}/`)
      // `skills/` alone would cover every skill there is.
      .filter((directory) => directory.split("/").length > 2),
  ];

  return names.some(
    (name) =>
      localLog.includes(`\`${name}\``) ||
      localLog.includes(`\`.agents/${name}\``)
  );
}

/** The local changes that the fork log does not name. */
export function unexplainedChanges({
  entries,
  localLog,
}: {
  entries: Array<{ path: string; state: FileState }>;
  localLog: string;
}): string[] {
  return entries
    .filter((entry) => LOCAL_STATES.includes(entry.state))
    .map((entry) => entry.path)
    .filter((path) => !isNamedInLog({ path, localLog }));
}

/** The local changes whose content is not the one that was logged. */
export function changedSinceLogged({
  entries,
  local,
  logged,
}: {
  entries: Array<{ path: string; state: FileState }>;
  local: Record<string, string>;
  logged: UpstreamLock["logged"];
}): string[] {
  return entries
    .map((entry) => entry.path)
    .filter((path) => logged[path] !== (local[path] ?? null));
}

const SECTIONS: Array<{ title: string; states: FileState[] }> = [
  {
    title: "Changed in both places. `tree-update.mts` merges these:",
    states: ["changed-both"],
  },
  {
    title: "Only here. Candidates to send upstream, or project-only by design:",
    states: ["added-here", "changed-here", "deleted-here"],
  },
  {
    title: "Only upstream. `tree-update.mts` takes these:",
    states: ["new-upstream", "changed-upstream", "removed-upstream"],
  },
];

/** The report a person reads: three groups, each a list of paths. */
export function formatStatus(
  entries: Array<{ path: string; state: FileState }>
): string {
  if (entries.length === 0) return "The tree matches upstream.\n";

  const width = Math.max(...entries.map((entry) => entry.state.length));
  const blocks = SECTIONS.map(({ title, states }) => {
    const lines = entries
      .filter((entry) => states.includes(entry.state))
      .map((entry) => `  ${entry.state.padEnd(width)}  ${entry.path}`);

    return lines.length === 0 ? "" : `${title}\n${lines.join("\n")}\n`;
  }).filter((block) => block !== "");

  return blocks.join("\n");
}

/** Reads and checks `UPSTREAM.json`, or `null` when it is absent or malformed. */
export function parseUpstreamRecord(text: string): UpstreamRecord | null {
  let value: unknown;

  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return null;
  }

  if (!isRecord(value)) return null;

  const { source, path, ref, syncedAt } = value;

  if (
    typeof source !== "string" ||
    typeof ref !== "string" ||
    typeof syncedAt !== "string"
  ) {
    return null;
  }

  return {
    source,
    path: typeof path === "string" ? path : undefined,
    ref,
    syncedAt,
  };
}

/** Reads and checks the lock, or `null` when it is absent or malformed. */
export function parseLock(text: string): UpstreamLock | null {
  try {
    const value = JSON.parse(text) as unknown;

    if (!isRecord(value) || !isRecord(value.base) || !isRecord(value.logged)) {
      return null;
    }

    return {
      base: value.base as UpstreamLock["base"],
      logged: value.logged as UpstreamLock["logged"],
    };
  } catch {
    return null;
  }
}

/** Runs git in a directory, or `null` when it fails. */
export function git(cwd: string, args: string[]): string | null {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: gitEnv(),
    maxBuffer: 256 * 1024 * 1024,
  });

  return result.status === 0 ? result.stdout : null;
}

/** The hash of every upstream file at a commit, or `null` without the commit. */
export function readUpstreamTree({
  upstream,
  ref,
}: {
  upstream: string;
  ref: string;
}): Record<string, string> | null {
  const listing = git(upstream, [
    "-c",
    "core.quotePath=false",
    "ls-tree",
    "-r",
    "--full-tree",
    ref,
  ]);

  if (listing === null) return null;

  return Object.fromEntries(
    Object.entries(parseTreeListing(listing)).filter(
      ([path]) => !path.startsWith(".")
    )
  );
}

/**
 * The hash of every file in the project's copy that git tracks or would add,
 * so ignored files (Emil's paid skills, `node_modules`) are never compared.
 */
export function readLocalTree(agentsDir: string): Record<string, string> {
  const listing = git(agentsDir, [
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
  ]);

  if (listing === null)
    throw new Error(`${agentsDir} is not in a git repository.`);

  const local: Record<string, string> = {};

  for (const path of listing.split("\0")) {
    const file = join(agentsDir, path);
    const stat = path && lstatSync(file, { throwIfNoEntry: false });

    if (!stat || stat.isDirectory()) continue;

    local[path] = blobId(
      stat.isSymbolicLink()
        ? Buffer.from(readlinkSync(file))
        : readFileSync(file)
    );
  }

  return local;
}

/** Reads a file of the project's agents directory, or `null` without it. */
export function readAgentsFile({
  agentsDir,
  name,
}: {
  agentsDir: string;
  name: string;
}): string | null {
  const file = join(agentsDir, name);

  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

/** An object with its keys in order, so a rewrite makes a small diff. */
function sorted<Value>(record: Record<string, Value>): Record<string, Value> {
  return Object.fromEntries(
    Object.entries(record).toSorted(([left], [right]) =>
      left < right ? -1 : 1
    )
  );
}

export function writeLock(agentsDir: string, lock: UpstreamLock): void {
  const text = JSON.stringify(
    { base: sorted(lock.base), logged: sorted(lock.logged) },
    null,
    2
  );

  writeFileSync(join(agentsDir, LOCK_FILE), `${text}\n`);
}

/**
 * Writes the recorded commit. The source is what the project recorded before,
 * else the clone's remote, else its directory name: never a path on a machine.
 */
export function writeUpstreamRecord({
  agentsDir,
  upstream,
  ref,
  record,
}: {
  agentsDir: string;
  upstream: string;
  ref: string;
  record: UpstreamRecord | null;
}): void {
  const known = [
    record?.source,
    git(upstream, ["remote", "get-url", "origin"])?.trim(),
  ].find((source) => source && !/^[/~]/.test(source));
  const next = {
    ref,
    source: known ?? basename(resolve(upstream)),
    syncedAt: new Date().toISOString().slice(0, 10),
  };

  writeFileSync(
    join(agentsDir, UPSTREAM_FILE),
    `${JSON.stringify(next, null, 2)}\n`
  );
  git(agentsDir, ["config", "--local", GIT_CONFIG_KEY, resolve(upstream)]);
}

/** Files that still hold a merge conflict marker from an update. */
export function conflictedFiles(agentsDir: string, paths: string[]): string[] {
  const marker = new RegExp(`^<{7} ${PROJECT_LABEL}$`, "m");

  return paths.filter((path) =>
    marker.test(readFileSync(join(agentsDir, path), "utf8"))
  );
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

function list(paths: string[]): string {
  return paths.map((path) => `  ${path}`).join("\n");
}

function main(): void {
  const { values } = parseArgs({
    options: {
      upstream: { type: "string" },
      root: { type: "string" },
      check: { type: "boolean" },
      log: { type: "boolean" },
      record: { type: "boolean" },
      json: { type: "boolean" },
    },
  });
  const { layout } = loadProject({
    root: values.root,
    scriptUrl: import.meta.url,
  });

  if (layout.mode === "standalone") {
    fail(
      "This is the skills repository itself. Run the project's own .agents/scripts/tree-status.mts, or name the project with --root."
    );
    return;
  }

  const { agentsDir } = layout;
  const record = parseUpstreamRecord(
    readAgentsFile({ agentsDir, name: UPSTREAM_FILE }) ?? ""
  );
  const lock = parseLock(readAgentsFile({ agentsDir, name: LOCK_FILE }) ?? "");
  const configured = git(agentsDir, ["config", "--get", GIT_CONFIG_KEY]);
  const upstream = [values.upstream, configured?.trim(), record?.path]
    .find((path) => path)
    ?.replace(/^~(?=\/)/, homedir());
  const local = readLocalTree(agentsDir);

  if (values.record) {
    const ref = upstream && git(upstream, ["rev-parse", "HEAD"])?.trim();
    const base = ref && readUpstreamTree({ upstream, ref });

    if (!upstream || !ref || !base) {
      fail("Pass --upstream <path to a clone of the skills repository>.");
      return;
    }

    writeUpstreamRecord({ agentsDir, upstream, ref, record });
    writeLock(agentsDir, { base, logged: lock?.logged ?? {} });
    console.log(`Recorded upstream ${ref} in ${UPSTREAM_FILE}.`);
    return;
  }

  if (record === null) {
    fail(
      `${UPSTREAM_FILE} is missing or malformed, so there is no commit to compare from. Run with --record once the tree matches upstream.`
    );
    return;
  }

  if (values.check || values.log) {
    const base =
      lock?.base ??
      (upstream ? readUpstreamTree({ upstream, ref: record.ref }) : null);

    if (!base || (values.check && lock === null)) {
      fail(
        `${LOCK_FILE} is missing or malformed. Run with --log on a machine that has a clone of the skills repository.`
      );
      return;
    }

    const entries = compareTrees({ base, head: base, local });
    const localLog = readAgentsFile({ agentsDir, name: LOCAL_LOG_FILE }) ?? "";
    const problems: string[] = [];
    const conflicted = conflictedFiles(
      agentsDir,
      Object.keys(local).filter((path) => existsSync(join(agentsDir, path)))
    );
    const unexplained = unexplainedChanges({ entries, localLog });

    if (existsSync(join(agentsDir, UPDATE_FILE))) {
      problems.push(
        `An update is unfinished. Settle every item in ${UPDATE_FILE}, then delete it.`
      );
    }

    if (conflicted.length > 0) {
      problems.push(`These files hold conflict markers:\n${list(conflicted)}`);
    }

    if (unexplained.length > 0) {
      problems.push(
        `${LOCAL_LOG_FILE} does not name these local changes. Add each with its reason and whether it should go upstream, then run with --log:\n${list(unexplained)}`
      );
    }

    if (values.check) {
      const stale = changedSinceLogged({
        entries,
        local,
        logged: lock?.logged ?? {},
      }).filter((path) => !unexplained.includes(path));

      if (stale.length > 0) {
        problems.push(
          `These local changes were edited after they were logged. Bring their ${LOCAL_LOG_FILE} entries up to date, then run with --log:\n${list(stale)}`
        );
      }
    }

    if (problems.length > 0) {
      fail(problems.join("\n\n"));
      return;
    }

    if (values.log) {
      writeLock(agentsDir, {
        base,
        logged: Object.fromEntries(
          entries.map(({ path }) => [path, local[path] ?? null])
        ),
      });
    }

    console.log(`${entries.length} local change(s), all logged.`);
    return;
  }

  const head = upstream ? readUpstreamTree({ upstream, ref: "HEAD" }) : null;
  const base = upstream
    ? readUpstreamTree({ upstream, ref: record.ref })
    : null;

  if (head === null || base === null) {
    fail(
      `No clone of the skills repository that holds commit ${record.ref}. Pass --upstream <path>, and fetch it if it is behind.`
    );
    return;
  }

  const entries = compareTrees({ base, head, local });

  process.stdout.write(
    values.json
      ? `${JSON.stringify(entries, null, 2)}\n`
      : formatStatus(entries)
  );
}

if (import.meta.main) main();
