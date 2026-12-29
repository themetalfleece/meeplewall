#!/usr/bin/env node
/**
 * Brings a project's copy of the agents tree to a newer version of the skills
 * repository, keeping what the project changed. Run it from the skills
 * repository, so the newest updater does the work:
 *
 *   node <skills repo>/scripts/tree-update.mts --root <project> --dry-run
 *   node <skills repo>/scripts/tree-update.mts --root <project>
 *
 * It is a three-way merge by git, done in a temporary repository: the upstream
 * at the commit the project recorded, the project's copy, and the upstream now
 * (`--to <ref>` names another commit). Git follows renames, so an edit to a
 * skill that moved lands in its new place.
 *
 * The result is written to the project's working tree and never committed. The
 * agents directory must have no uncommitted change first, so undoing an update
 * is discarding it with git. What needs a decision goes to
 * `.agents/UPDATE.md`, and `tree-status.mts --check` fails while it exists:
 *
 * - a conflict, marked in the file;
 * - a file the project edited and upstream removed, which stays;
 * - a file the project deleted and upstream has changed since, which stays
 *   deleted, as do new files in a skill the project deleted;
 * - names of removed or added skills the project has to settle outside the
 *   tree, and the `UPGRADING.md` entries between the two versions.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gitEnv, loadProject } from "./agents-layout.mts";
import {
  compareTrees,
  git,
  isInstalled,
  isNamedInLog,
  LOCAL_LOG_FILE,
  LOCAL_ONLY_FILES,
  LOCK_FILE,
  PROJECT_LABEL,
  parseLock,
  parseUpstreamRecord,
  readAgentsFile,
  readLocalTree,
  readUpstreamTree,
  UPDATE_FILE,
  UPSTREAM_FILE,
  writeLock,
  writeUpstreamRecord,
} from "./tree-status.mts";

const UPSTREAM_LABEL = "upstream";
const UPGRADE_NOTES = "UPGRADING.md";

/** One thing git reported while merging: its kind and the paths it names. */
export type MergeMessage = { type: string; paths: string[] };

/**
 * Parses `git merge-tree --write-tree -z --messages`: the tree id, the
 * conflicted entries up to an empty field, then for each message a path count,
 * the paths, the type and the text.
 */
export function parseMergeOutput(output: string): {
  tree: string;
  messages: MergeMessage[];
} {
  const fields = output.split("\0");
  const messages: MergeMessage[] = [];
  let index = fields.indexOf("", 1) + 1;

  while (index > 0 && index < fields.length && /^\d+$/.test(fields[index])) {
    const count = Number(fields[index]);

    messages.push({
      paths: fields.slice(index + 1, index + 1 + count),
      type: fields[index + 1 + count],
    });
    index += count + 3;
  }

  return { tree: fields[0].trim(), messages };
}

