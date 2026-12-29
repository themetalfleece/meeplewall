#!/usr/bin/env node
/**
 * Guards the agent documentation tree. Without these checks `AGENTS.md` grows
 * back into the always-loaded file the skills split apart, a skill index
 * silently drifts from the rules it claims to list, and a renamed skill leaves
 * every pointer to it dangling.
 *
 * Run via `pnpm validate`, or directly:
 *   node scripts/validate-agent-docs.mts [--root <dir>]
 *
 * It works in two layouts, told apart by where the skills are (see
 * `agents-layout.mts`, which also documents `agents.config.json`):
 *
 * - installed, in a project that carries this tree at `<repo>/.agents/`. Checks
 *   the skills, the root table of contents (less the skills the project marks
 *   unused), every `AGENTS.md` budget and
 *   `CLAUDE.md` link, the package catalogues, that every package under a
 *   catalogue root has one, and the lock.
 * - standalone, on the skills repo itself (`<repo>/skills/`). Checks the
 *   skills, every skill reference in every markdown file, and the lock. A root
 *   `AGENTS.md` is checked only if there is one.
 *
 * Nothing about a project is written in this file. Budgets, reserved skill
 * names, catalogued packages and the rest come from `agents.config.json`.
 *
 * The rule functions are pure and exported, so the co-located test can cover
 * their edge cases without a filesystem. Importing this file runs nothing; the
 * `import.meta.main` guard at the bottom is what starts the run.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import type { AgentsConfig, Layout } from "./agents-layout.mts";
import {
  DEFAULT_MIN_DESCRIPTION_LENGTH,
  findAgentsFiles,
  findFiles,
  gitEnv,
  isPaidSkill,
  isRecord,
  loadProject,
} from "./agents-layout.mts";

/** The frontmatter key a skill adapted from someone else's names its source with. */
export const UPSTREAM_KEY = "upstream";

/** Frontmatter keys, folded to single-line strings. */
export type Frontmatter = Record<string, string>;

/**
 * A sibling `CLAUDE.md`: its link target, `null` when the file is missing, and
 * `false` when it exists but is a regular file rather than a symlink.
 */
export type ClaudeLink = string | null | false;

/** The fields every `skill-lock.json` entry carries, as non-empty strings. */
export const SKILL_LOCK_STRING_FIELDS = [
  "forkedAt",
  "license",
  "source",
  "sourcePath",
  "sourceRef",
  "sourceRefRepo",
  "sourceUrl",
] as const;

// --------------------------------------------------------------------------
// Rules. Pure: they take plain data and return error strings.
// --------------------------------------------------------------------------

/**
 * Splits a leading `---` YAML block off a markdown file, folding indented
 * continuation lines into the key above them. Returns `null` when absent.
 */
export function readFrontmatter(markdown: string): Frontmatter | null {
  if (!markdown.startsWith("---\n")) return null;

  const end = markdown.indexOf("\n---", 4);
  if (end === -1) return null;

  const fields: Frontmatter = {};
  let currentKey: string | null = null;

  for (const line of markdown.slice(4, end).split("\n")) {
    const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);

    if (match) {
      currentKey = match[1];
      fields[currentKey] = match[2].trim();
      continue;
    }

    if (currentKey && /^\s+\S/.test(line)) {
      fields[currentKey] = `${fields[currentKey]} ${line.trim()}`.trim();
    }
  }

  return fields;
}

/** Strips a YAML block-scalar marker (`>-`, `|`) off a folded description. */
function plainDescription(value: string | undefined): string {
  return (value ?? "").replace(/^[>|][-+]?\s*/, "").trim();
}

/** Frontmatter is present, `name` matches the directory, `description` can route. */
export function checkSkillFrontmatter({
  skill,
  markdown,
  minDescriptionLength = DEFAULT_MIN_DESCRIPTION_LENGTH,
}: {
  skill: string;
  markdown: string;
  minDescriptionLength?: number;
}): string[] {
  const frontmatter = readFrontmatter(markdown);
  if (!frontmatter) return [`${skill}: SKILL.md has no frontmatter block.`];

  const errors: string[] = [];

  if (frontmatter.name !== skill) {
    errors.push(
      `${skill}: frontmatter name is "${frontmatter.name ?? "(missing)"}", expected "${skill}".`
    );
  }

  const description = plainDescription(frontmatter.description);
  if (description.length < minDescriptionLength) {
    errors.push(
      `${skill}: description is missing or too short to route on (${description.length} chars, need ${minDescriptionLength}+).`
    );
  }

  return errors;
}

