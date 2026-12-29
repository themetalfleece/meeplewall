/**
 * Where the agents tree lives and which project values apply to it. Shared by
 * `validate-agent-docs.mts` and `link-agent-config.mts`, so both agree on what
 * a skill, a workspace `AGENTS.md` and a project setting are.
 *
 * Two layouts are supported:
 *
 * - `installed`: a project that carries the tree at `<repo>/.agents/`, with its
 *   `AGENTS.md` files in the repo. The scripts sit in `<repo>/scripts/` or in
 *   `<repo>/.agents/scripts/`.
 * - `standalone`: the skills repo itself, with `skills/`, `wrappers/` and
 *   `templates/` at the repo root.
 *
 * Project values come from an optional `agents.config.json` at the repo root.
 * An installed project never reads the one inside `.agents/`: that file came
 * with the tree and holds the skills repo's own values. Every key is optional:
 *
 * ```json
 * {
 *   "budgets": { "rootBytes": 6144, "nestedBytes": 3072 },
 *   "minDescriptionLength": 40,
 *   "reservedSkillNames": ["a-skill-the-agent-runtime-supplies"],
 *   "tableOfContents": "AGENTS.md",
 *   "unusedSkills": ["database", "ui-marketing"],
 *   "claudeLinks": true,
 *   "ignoreDirs": ["dist", "build", "out", "coverage"],
 *   "docRoots": ["docs"],
 *   "packageCatalogues": [
 *     { "package": "packages/core", "skill": "shared-libraries" },
 *     {
 *       "package": "packages/react",
 *       "skill": "shared-libraries",
 *       "heading": "React catalogue"
 *     }
 *   ],
 *   "links": {
 *     "mytool": [{ "link": ".mytool/rules.md", "target": "AGENTS.md" }]
 *   }
 * }
 * ```
 *
 * - `budgets`: the byte ceiling of the root `AGENTS.md` and of every other one.
 * - `minDescriptionLength`: the shortest skill description that passes.
 * - `reservedSkillNames`: names the agent runtime supplies itself, which a
 *   skill here must not shadow.
 * - `tableOfContents`: the file, relative to the repo root, that must reference
 *   every skill. `null` turns the check off. Defaults to `AGENTS.md` when
 *   installed and to `null` standalone.
 * - `unusedSkills`: skills in the tree that do not apply to this project. Each
 *   is exempt from the table of contents, and must not be referenced there, so
 *   the file lists exactly the skills the project reads. Defaults to `[]`.
 * - `claudeLinks`: whether every `AGENTS.md` needs a sibling `CLAUDE.md`
 *   symlink.
 * - `ignoreDirs`: directory names skipped while looking for `AGENTS.md` and
 *   markdown files, on top of `node_modules` and every dot directory.
 * - `docRoots`: directories outside the agents tree whose markdown is checked
 *   for skill references. Installed layout only; standalone checks every file.
 * - `packageCatalogues`: shared packages whose `exports` subpaths one skill
 *   must list under a heading (`Catalogue` by default), in both directions.
 * - `catalogueRoots`: directories whose every package with a subpath export
 *   must be registered under `packageCatalogues`, so no package's exports go
 *   unchecked. Defaults to `[]`, which turns the check off; a project with
 *   shared packages sets `["packages"]` or its own roots.
 * - `links`: extra symlinks for `link-agent-config.mts`, grouped by tool, as
 *   paths relative to the repo root.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CONFIG_FILE = "agents.config.json";

export type LayoutMode = "installed" | "standalone";

export type Layout = {
  mode: LayoutMode;
  /** The repository root: where the root `AGENTS.md` and `CLAUDE.md` live. */
  repoRoot: string;
  /** The directory holding `skills/`, `wrappers/`, `skill-lock.json`. */
  agentsDir: string;
};

/** A package whose exports one skill must list. */
export type PackageCatalogue = {
  /** The package directory, relative to the repo root. */
  package: string;
  skill: string;
  /**
   * The heading of the section that lists this package. Defaults to
   * `Catalogue`; a skill cataloguing two packages names the second one apart.
   */
  heading?: string;
};

/** A symlink at `link` pointing at `target`, both relative to the repo root. */
export type Link = { link: string; target: string };

export type AgentsConfig = {
  budgets: { rootBytes: number; nestedBytes: number };
  minDescriptionLength: number;
  reservedSkillNames: string[];
  tableOfContents: string | null;
  unusedSkills: string[];
  claudeLinks: boolean;
  ignoreDirs: string[];
  docRoots: string[];
  packageCatalogues: PackageCatalogue[];
  catalogueRoots: string[];
  links: Record<string, Link[]>;
};