/** The `## ` sections of the new upgrade notes that the old ones lack. */
export function newUpgradeNotes({
  before,
  after,
}: {
  before: string;
  after: string;
}): string {
  const sections = (text: string) =>
    text.split(/^(?=## )/m).filter((part) => part.startsWith("## "));
  const known = new Set(sections(before).map((part) => part.split("\n")[0]));

  return sections(after)
    .filter((part) => !known.has(part.split("\n")[0]))
    .map((part) => part.trim())
    .join("\n\n");
}

/** The skill a path belongs to, or `null` outside `skills/<name>/`. */
function skillOf(path: string): string | null {
  return /^skills\/([^/]+)\//.exec(path)?.[1] ?? null;
}

/** The names of the skills in a listing. */
function skillNames(files: Record<string, string>): Set<string> {
  return new Set(
    Object.keys(files)
      .map(skillOf)
      .filter((name) => name !== null)
  );
}

export type UpdatePlan = {
  /** Conflicted files, with markers in them. */
  conflicts: string[];
  /** Edited here, removed upstream. Kept. */
  removedUpstream: string[];
  /** Deleted here, changed or extended upstream. Kept deleted. */
  stayDeleted: string[];
  /** Local files whose content the merge moved to a path the log lacks. */
  unlogged: string[];
  addedSkills: string[];
  removedSkills: string[];
};

/**
 * Sorts a merge into what to settle. `local` is the project's copy before,
 * `merged` the merge result, and `base` and `head` the two upstream versions.
 */
export function planUpdate({
  base,
  head,
  local,
  merged,
  messages,
  localLog,
}: {
  base: Record<string, string>;
  head: Record<string, string>;
  local: Record<string, string>;
  merged: Record<string, string>;
  messages: MergeMessage[];
  localLog: string;
}): UpdatePlan {
  const localSkills = skillNames(local);
  const baseSkills = skillNames(base);
  const headSkills = skillNames(head);
  const isDeletedHere = (path: string): boolean => {
    if (local[path] !== undefined) return false;
    if (base[path] !== undefined) return true;

    const skill = skillOf(path);

    return skill !== null && baseSkills.has(skill) && !localSkills.has(skill);
  };
  const stayDeleted = Object.keys(merged).filter(
    (path) => isInstalled({ path, local }) && isDeletedHere(path)
  );
  const removedUpstream = Object.keys(merged).filter(
    (path) =>
      base[path] !== undefined &&
      head[path] === undefined &&
      local[path] !== undefined
  );
  const settled = new Set([...stayDeleted, ...removedUpstream]);
  const conflicts = new Set(
    messages
      .filter((message) => message.type.startsWith("CONFLICT"))
      .flatMap((message) => message.paths)
      .filter((path) => merged[path] !== undefined && !settled.has(path))
  );
  const unlogged = Object.keys(merged).filter(
    (path) =>
      isInstalled({ path, local }) &&
      !LOCAL_ONLY_FILES.includes(path) &&
      !settled.has(path) &&
      merged[path] !== head[path] &&
      !isNamedInLog({ path, localLog })
  );

  return {
    conflicts: [...conflicts].toSorted(),
    removedUpstream: removedUpstream.toSorted(),
    stayDeleted: stayDeleted.toSorted(),
    unlogged: unlogged.toSorted(),
    addedSkills: [...headSkills]
      .filter((name) => !baseSkills.has(name))
      .toSorted(),
    removedSkills: [...baseSkills]
      .filter((name) => !headSkills.has(name))
      .toSorted(),
  };
}

/** The checklist an update leaves behind, as Markdown. */
export function formatUpdate({
  plan,
  from,
  to,
  notes,
  mentions,
}: {
  plan: UpdatePlan;
  from: string;
  to: string;
  notes: string;
  mentions: Record<string, string[]>;
}): string {
  const items = (paths: string[]) =>
    paths.map((path) => `- [ ] \`${path}\``).join("\n");
  const sections = [
    `# Update in progress\n\nFrom upstream \`${from.slice(0, 7)}\` to \`${to.slice(0, 7)}\`. Settle each item, bring \`${LOCAL_LOG_FILE}\` up to date, delete this file, then run \`node .agents/scripts/tree-status.mts --log\`. The check fails until then.`,
  ];
  const add = ({ title, body }: { title: string; body: string }) => {
    if (body !== "") sections.push(`## ${title}\n\n${body}`);
  };

  add({
    title: "What changed upstream",
    body: notes.replaceAll(/^##/gm, "###"),
  });
  add({
    title: "Conflicts",
    body:
      plan.conflicts.length === 0
        ? ""
        : `Both sides changed the same lines, or upstream moved a place this project added to. Resolve the markers, keeping the project's reason where the log gives one.\n\n${items(plan.conflicts)}`,
  });
  add({
    title: "Edited here, removed upstream",
    body:
      plan.removedUpstream.length === 0
        ? ""
        : `Kept as they were. Move what still matters to the skill that replaced each one, then delete it, or keep it as the project's own.\n\n${items(plan.removedUpstream)}`,
  });
  add({
    title: "Deleted here, changed upstream",
    body:
      plan.stayDeleted.length === 0
        ? ""
        : `Still deleted. Confirm that the project does not need them.\n\n${items(plan.stayDeleted)}`,
  });
  add({
    title: "Local changes the log does not name",
    body:
      plan.unlogged.length === 0
        ? ""
        : `The project's edit is in each of these, often because its file moved. Name the path in \`${LOCAL_LOG_FILE}\`.\n\n${items(plan.unlogged)}`,
  });
  add({
    title: "New skills",
    body:
      plan.addedSkills.length === 0
        ? ""
        : `Add each to the root \`AGENTS.md\` index, or to \`unusedSkills\`.\n\n${items(plan.addedSkills)}`,
  });
  add({
    title: "Removed skills this project still names",
    body: Object.entries(mentions)
      .map(([name, files]) => `- [ ] \`${name}\`: ${files.join(", ")}`)
      .join("\n"),
  });

  return `${sections.join("\n\n")}\n`;
}

function run({
  cwd,
  args,
  input,
  env,
  okStatus = [0],
}: {
  cwd: string;
  args: string[];
  input?: string;
  env?: NodeJS.ProcessEnv;
  okStatus?: number[];
}): string {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...gitEnv(), ...env },
    input,
    maxBuffer: 256 * 1024 * 1024,
  });

  if (result.status === null || !okStatus.includes(result.status)) {
    throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  }

  return result.stdout;
}

