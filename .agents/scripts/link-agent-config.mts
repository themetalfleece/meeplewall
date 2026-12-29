#!/usr/bin/env node
/**
 * Links the tool-specific config paths to the single source of truth in the
 * agents tree. Each tool reads a different path for the same content, so the
 * content lives once and every tool gets a symlink to it.
 *
 * The links, for a project that carries the tree at `.agents/`:
 *
 *   CLAUDE.md              -> AGENTS.md, beside every AGENTS.md in the repo
 *   .claude/skills         -> .agents/skills
 *   .claude/settings.json  -> .agents/wrappers/claude/settings.json
 *   .claude/agents/reviewer.md
 *                          -> .agents/wrappers/claude/agents/reviewer.md
 *   .claude/agents/<name>.md
 *                          -> .agents/wrappers/claude/agents/<name>.md,
 *                             for lens-reviewer, app-inspector and implementer
 *   .cursor/BUGBOT.md      -> .agents/wrappers/cursor/BUGBOT.md
 *
 * The reviewer subagents are linked as files, not as their directory, so a
 * project keeps its own subagents beside them in `.claude/agents/`.
 *
 * On the skills repo itself the same links point at `skills/` and `wrappers/`.
 * Workspaces are found by looking for `AGENTS.md` files, so no directory names
 * are assumed. A link whose target does not exist is left out. More links come
 * from `links` in `agents.config.json` (see `agents-layout.mts`).
 *
 * Usage:
 *   node scripts/link-agent-config.mts            link every tool, skip existing
 *   node scripts/link-agent-config.mts --check    report drift, write nothing
 *   node scripts/link-agent-config.mts --override replace existing links and
 *                                                 files, never a directory
 *   node scripts/link-agent-config.mts claude     limit to one tool
 *   node scripts/link-agent-config.mts --root <dir>
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import type { AgentsConfig, Layout, Link } from "./agents-layout.mts";
import { findAgentsFiles, loadProject } from "./agents-layout.mts";

export type LinkState = "ok" | "missing" | "not-a-symlink" | "wrong-target";
export type Inspection = { state: LinkState; wanted: string; actual?: string };

/**
 * The built-in links by tool, as paths relative to the repo root. A tool is
 * named by the key so `link-agent-config.mts claude` can filter. `agentsPath`
 * is the agents tree relative to the repo root: `.agents`, or empty on the
 * skills repo itself.
 */
export function toolLinks(agentsPath: string): Record<string, Link[]> {
  const inAgents = (path: string) => join(agentsPath, path);

  return {
    claude: [
      { link: ".claude/skills", target: inAgents("skills") },
      {
        link: ".claude/settings.json",
        target: inAgents("wrappers/claude/settings.json"),
      },
      {
        link: ".claude/agents/reviewer.md",
        target: inAgents("wrappers/claude/agents/reviewer.md"),
      },
      {
        link: ".claude/agents/lens-reviewer.md",
        target: inAgents("wrappers/claude/agents/lens-reviewer.md"),
      },
      {
        link: ".claude/agents/app-inspector.md",
        target: inAgents("wrappers/claude/agents/app-inspector.md"),
      },
      {
        link: ".claude/agents/implementer.md",
        target: inAgents("wrappers/claude/agents/implementer.md"),
      },
    ],
    cursor: [
      {
        link: ".cursor/BUGBOT.md",
        target: inAgents("wrappers/cursor/BUGBOT.md"),
      },
    ],
  };
}

/** A sibling `CLAUDE.md` for each `AGENTS.md`, given relative to the repo root. */
export function claudeMdLinks(agentsFiles: string[]): Link[] {
  return agentsFiles.map((target) => ({
    link: join(dirname(target), "CLAUDE.md"),
    target,
  }));
}

/**
 * Every tool's links: the built-in ones, the `CLAUDE.md` siblings under
 * `claude`, and the config's own, which may add to a tool or name a new one.
 */
export function linksByTool({
  agentsPath,
  agentsFiles,
  extraLinks,
}: {
  agentsPath: string;
  agentsFiles: string[];
  extraLinks: Record<string, Link[]>;
}): Record<string, Link[]> {
  const builtIn = toolLinks(agentsPath);
  const byTool: Record<string, Link[]> = {
    ...builtIn,
    claude: [...claudeMdLinks(agentsFiles), ...builtIn.claude],
  };

  for (const [tool, links] of Object.entries(extraLinks)) {
    byTool[tool] = [...(byTool[tool] ?? []), ...links];
  }

  return byTool;
}