/** A root file loads on every task, so it gets the larger share of a small budget. */
export const DEFAULT_ROOT_BUDGET_BYTES = 6 * 1024;
export const DEFAULT_NESTED_BUDGET_BYTES = 3 * 1024;

/** A description shorter than this cannot route a decision to load the skill. */
export const DEFAULT_MIN_DESCRIPTION_LENGTH = 40;

/** Build output a workspace may hold a copied `AGENTS.md` or markdown in. */
export const DEFAULT_IGNORE_DIRS = ["dist", "build", "out", "coverage"];

export function defaultConfig(mode: LayoutMode): AgentsConfig {
  return {
    budgets: {
      rootBytes: DEFAULT_ROOT_BUDGET_BYTES,
      nestedBytes: DEFAULT_NESTED_BUDGET_BYTES,
    },
    minDescriptionLength: DEFAULT_MIN_DESCRIPTION_LENGTH,
    reservedSkillNames: [],
    tableOfContents: mode === "installed" ? "AGENTS.md" : null,
    unusedSkills: [],
    claudeLinks: true,
    ignoreDirs: DEFAULT_IGNORE_DIRS,
    docRoots: [],
    packageCatalogues: [],
    catalogueRoots: [],
    links: {},
  };
}

/** Whether a parsed JSON value is an object, not an array or `null`. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === "string")
  );
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isLink(value: unknown): value is Link {
  return (
    isRecord(value) &&
    typeof value.link === "string" &&
    typeof value.target === "string"
  );
}

function isPackageCatalogues(value: unknown): value is PackageCatalogue[] {
  return Array.isArray(value) && value.every(isPackageCatalogue);
}

function isLinkMap(value: unknown): value is Record<string, Link[]> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (links) => Array.isArray(links) && links.every(isLink)
    )
  );
}

function isPackageCatalogue(value: unknown): value is PackageCatalogue {
  return (
    isRecord(value) &&
    typeof value.package === "string" &&
    typeof value.skill === "string" &&
    (value.heading === undefined || typeof value.heading === "string")
  );
}

/**
 * The config a parsed `agents.config.json` describes, over the defaults for the
 * layout. Throws on an unknown key or a value of the wrong shape, because a
 * misspelt key would otherwise switch a check off without a word.
 */
export function parseConfig({
  raw,
  mode,
}: {
  raw: unknown;
  mode: LayoutMode;
}): AgentsConfig {
  const config = defaultConfig(mode);

  if (!isRecord(raw)) {
    throw new Error(`${CONFIG_FILE} must hold a JSON object.`);
  }

  // A declaration, not an arrow: only a declared `never` function narrows the
  // value it was called to reject.
  function fail({ key, expected }: { key: string; expected: string }): never {
    throw new Error(`${CONFIG_FILE}: "${key}" must be ${expected}.`);
  }

  for (const [key, value] of Object.entries(raw)) {
    if (key === "$schema") continue;

    if (key === "budgets") {
      if (!isRecord(value)) fail({ key, expected: "an object" });

      for (const [field, bytes] of Object.entries(value)) {
        if (field !== "rootBytes" && field !== "nestedBytes") {
          throw new Error(`${CONFIG_FILE}: unknown key "budgets.${field}".`);
        }

        if (!isPositiveInteger(bytes)) {
          fail({ key: `budgets.${field}`, expected: "a positive integer" });
        }

        config.budgets[field] = bytes;
      }

      continue;
    }

    if (key === "minDescriptionLength") {
      if (!isPositiveInteger(value))
        fail({ key, expected: "a positive integer" });
      config.minDescriptionLength = value;
      continue;
    }

    if (
      key === "reservedSkillNames" ||
      key === "unusedSkills" ||
      key === "ignoreDirs" ||
      key === "docRoots" ||
      key === "catalogueRoots"
    ) {
      if (!isStringArray(value)) fail({ key, expected: "an array of strings" });
      config[key] = value;
      continue;
    }

    if (key === "tableOfContents") {
      if (value !== null && typeof value !== "string") {
        fail({ key, expected: "a path or null" });
      }

      config.tableOfContents = value;
      continue;
    }

    if (key === "claudeLinks") {
      if (typeof value !== "boolean") fail({ key, expected: "a boolean" });
      config.claudeLinks = value;
      continue;
    }

    if (key === "packageCatalogues") {
      if (!isPackageCatalogues(value)) {
        fail({ key, expected: "an array of { package, skill, heading? }" });
      }

      config.packageCatalogues = value;
      continue;
    }

    if (key === "links") {
      if (!isLinkMap(value)) {
        fail({ key, expected: "an object of tool name to [{ link, target }]" });
      }

      config.links = value;
      continue;
    }

    throw new Error(`${CONFIG_FILE}: unknown key "${key}".`);
  }

  return config;
}