/** Commits a tree without a hook, a signature or the user's identity. */
function commitTree({
  cwd,
  tree,
  parent,
}: {
  cwd: string;
  tree: string;
  parent: string;
}): string {
  const identity = { NAME: "tree-update", EMAIL: "tree-update@localhost" };
  const env = Object.fromEntries(
    ["AUTHOR", "COMMITTER"].flatMap((role) =>
      Object.entries(identity).map(([key, value]) => [
        `GIT_${role}_${key}`,
        value,
      ])
    )
  );

  return run({
    cwd,
    args: ["commit-tree", "--no-gpg-sign", tree, "-p", parent, "-m", "local"],
    env,
  }).trim();
}

/**
 * Builds the project's copy as a tree in the temporary repository: the base,
 * with every file the project holds in its place, and without the installed
 * files it deleted.
 */
function writeLocalTree({
  repo,
  agentsDir,
  baseRef,
  base,
  local,
}: {
  repo: string;
  agentsDir: string;
  baseRef: string;
  base: Record<string, string>;
  local: Record<string, string>;
}): string {
  const env = { GIT_INDEX_FILE: join(repo, "local.index") };
  const paths = Object.keys(local).filter(
    (path) => !LOCAL_ONLY_FILES.includes(path)
  );
  const deleted = Object.keys(base).filter(
    (path) => isInstalled({ path, local }) && local[path] === undefined
  );
  const inTree = ["--git-dir", repo, "--work-tree", agentsDir];

  run({ cwd: repo, args: ["read-tree", baseRef], env });
  run({
    cwd: agentsDir,
    args: [...inTree, "update-index", "-z", "--force-remove", "--stdin"],
    input: deleted.map((path) => `${path}\0`).join(""),
    env,
  });
  run({
    cwd: agentsDir,
    args: [...inTree, "update-index", "-z", "--add", "--replace", "--stdin"],
    input: paths.map((path) => `${path}\0`).join(""),
    env,
  });

  return run({ cwd: repo, args: ["write-tree"], env }).trim();
}