/** What a link should point at, relative to the link's own directory. */
export function relativeTarget({ link, target }: Link): string {
  return relative(dirname(link), target);
}

/** Reads the current state of a link path: missing, a correct link, or drift. */
export function inspect({
  repoRoot,
  entry,
}: {
  repoRoot: string;
  entry: Link;
}): Inspection {
  const linkPath = join(repoRoot, entry.link);
  const wanted = relativeTarget(entry);

  let isSymbolicLink: boolean;
  try {
    isSymbolicLink = lstatSync(linkPath).isSymbolicLink();
  } catch {
    return { state: "missing", wanted };
  }

  if (!isSymbolicLink) return { state: "not-a-symlink", wanted };

  const actual = readlinkSync(linkPath);
  if (actual !== wanted) return { state: "wrong-target", wanted, actual };

  return { state: "ok", wanted };
}

export type LinkRun = {
  /** Links considered: those whose target exists. */
  total: number;
  created: string[];
  problems: string[];
};

/**
 * Brings every selected link in line, or with `check` only reports. An existing
 * path that is not the right link is a problem unless `override` is set, which
 * replaces it.
 */
export function syncLinks({
  layout,
  config,
  tools,
  check,
  override,
}: {
  layout: Layout;
  config: AgentsConfig;
  tools: string[];
  check: boolean;
  override: boolean;
}): LinkRun {
  const { repoRoot } = layout;
  const byTool = linksByTool({
    agentsPath: relative(repoRoot, layout.agentsDir),
    agentsFiles: config.claudeLinks
      ? findAgentsFiles({ layout, ignoreDirs: config.ignoreDirs }).map((path) =>
          relative(repoRoot, path)
        )
      : [],
    extraLinks: config.links,
  });

  const selected = tools.length > 0 ? tools : Object.keys(byTool);
  const unknown = selected.filter((tool) => !(tool in byTool));

  if (unknown.length > 0) {
    throw new Error(
      `Unknown tool(s): ${unknown.join(", ")}. Known: ${Object.keys(byTool).join(", ")}`
    );
  }

  const entries = selected
    .flatMap((tool) => byTool[tool])
    .filter((entry) => existsSync(join(repoRoot, entry.target)));

  const run: LinkRun = { total: entries.length, created: [], problems: [] };

  for (const entry of entries) {
    const { state, wanted, actual } = inspect({ repoRoot, entry });

    if (state === "ok") continue;

    if (state === "not-a-symlink") {
      const isDirectory = lstatSync(join(repoRoot, entry.link)).isDirectory();

      if (isDirectory || !override) {
        run.problems.push(
          isDirectory
            ? `${entry.link} is a directory, not a link to ${wanted}. Move what the project needs from it into ${entry.target}, remove it, and rerun.`
            : `${entry.link} is a regular file, not a link to ${wanted}. Move what the project needs from it into ${entry.target}, then rerun with --override to replace it.`
        );
        continue;
      }
    }

    if (state === "wrong-target" && !override) {
      run.problems.push(
        `${entry.link} points at ${actual}, expected ${wanted}. Rerun with --override to fix it.`
      );
      continue;
    }

    if (check) {
      run.problems.push(
        `${entry.link} is ${state} (expected a link to ${wanted}).`
      );
      continue;
    }

    const linkPath = join(repoRoot, entry.link);

    // A link is unlinked, not removed recursively: `rmSync` looks through a
    // link to its target, so it leaves one whose target is gone in place.
    if (state === "wrong-target") unlinkSync(linkPath);
    else rmSync(linkPath, { force: true });

    mkdirSync(dirname(linkPath), { recursive: true });
    symlinkSync(wanted, linkPath);
    run.created.push(`${entry.link} -> ${wanted}`);
  }

  return run;
}

function main(): void {
  const { values, positionals: tools } = parseArgs({
    options: {
      check: { type: "boolean", default: false },
      override: { type: "boolean", default: false },
      root: { type: "string" },
    },
    allowPositionals: true,
  });
  const { layout, config } = loadProject({
    root: values.root,
    scriptUrl: import.meta.url,
  });
  const { total, created, problems } = syncLinks({
    layout,
    config,
    tools,
    check: values.check,
    override: values.override,
  });

  for (const link of created) console.log(`linked ${link}`);

  if (problems.length > 0) {
    console.error(`\n${problems.length} link problem(s):`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }

  console.log(
    values.check
      ? `All ${total} agent config links are correct.`
      : `${created.length} link(s) written, ${total} total.`
  );
}

if (import.meta.main) main();