/**
 * A skill here must not shadow one the agent runtime supplies under the same
 * name, or which of the two loads is up to the runtime.
 */
export function checkReservedName({
  skill,
  reservedSkillNames,
}: {
  skill: string;
  reservedSkillNames: string[];
}): string[] {
  if (!reservedSkillNames.includes(skill)) return [];

  return [
    `${skill}: collides with a runtime-supplied skill of the same name (reservedSkillNames).`,
  ];
}

/** A rule id: at least two lowercase words joined by hyphens. */
const RULE_ID_SOURCE = "[a-z0-9]+(?:-[a-z0-9]+)+";
const RULE_ID = new RegExp(`^${RULE_ID_SOURCE}$`);
const LISTED_RULE_ID = new RegExp(`^\\s*-\\s+\`(${RULE_ID_SOURCE})\``, "gm");

/** Rule ids an index lists, as `` - `<id>` `` lines. */
export function listedRuleIds(markdown: string): Set<string> {
  const ids = new Set<string>();

  for (const match of markdown.matchAll(LISTED_RULE_ID)) {
    ids.add(match[1]);
  }

  return ids;
}

/** An index and its `rules/` directory must agree in both directions. */
export function checkRuleIndex({
  skill,
  markdown,
  ruleFiles,
}: {
  skill: string;
  markdown: string;
  ruleFiles: string[];
}): string[] {
  if (ruleFiles.length === 0) return [];

  const listed = listedRuleIds(markdown);
  const errors: string[] = [];

  for (const file of ruleFiles) {
    if (!listed.has(file)) {
      errors.push(
        `${skill}: rules/${file}.md exists but SKILL.md does not list \`${file}\`.`
      );
    }
  }

  for (const id of listed) {
    if (!ruleFiles.includes(id)) {
      errors.push(
        `${skill}: SKILL.md lists \`${id}\` but rules/${id}.md does not exist.`
      );
    }
  }

  return errors;
}

/**
 * A rule file is named the way an index can list it and says what it is. An id
 * of one word reads as prose to `listedRuleIds`, so the index could never
 * match it.
 */
export function checkRuleFile({
  skill,
  id,
  markdown,
}: {
  skill: string;
  id: string;
  markdown: string;
}): string[] {
  const errors: string[] = [];

  if (!RULE_ID.test(id)) {
    errors.push(
      `${skill}: rules/${id}.md is not a rule id. Use at least two lowercase words joined by hyphens.`
    );
  }

  const frontmatter = readFrontmatter(markdown);

  if (!frontmatter) {
    errors.push(`${skill}: rules/${id}.md has no frontmatter block.`);
    return errors;
  }

  for (const field of ["title", "tags"]) {
    if (!frontmatter[field]) {
      errors.push(`${skill}: rules/${id}.md frontmatter has no "${field}".`);
    }
  }

  return errors;
}

/**
 * Skill directory names referenced anywhere in a markdown file. The path is
 * always spelt `.agents/skills/<name>/`, in the skills repo too, because that
 * is where a project installs it. A placeholder such as `<name>` is not a name.
 */