/** Writes the merge result over the project's files, and removes what it drops. */
function applyMerge({
  repo,
  agentsDir,
  tree,
  local,
  merged,
  skipped,
}: {
  repo: string;
  agentsDir: string;
  tree: string;
  local: Record<string, string>;
  merged: Record<string, string>;
  skipped: Set<string>;
}): { written: string[]; removed: string[] } {
  const written = Object.keys(merged).filter(
    (path) =>
      isInstalled({ path, local }) &&
      !skipped.has(path) &&
      merged[path] !== local[path]
  );
  const removed = Object.keys(local).filter(
    (path) => merged[path] === undefined && !LOCAL_ONLY_FILES.includes(path)
  );
  const inTheWay = written.filter(
    (path) => local[path] === undefined && existsSync(join(agentsDir, path))
  );

  if (inTheWay.length > 0) {
    throw new Error(
      `Upstream adds files that exist here and git ignores: ${inTheWay.join(", ")}`
    );
  }

  const env = { GIT_INDEX_FILE: join(repo, "merged.index") };

  run({ cwd: repo, args: ["read-tree", tree], env });

  // Removed first: a file may have become a directory of the same name.
  for (const path of removed) {
    rmSync(join(agentsDir, path));

    let directory = dirname(join(agentsDir, path));

    while (directory !== agentsDir && readdirSync(directory).length === 0) {
      rmdirSync(directory);
      directory = dirname(directory);
    }
  }

  run({
    cwd: agentsDir,
    args: [
      "--git-dir",
      repo,
      "--work-tree",
      agentsDir,
      "checkout-index",
      "-f",
      "-z",
      "--stdin",
    ],
    input: written.map((path) => `${path}\0`).join(""),
    env,
  });

  return { written, removed };
}

/**
 * The project's own files that still name each removed skill: those outside
 * the tree, and those it added to it. The rest of the tree is the merge's.
 */
function findMentions({
  repoRoot,
  skills,
  base,
}: {
  repoRoot: string;
  skills: string[];
  base: Record<string, string>;
}): Record<string, string[]> {
  const mentions: Record<string, string[]> = {};

  for (const skill of skills) {
    const listing = git(repoRoot, ["grep", "-lwF", "-z", "-e", skill]) ?? "";
    const files = listing.split("\0").filter((file) => {
      if (!file.startsWith(".agents/")) return file !== "";

      const path = file.slice(".agents/".length);

      return base[path] === undefined && !LOCAL_ONLY_FILES.includes(path);
    });

    if (files.length > 0) mentions[skill] = files;
  }

  return mentions;
}