/**
 * The layout around a starting directory: the directory the scripts folder
 * sits in, or one named with `--root`. `null` when it holds no skills tree.
 */
export function resolveLayout(start: string): Layout | null {
  if (basename(start) === ".agents" && existsSync(join(start, "skills"))) {
    return { mode: "installed", repoRoot: dirname(start), agentsDir: start };
  }

  if (existsSync(join(start, ".agents", "skills"))) {
    return {
      mode: "installed",
      repoRoot: start,
      agentsDir: join(start, ".agents"),
    };
  }

  if (existsSync(join(start, "skills"))) {
    return { mode: "standalone", repoRoot: start, agentsDir: start };
  }

  return null;
}

/**
 * The project's config: the repo root's file, else the defaults. The file
 * inside an installed agents tree is the skills repo's own, shipped with the
 * tree, so it is never read as the project's.
 */
export function loadConfig(layout: Layout): AgentsConfig {
  const path = join(layout.repoRoot, CONFIG_FILE);

  if (!existsSync(path)) return defaultConfig(layout.mode);

  return parseConfig({
    raw: JSON.parse(readFileSync(path, "utf8")) as unknown,
    mode: layout.mode,
  });
}

/**
 * The layout and config a script works on: the tree around `root` when given,
 * else around the directory its `scripts/` folder sits in. Throws when there
 * is no skills tree there.
 */
export function loadProject({
  root,
  scriptUrl,
}: {
  root: string | undefined;
  scriptUrl: string;
}): { layout: Layout; config: AgentsConfig } {
  const start = root
    ? resolve(root)
    : resolve(dirname(fileURLToPath(scriptUrl)), "..");
  const layout = resolveLayout(start);

  if (layout === null) {
    throw new Error(`${start} holds neither .agents/skills nor skills.`);
  }

  return { layout, config: loadConfig(layout) };
}

/**
 * The environment for a git command aimed at a directory of its own. Git gives
 * its hooks `GIT_DIR` and the like in a linked worktree, and those win over
 * `git -C`, so a script run from a hook would read the wrong repository.
 */
export function gitEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|PREFIX|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(
          name
        )
    )
  );
}

/**
 * Whether a skill directory holds one of Emil Kowalski's paid skills, which
 * `emil-skills.mts` installs per checkout. They are ignored by git and are not
 * part of the tree, so no check reads them. The tree's own `ui-emil` is not one.
 */
export function isPaidSkill(name: string): boolean {
  return /^emil-[a-z0-9-]+$/.test(name);
}

/**
 * Every file under `root` that `matches`, depth first, as absolute paths.
 * Skips `node_modules`, dot directories, `ignoreDirs` and the paid skills, and
 * does not follow symlinks, so a linked `CLAUDE.md` or `.claude/skills` is not
 * read twice.
 */
export function findFiles({
  root,
  ignoreDirs,
  matches,
}: {
  root: string;
  ignoreDirs: string[];
  matches: (name: string) => boolean;
}): string[] {
  const found: string[] = [];

  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).toSorted((a, b) =>
      a.name.localeCompare(b.name)
    );

    for (const entry of entries) {
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        const isSkipped =
          entry.name === "node_modules" ||
          entry.name.startsWith(".") ||
          ignoreDirs.includes(entry.name) ||
          (basename(dir) === "skills" && isPaidSkill(entry.name));

        if (!isSkipped) walk(full);
        continue;
      }

      if (entry.isFile() && matches(entry.name)) found.push(full);
    }
  };

  if (existsSync(root)) walk(root);

  return found;
}

/**
 * The `AGENTS.md` files that load as always-on context, root first. Installed,
 * that is the root file and every one in a workspace, wherever the workspaces
 * are: the walk finds them, so no directory names are assumed. Standalone, only
 * the root file counts, since the ones under `templates/` are content rather
 * than context for this repo.
 */
export function findAgentsFiles({
  layout,
  ignoreDirs,
}: {
  layout: Layout;
  ignoreDirs: string[];
}): string[] {
  const rootFile = join(layout.repoRoot, "AGENTS.md");

  if (layout.mode === "standalone") {
    return existsSync(rootFile) ? [rootFile] : [];
  }

  const all = findFiles({
    root: layout.repoRoot,
    ignoreDirs,
    matches: (name) => name === "AGENTS.md",
  });

  return [
    ...all.filter((path) => path === rootFile),
    ...all.filter((path) => path !== rootFile),
  ];
}