export function referencedSkills(markdown: string): Set<string> {
  const names = new Set<string>();

  for (const match of markdown.matchAll(/\.agents\/skills\/([a-z0-9-]+)\//g)) {
    names.add(match[1]);
  }

  return names;
}

/** Script file names referenced as `.agents/scripts/<name>` in a markdown file. */
export function referencedScripts(markdown: string): Set<string> {
  const names = new Set<string>();

  for (const match of markdown.matchAll(
    /\.agents\/scripts\/([A-Za-z0-9._-]+\.(?:mts|ts|sh))/g
  )) {
    names.add(match[1]);
  }

  return names;
}

/**
 * A script path that resolves to nothing. The docs tell an agent which command
 * to run, so a renamed or removed script leaves an instruction that fails only
 * when someone follows it.
 */
export function checkScriptReferences({
  file,
  markdown,
  scripts,
}: {
  file: string;
  markdown: string;
  scripts: string[];
}): string[] {
  return [...referencedScripts(markdown)]
    .filter((name) => !scripts.includes(name))
    .map(
      (name) =>
        `${file} references .agents/scripts/${name}, which does not exist.`
    );
}

/** The file extensions that mean plain JavaScript source. */
const JAVASCRIPT_SOURCE = /\.(?:js|mjs|cjs|jsx)$/;

/**
 * Every source file in the tree is TypeScript. Node runs `.mts` directly, so a
 * JavaScript script or config is unchecked for no gain.
 */
export function checkNoJavaScript(files: string[]): string[] {
  return files
    .filter((file) => JAVASCRIPT_SOURCE.test(file))
    .map(
      (file) =>
        `${file} is JavaScript. Every script and config in the tree is TypeScript (.ts or .mts).`
    );
}

/**
 * Every skill the project uses reaches the table of contents, so a reader with
 * no skill listing still learns it exists. A skill named in `unusedSkills` is
 * exempt, and referencing it there is an error: the file is the project's
 * selection, so a skill cannot be both listed and unused. Dangling references
 * are not this rule's job: `checkSkillReferences` covers those across the
 * whole tree.
 */
export function checkTableOfContents({
  markdown,
  skills,
  file = "AGENTS.md",
  unusedSkills = [],
}: {
  markdown: string;
  skills: string[];
  file?: string;
  unusedSkills?: string[];
}): string[] {
  const referenced = referencedSkills(markdown);
  const errors = skills
    .filter((skill) => !referenced.has(skill) && !unusedSkills.includes(skill))
    .map((skill) => `${file} does not reference .agents/skills/${skill}/.`);

  for (const skill of unusedSkills) {
    if (!skills.includes(skill)) {
      errors.push(`unusedSkills names ${skill}, which is not a skill.`);
      continue;
    }

    if (referenced.has(skill)) {
      errors.push(
        `${file} references .agents/skills/${skill}/, which unusedSkills says this project does not use. Remove one of the two.`
      );
    }
  }

  return errors;
}

/**
 * A skill path that resolves to nothing, in any file that points at one. Skills
 * cross-reference each other heavily, so checking only the root table would let
 * a rename leave every other pointer dangling with a green gate.
 */
export function checkSkillReferences({
  file,
  markdown,
  skills,
}: {
  file: string;
  markdown: string;
  skills: string[];
}): string[] {
  const errors: string[] = [];

  for (const name of referencedSkills(markdown)) {
    // A paid skill is there only for the person who installed it.
    if (isPaidSkill(name)) continue;

    if (!skills.includes(name)) {
      errors.push(
        `${file} references .agents/skills/${name}/, which does not exist.`
      );
    }
  }

  return errors;
}

/**
 * Names the bullets of a skill's `heading` section (`Catalogue` by default)
 * open with, a trailing slash dropped: `` - `http`, `retry`: ... `` yields
 * `http` and `retry`. The section runs to the next heading at its own level or
 * above, so a nested heading stays inside it. `null` when
 * there is no such section.
 */
export function catalogueEntries({
  markdown,
  heading = "Catalogue",
}: {
  markdown: string;
  heading?: string;
}): Set<string> | null {
  const entries = new Set<string>();
  let sectionLevel: number | null = null;
  let found = false;

  for (const line of markdown.split("\n")) {
    const headingLine = /^(#+)\s+(.*)$/.exec(line);

    if (headingLine) {
      const level = headingLine[1].length;

      if (headingLine[2].trim() === heading) {
        sectionLevel = level;
        found = true;
      } else if (sectionLevel !== null && level <= sectionLevel) {
        sectionLevel = null;
      }

      continue;
    }

    if (sectionLevel === null) continue;

    const bullet = /^- ((?:`[^`]+`(?:, )?)+):/.exec(line);
    if (!bullet) continue;

    for (const name of bullet[1].matchAll(/`([^`]+)`/g)) {
      entries.add(name[1].replace(/\/$/, ""));
    }
  }

  return found ? entries : null;
}

/**
 * A skill's catalogue against the package it lists, in both directions: every
 * subpath has an entry, and every entry still names a real export. The first
 * catches an addition or a rename's new name; the second catches a removal or
 * a rename's old name, which would otherwise send the next agent looking for
 * something that is gone. `packageName` is the name in the package's manifest,
 * such as `@scope/core`.
 */
export function checkPackageCatalogue({
  packageName,
  skill,
  markdown,
  subpaths,
  heading = "Catalogue",
}: {
  packageName: string;
  skill: string;
  markdown: string;
  subpaths: string[];
  heading?: string;
}): string[] {
  const entries = catalogueEntries({ markdown, heading });

  if (entries === null) {
    return [`${skill} has no ${heading} section for ${packageName}.`];
  }

  const errors: string[] = [];
  const subpathNames = subpaths
    .map((subpath) => subpath.replace(/^\.\//, ""))
    .filter((name) => name !== ".");

  for (const name of subpathNames) {
    if (!entries.has(name)) {
      errors.push(
        `${skill} does not list ${packageName}/${name}; add an entry to its catalogue.`
      );
    }
  }

  const exported = new Set(subpathNames);

  for (const name of entries) {
    if (!exported.has(name)) {
      errors.push(
        `${skill} lists ${name}, which ${packageName} no longer exports; update or remove its catalogue entry.`
      );
    }
  }

  return errors;
}

/** A workspace package as the catalogue-root check sees it. */
export type WorkspacePackage = {
  /** The package directory, relative to the repo root. */
  directory: string;
  name: string;
  /** The keys of its `exports` map, such as `./http`. */
  subpaths: string[];
};

/** A package directory as written in config: no leading `./`, no trailing `/`. */
function normalisePackageDirectory(directory: string): string {
  return directory.replace(/^\.\//, "").replace(/\/+$/, "");
}

/**
 * Every package under a catalogue root that exports a subpath, other than
 * `./package.json`, is registered under `packageCatalogues`. `checkPackageCatalogue` checks only registered
 * packages, so without this a new package's exports reach no catalogue and the
 * next agent writes a second copy of a helper it could not find.
 */
export function checkCataloguedPackages({
  packages,
  catalogued,
}: {
  packages: WorkspacePackage[];
  catalogued: string[];
}): string[] {
  const registered = new Set(catalogued.map(normalisePackageDirectory));
  const errors: string[] = [];

  for (const workspacePackage of packages) {
    const hasSubpath = workspacePackage.subpaths.some(
      (subpath) => subpath.startsWith("./") && subpath !== "./package.json"
    );
    const directory = normalisePackageDirectory(workspacePackage.directory);

    if (!hasSubpath || registered.has(directory)) continue;

    errors.push(
      `${workspacePackage.name} (${directory}) exports subpaths that no catalogue lists; register it under packageCatalogues in agents.config.json and list its exports in the skill that owns it.`
    );
  }

  return errors;
}

/** Byte budget plus the sibling `CLAUDE.md` symlink. */
export function checkAgentsFile({
  path,
  sizeBytes,
  budgetBytes,
  claudeLink,
  requireClaudeLink = true,
}: {
  path: string;
  sizeBytes: number;
  budgetBytes: number;
  claudeLink: ClaudeLink;
  requireClaudeLink?: boolean;
}): string[] {
  const errors: string[] = [];

  if (sizeBytes > budgetBytes) {
    errors.push(
      `${path} is ${sizeBytes} B, over its ${budgetBytes} B budget. Move the long-form content into a skill.`
    );
  }

  if (!requireClaudeLink) return errors;

  if (claudeLink === null) {
    errors.push(`${path} has no sibling CLAUDE.md. Run \`pnpm agents:link\`.`);
    return errors;
  }

  if (claudeLink === false) {
    errors.push(
      `${path}: the sibling CLAUDE.md is a regular file. It must be a symlink to AGENTS.md so both readers see one file.`
    );
    return errors;
  }

  if (claudeLink !== "AGENTS.md") {
    errors.push(
      `${path}: the sibling CLAUDE.md points at ${claudeLink}, expected AGENTS.md.`
    );
  }

  return errors;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The lock has its shape, and agrees with the skills in both directions: every
 * entry names a skill that exists and records where it came from, so an upgrade
 * stays diffable, and with `upstreams` every skill that declares an upstream in
 * its frontmatter has an entry whose `source` is that value, and the reverse.
 *
 * The shape is `{ note, skills: { <name>: { changes[], forkedAt, license,
 * source, sourcePath, sourceRef, sourceRefRepo, sourceUrl } }, version }`.
 */
export function checkSkillLock({
  lock,
  skills,
  upstreams,
}: {
  lock: unknown;
  skills: string[];
  /** Each skill's `upstream` frontmatter value. Left out, the cross-check is skipped. */
  upstreams?: Record<string, string>;
}): string[] {
  if (!isRecord(lock)) return ["skill-lock.json must hold a JSON object."];

  const errors: string[] = [];

  if (!isNonEmptyString(lock.note)) {
    errors.push('skill-lock.json is missing "note".');
  }

  if (typeof lock.version !== "number") {
    errors.push('skill-lock.json is missing a numeric "version".');
  }

  if (!isRecord(lock.skills)) {
    errors.push('skill-lock.json is missing the "skills" object.');
    return errors;
  }

  for (const [name, entry] of Object.entries(lock.skills)) {
    if (!skills.includes(name)) {
      errors.push(
        `skill-lock.json has an entry for "${name}", which is not a skill.`
      );
      continue;
    }

    if (!isRecord(entry)) {
      errors.push(`skill-lock.json entry "${name}" must be an object.`);
      continue;
    }

    for (const field of SKILL_LOCK_STRING_FIELDS) {
      if (!isNonEmptyString(entry[field])) {
        errors.push(`skill-lock.json entry "${name}" is missing "${field}".`);
      }
    }

    if (
      isNonEmptyString(entry.forkedAt) &&
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.forkedAt)
    ) {
      errors.push(
        `skill-lock.json entry "${name}": "forkedAt" must be a YYYY-MM-DD date.`
      );
    }

    const declared = upstreams?.[name];

    if (upstreams !== undefined && declared !== entry.source) {
      errors.push(
        `${name}: skill-lock.json records source "${String(entry.source)}", so its frontmatter needs \`${UPSTREAM_KEY}: ${String(entry.source)}\` (found ${declared === undefined ? "none" : `"${declared}"`}).`
      );
    }

    const isChangeList =
      Array.isArray(entry.changes) &&
      entry.changes.length > 0 &&
      entry.changes.every(isNonEmptyString);

    if (!isChangeList) {
      errors.push(
        `skill-lock.json entry "${name}" needs "changes": what was changed from the source, one string each.`
      );
    }
  }

  for (const name of Object.keys(upstreams ?? {})) {
    if (!(name in lock.skills)) {
      errors.push(
        `${name}: declares "${UPSTREAM_KEY}" in its frontmatter but has no skill-lock.json entry.`
      );
    }
  }

  return errors;
}

/**
 * One error per paid skill git tracks. They are licensed to one person, and the
 * ignore rule does not stop a forced add. `tracked` is `git ls-files` output.
 */
export function checkPaidSkillsUntracked(tracked: string[]): string[] {
  const names = tracked.flatMap((path) => {
    const match = /(?:^|\/)skills\/([^/]+)(?:\/|$)/.exec(path);

    return match && isPaidSkill(match[1]) ? [match[1]] : [];
  });

  return [...new Set(names)].map(
    (name) =>
      `skills/${name}/ is a paid skill and is tracked by git. Run git rm -r --cached on it: each person installs their own copy with emil-skills.mts.`
  );
}

// --------------------------------------------------------------------------
// Filesystem. Reads the tree and feeds the rules above.
// --------------------------------------------------------------------------

/** Every directory under the skills directory is a skill named for its directory, the paid ones aside. */
function listSkills(skillsDir: string): string[] {
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !isPaidSkill(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** What git tracks under a directory, repo-relative. Empty outside a repository. */
function listTrackedFiles(dir: string): string[] {
  const result = spawnSync(
    "git",
    ["-C", dir, "ls-files", "-z", "--full-name", "."],
    { encoding: "utf8", env: gitEnv(), maxBuffer: 64 * 1024 * 1024 }
  );

  return result.status === 0 ? result.stdout.split("\0").filter(Boolean) : [];
}

/** Rule ids a skill ships, derived from `rules/*.md`. Empty when it has none. */
function listRuleFiles(skillDir: string): string[] {
  const rulesDir = join(skillDir, "rules");
  if (!existsSync(rulesDir)) return [];

  return readdirSync(rulesDir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.replace(/\.md$/, ""))
    .sort();
}

/**
 * Every markdown file that can carry a skill reference: the `AGENTS.md` set,
 * the whole agents tree (where the skills and the per-tool wrappers cross-reference
 * each other) and the configured `docRoots`. Standalone, the
 * agents tree is the repo, so that is every markdown file.
 */
function listDocFiles({
  layout,
  config,
  agentsFiles,
}: {
  layout: Layout;
  config: AgentsConfig;
  agentsFiles: string[];
}): string[] {
  const isMarkdown = (name: string) => name.endsWith(".md");
  const { ignoreDirs } = config;

  const roots = [
    layout.agentsDir,
    ...config.docRoots.map((root) => join(layout.repoRoot, root)),
  ];
  const files = [
    ...agentsFiles,
    ...roots.flatMap((root) =>
      findFiles({ root, ignoreDirs, matches: isMarkdown })
    ),
  ];

  return [...new Set(files)];
}

/**
 * The packages directly under `root`, each with its `exports` keys, and one
 * error per `package.json` that is not valid JSON. A root that does not exist
 * holds none.
 */
function listWorkspacePackages({
  repoRoot,
  root,
}: {
  repoRoot: string;
  root: string;
}): { packages: WorkspacePackage[]; errors: string[] } {
  const rootDir = join(repoRoot, root);
  const packages: WorkspacePackage[] = [];
  const errors: string[] = [];

  if (!existsSync(rootDir)) return { packages, errors };

  const directories = readdirSync(rootDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(rootDir, entry.name))
    .filter((directory) => existsSync(join(directory, "package.json")))
    .sort();

  for (const directory of directories) {
    const relativeDirectory = relative(repoRoot, directory);
    let manifest: unknown;

    try {
      manifest = JSON.parse(
        readFileSync(join(directory, "package.json"), "utf8")
      );
    } catch {
      errors.push(`${relativeDirectory}/package.json is not valid JSON.`);
      continue;
    }

    const name =
      isRecord(manifest) && typeof manifest.name === "string"
        ? manifest.name
        : relativeDirectory;
    const subpaths =
      isRecord(manifest) && isRecord(manifest.exports)
        ? Object.keys(manifest.exports)
        : [];

    packages.push({ directory: relativeDirectory, name, subpaths });
  }

  return { packages, errors };
}

/** Link target of a sibling `CLAUDE.md`: `null` if missing, `false` if a real file. */
function readClaudeLink(agentsPath: string): ClaudeLink {
  const claudePath = join(dirname(agentsPath), "CLAUDE.md");

  let isSymbolicLink: boolean;
  try {
    isSymbolicLink = lstatSync(claudePath).isSymbolicLink();
  } catch {
    return null;
  }

  if (!isSymbolicLink) return false;

  return readlinkSync(claudePath);
}

/** Every error in the tree, with the counts the success line reports. */
export function validateTree({
  layout,
  config,
}: {
  layout: Layout;
  config: AgentsConfig;
}): {
  errors: string[];
  skills: string[];
  agentsFiles: string[];
  docFiles: string[];
} {
  const skillsDir = join(layout.agentsDir, "skills");
  const fromRoot = (path: string) => relative(layout.repoRoot, path);
  const skills = listSkills(skillsDir);
  const errors: string[] = [];
  const upstreams: Record<string, string> = {};

  for (const skill of skills) {
    errors.push(
      ...checkReservedName({
        skill,
        reservedSkillNames: config.reservedSkillNames,
      })
    );

    const skillDir = join(skillsDir, skill);
    const skillFile = join(skillDir, "SKILL.md");

    if (!existsSync(skillFile)) {
      errors.push(`${skill}: no SKILL.md.`);
      continue;
    }

    const markdown = readFileSync(skillFile, "utf8");
    const ruleFiles = listRuleFiles(skillDir);

    const upstream = readFrontmatter(markdown)?.[UPSTREAM_KEY];
    if (upstream) upstreams[skill] = upstream;

    errors.push(
      ...checkSkillFrontmatter({
        skill,
        markdown,
        minDescriptionLength: config.minDescriptionLength,
      })
    );
    errors.push(...checkRuleIndex({ skill, markdown, ruleFiles }));

    for (const id of ruleFiles) {
      errors.push(
        ...checkRuleFile({
          skill,
          id,
          markdown: readFileSync(join(skillDir, "rules", `${id}.md`), "utf8"),
        })
      );
    }
  }

  if (config.tableOfContents !== null) {
    const tableOfContents = join(layout.repoRoot, config.tableOfContents);

    if (!existsSync(tableOfContents)) {
      errors.push(
        `${config.tableOfContents} does not exist, so no file lists the skills.`
      );
    } else {
      errors.push(
        ...checkTableOfContents({
          markdown: readFileSync(tableOfContents, "utf8"),
          skills,
          file: config.tableOfContents,
          unusedSkills: config.unusedSkills,
        })
      );
    }
  }

  const agentsFiles = findAgentsFiles({
    layout,
    ignoreDirs: config.ignoreDirs,
  });
  const docFiles = listDocFiles({ layout, config, agentsFiles });

  const scriptsDir = join(layout.agentsDir, "scripts");
  const scripts = existsSync(scriptsDir) ? readdirSync(scriptsDir) : [];

  for (const file of docFiles) {
    const markdown = readFileSync(file, "utf8");

    errors.push(
      ...checkSkillReferences({ file: fromRoot(file), markdown, skills })
    );
    errors.push(
      ...checkScriptReferences({ file: fromRoot(file), markdown, scripts })
    );
  }

  errors.push(
    ...checkPaidSkillsUntracked(listTrackedFiles(skillsDir)),
    ...checkNoJavaScript(
      findFiles({
        root: layout.agentsDir,
        ignoreDirs: [...config.ignoreDirs, "evals"],
        matches: () => true,
      }).map(fromRoot)
    )
  );

  const rootAgents = join(layout.repoRoot, "AGENTS.md");

  for (const path of agentsFiles) {
    errors.push(
      ...checkAgentsFile({
        path: fromRoot(path),
        sizeBytes: readFileSync(path).byteLength,
        budgetBytes:
          path === rootAgents
            ? config.budgets.rootBytes
            : config.budgets.nestedBytes,
        claudeLink: readClaudeLink(path),
        requireClaudeLink: config.claudeLinks,
      })
    );
  }

  for (const catalogue of config.packageCatalogues) {
    const manifestFile = join(
      layout.repoRoot,
      catalogue.package,
      "package.json"
    );
    const skillFile = join(skillsDir, catalogue.skill, "SKILL.md");

    if (!existsSync(manifestFile)) {
      errors.push(
        `packageCatalogues names ${catalogue.package}, which has no package.json.`
      );
      continue;
    }

    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as {
      name?: string;
      exports?: Record<string, unknown>;
    };
    const packageName = manifest.name ?? catalogue.package;

    if (!existsSync(skillFile)) {
      errors.push(
        `${catalogue.skill} catalogues ${packageName} but has no SKILL.md.`
      );
      continue;
    }

    errors.push(
      ...checkPackageCatalogue({
        packageName,
        skill: catalogue.skill,
        markdown: readFileSync(skillFile, "utf8"),
        subpaths: Object.keys(manifest.exports ?? {}),
        heading: catalogue.heading,
      })
    );
  }

  const workspaceListings = config.catalogueRoots.map((root) =>
    listWorkspacePackages({ repoRoot: layout.repoRoot, root })
  );

  errors.push(
    ...workspaceListings.flatMap((listing) => listing.errors),
    ...checkCataloguedPackages({
      packages: workspaceListings.flatMap((listing) => listing.packages),
      catalogued: config.packageCatalogues.map(
        (catalogue) => catalogue.package
      ),
    })
  );

  const lockFile = join(layout.agentsDir, "skill-lock.json");

  if (!existsSync(lockFile)) {
    errors.push(`${fromRoot(lockFile)} does not exist.`);
  } else {
    errors.push(
      ...checkSkillLock({
        lock: JSON.parse(readFileSync(lockFile, "utf8")) as unknown,
        skills,
        upstreams,
      })
    );
  }

  return { errors, skills, agentsFiles, docFiles };
}

function main(): void {
  const { values } = parseArgs({ options: { root: { type: "string" } } });
  const { layout, config } = loadProject({
    root: values.root,
    scriptUrl: import.meta.url,
  });
  const { errors, skills, agentsFiles, docFiles } = validateTree({
    layout,
    config,
  });

  if (errors.length > 0) {
    console.error(
      `agent docs validation failed with ${errors.length} error(s):\n`
    );
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(
    `agent docs OK (${layout.mode}): ${skills.length} skills, ${agentsFiles.length} AGENTS.md files, ${docFiles.length} files checked for skill references.`
  );
}

if (import.meta.main) main();