function main(): void {
  const { values } = parseArgs({
    options: {
      root: { type: "string" },
      upstream: { type: "string" },
      to: { type: "string", default: "HEAD" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const { layout } = loadProject({
    root: values.root ?? process.cwd(),
    scriptUrl: import.meta.url,
  });

  if (layout.mode === "standalone") {
    throw new Error("Name the project to update with --root <project>.");
  }

  const { agentsDir, repoRoot } = layout;
  const upstream = resolve(
    values.upstream?.replace(/^~(?=\/)/, homedir()) ??
      join(dirname(fileURLToPath(import.meta.url)), "..")
  );
  const record = parseUpstreamRecord(
    readAgentsFile({ agentsDir, name: UPSTREAM_FILE }) ?? ""
  );

  if (record === null) {
    throw new Error(
      `.agents/${UPSTREAM_FILE} is missing or malformed, so there is no version to update from.`
    );
  }

  const status = git(agentsDir, [
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--",
    ".",
  ]);

  if (status === null) throw new Error(`${repoRoot} is not a git repository.`);

  if (status !== "" && !values["dry-run"]) {
    throw new Error(
      "The agents directory has uncommitted changes. Commit them first, so that undoing the update cannot lose them."
    );
  }

  const to = git(upstream, [
    "rev-parse",
    "--verify",
    `${values.to}^{commit}`,
  ])?.trim();
  const base = readUpstreamTree({ upstream, ref: record.ref });
  const head = to ? readUpstreamTree({ upstream, ref: to }) : null;

  if (!to || base === null || head === null) {
    throw new Error(
      `${upstream} does not hold ${base === null ? record.ref : values.to}. Name a clone of the skills repository with --upstream, and fetch it if it is behind.`
    );
  }

  if (to === record.ref) {
    console.log(`Already at ${to.slice(0, 7)}.`);
    return;
  }

  if (git(upstream, ["merge-base", "--is-ancestor", record.ref, to]) === null) {
    throw new Error(
      `${values.to} does not contain the recorded version ${record.ref.slice(0, 7)}, so this is not an update.`
    );
  }

  const local = readLocalTree(agentsDir);
  const localLog = readAgentsFile({ agentsDir, name: LOCAL_LOG_FILE }) ?? "";
  const repo = mkdtempSync(join(tmpdir(), "tree-update-"));

  try {
    run({
      cwd: repo,
      args: ["clone", "--quiet", "--bare", "--shared", upstream, "."],
    });

    const localTree = writeLocalTree({
      repo,
      agentsDir,
      baseRef: record.ref,
      base,
      local,
    });
    const ours = commitTree({ cwd: repo, tree: localTree, parent: record.ref });

    // The refs name the two sides in the conflict markers.
    run({
      cwd: repo,
      args: ["update-ref", `refs/heads/${PROJECT_LABEL}`, ours],
    });
    run({
      cwd: repo,
      args: ["update-ref", `refs/heads/${UPSTREAM_LABEL}`, to],
    });

    const { tree, messages } = parseMergeOutput(
      run({
        cwd: repo,
        args: [
          "-c",
          "merge.conflictStyle=zdiff3",
          "-c",
          "merge.renameLimit=0",
          "merge-tree",
          "--write-tree",
          "-z",
          "--messages",
          PROJECT_LABEL,
          UPSTREAM_LABEL,
        ],
        okStatus: [0, 1],
      })
    );
    const merged = readUpstreamTree({ upstream: repo, ref: tree }) ?? {};
    const plan = planUpdate({ base, head, local, merged, messages, localLog });
    const show = (ref: string) =>
      git(upstream, ["show", `${ref}:${UPGRADE_NOTES}`]) ?? "";
    const report = formatUpdate({
      plan,
      from: record.ref,
      to,
      notes: newUpgradeNotes({ before: show(record.ref), after: show(to) }),
      mentions: findMentions({
        repoRoot,
        skills: plan.removedSkills,
        base,
      }),
    });

    if (values["dry-run"]) {
      console.log(report);
      console.log("Nothing was written.");
      return;
    }

    const { written, removed } = applyMerge({
      repo,
      agentsDir,
      tree,
      local,
      merged,
      skipped: new Set(plan.stayDeleted),
    });
    const lock = parseLock(
      readAgentsFile({ agentsDir, name: LOCK_FILE }) ?? ""
    );
    const after = readLocalTree(agentsDir);
    const unsettled = new Set([
      ...plan.conflicts,
      ...plan.removedUpstream,
      ...plan.unlogged,
    ]);
    // A logged change that merged cleanly stays logged, with its new content.
    const logged = compareTrees({ base: head, head, local: after })
      .map((entry) => entry.path)
      .filter(
        (path) =>
          !unsettled.has(path) &&
          isNamedInLog({ path, localLog }) &&
          (lock === null || lock.logged[path] === (local[path] ?? null))
      );

    writeLock(agentsDir, {
      base: head,
      logged: Object.fromEntries(
        logged.map((path) => [path, after[path] ?? null])
      ),
    });
    writeUpstreamRecord({ agentsDir, upstream, ref: to, record });
    writeFileSync(join(agentsDir, UPDATE_FILE), report);

    console.log(
      `Updated to ${to.slice(0, 7)}: ${written.length} file(s) written, ${removed.length} removed, ${plan.conflicts.length} with conflicts. Nothing is committed. Settle what .agents/${UPDATE_FILE} lists.`
    );
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
