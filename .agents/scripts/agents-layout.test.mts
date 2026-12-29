import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_ROOT_BUDGET_BYTES,
  defaultConfig,
  findAgentsFiles,
  findFiles,
  loadConfig,
  parseConfig,
  resolveLayout,
} from "./agents-layout.mts";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

/** Writes files, given relative to a fresh directory, and returns it. */
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "agents-layout-"));
  directories.push(root);

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  return root;
}

describe("parseConfig", () => {
  it("returns the defaults for an empty object", () => {
    expect(parseConfig({ raw: {}, mode: "installed" })).toEqual(
      defaultConfig("installed")
    );
  });

  it("requires a root table of contents only when installed", () => {
    expect(defaultConfig("installed").tableOfContents).toBe("AGENTS.md");
    expect(defaultConfig("standalone").tableOfContents).toBeNull();
  });

  it("leaves the uncatalogued-package check off until a project names its roots", () => {
    expect(defaultConfig("installed").catalogueRoots).toEqual([]);
    expect(defaultConfig("standalone").catalogueRoots).toEqual([]);
  });

  it("overrides one budget and keeps the other", () => {
    const config = parseConfig({
      raw: { budgets: { nestedBytes: 4096 } },
      mode: "installed",
    });

    expect(config.budgets).toEqual({
      rootBytes: DEFAULT_ROOT_BUDGET_BYTES,
      nestedBytes: 4096,
    });
  });

  it("reads every key", () => {
    const raw = {
      $schema: "./agents.config.schema.json",
      budgets: { rootBytes: 8192, nestedBytes: 2048 },
      minDescriptionLength: 60,
      reservedSkillNames: ["runtime-memory"],
      tableOfContents: null,
      unusedSkills: ["database"],
      claudeLinks: false,
      ignoreDirs: ["vendor"],
      docRoots: ["docs"],
      packageCatalogues: [
        { package: "packages/core", skill: "shared-libraries" },
        {
          package: "packages/react",
          skill: "shared-libraries",
          heading: "React catalogue",
        },
      ],
      catalogueRoots: ["packages", "libs"],
      links: { mytool: [{ link: ".mytool/rules.md", target: "AGENTS.md" }] },
    };
    const { $schema: _schema, ...expected } = raw;

    expect(parseConfig({ raw, mode: "installed" })).toEqual(expected);
  });

  it("throws on an unknown key, which would otherwise switch nothing on", () => {
    expect(() =>
      parseConfig({ raw: { reservedSkillName: [] }, mode: "installed" })
    ).toThrow('unknown key "reservedSkillName"');
    expect(() =>
      parseConfig({ raw: { budgets: { root: 1 } }, mode: "installed" })
    ).toThrow('unknown key "budgets.root"');
  });

  it.each([
    [{ budgets: { rootBytes: 0 } }, '"budgets.rootBytes" must be'],
    [{ minDescriptionLength: "40" }, '"minDescriptionLength" must be'],
    [{ reservedSkillNames: "one" }, '"reservedSkillNames" must be'],
    [{ tableOfContents: 1 }, '"tableOfContents" must be'],
    [{ unusedSkills: "database" }, '"unusedSkills" must be'],
    [{ claudeLinks: "yes" }, '"claudeLinks" must be'],
    [{ catalogueRoots: "packages" }, '"catalogueRoots" must be'],
    [
      { packageCatalogues: [{ package: "packages/core" }] },
      "packageCatalogues",
    ],
    [{ links: { tool: [{ link: "a" }] } }, '"links" must be'],
  ])("throws on %j", (raw, message) => {
    expect(() => parseConfig({ raw, mode: "installed" })).toThrow(message);
  });

  it("throws when the file is not an object", () => {
    expect(() => parseConfig({ raw: [], mode: "installed" })).toThrow(
      "must hold a JSON object"
    );
  });
});

describe("resolveLayout", () => {
  it("reads a repo with .agents/skills as installed", () => {
    const root = tree({ ".agents/skills/testing/SKILL.md": "" });

    expect(resolveLayout(root)).toEqual({
      mode: "installed",
      repoRoot: root,
      agentsDir: join(root, ".agents"),
    });
  });

  it("reads the .agents directory itself as installed in its parent", () => {
    const root = tree({ ".agents/skills/testing/SKILL.md": "" });

    expect(resolveLayout(join(root, ".agents"))).toEqual({
      mode: "installed",
      repoRoot: root,
      agentsDir: join(root, ".agents"),
    });
  });

  it("reads a repo with skills at its root as standalone", () => {
    const root = tree({ "skills/testing/SKILL.md": "" });

    expect(resolveLayout(root)).toEqual({
      mode: "standalone",
      repoRoot: root,
      agentsDir: root,
    });
  });

  it("prefers the installed tree when a repo has both", () => {
    const root = tree({
      ".agents/skills/testing/SKILL.md": "",
      "skills/unrelated.txt": "",
    });

    expect(resolveLayout(root)?.mode).toBe("installed");
  });

  it("returns null where there are no skills", () => {
    expect(resolveLayout(tree({ "README.md": "" }))).toBeNull();
  });
});

describe("loadConfig", () => {
  it("returns the defaults without a config file", () => {
    const root = tree({ "skills/testing/SKILL.md": "" });
    const layout = {
      mode: "standalone" as const,
      repoRoot: root,
      agentsDir: root,
    };

    expect(loadConfig(layout)).toEqual(defaultConfig("standalone"));
  });

  it("reads the repo root's file, not the one in the agents tree", () => {
    const root = tree({
      "agents.config.json": JSON.stringify({ minDescriptionLength: 80 }),
      ".agents/agents.config.json": JSON.stringify({
        minDescriptionLength: 20,
      }),
    });
    const layout = {
      mode: "installed" as const,
      repoRoot: root,
      agentsDir: join(root, ".agents"),
    };

    expect(loadConfig(layout).minDescriptionLength).toBe(80);
  });

  it("ignores the file that ships inside an installed agents tree", () => {
    const root = tree({
      ".agents/agents.config.json": JSON.stringify({
        tableOfContents: "templates/AGENTS.md",
      }),
    });
    const layout = {
      mode: "installed" as const,
      repoRoot: root,
      agentsDir: join(root, ".agents"),
    };

    expect(loadConfig(layout)).toEqual(defaultConfig("installed"));
  });
});

describe("findFiles", () => {
  it("skips node_modules, dot directories and the ignored names", () => {
    const root = tree({
      "a.md": "",
      "docs/b.md": "",
      "docs/c.txt": "",
      "node_modules/pkg/d.md": "",
      ".cache/e.md": "",
      "dist/f.md": "",
    });
    const found = findFiles({
      root,
      ignoreDirs: ["dist"],
      matches: (name) => name.endsWith(".md"),
    });

    expect(found).toEqual([join(root, "a.md"), join(root, "docs/b.md")]);
  });

  it("skips the paid skills and keeps the tree's own", () => {
    const root = tree({
      "skills/emil-animate/SKILL.md": "",
      "skills/ui-emil/SKILL.md": "",
      "docs/emil-notes/a.md": "",
    });

    expect(findFiles({ root, ignoreDirs: [], matches: () => true })).toEqual([
      join(root, "docs/emil-notes/a.md"),
      join(root, "skills/ui-emil/SKILL.md"),
    ]);
  });

  it("returns nothing for a directory that does not exist", () => {
    expect(
      findFiles({
        root: "/nonexistent-root",
        ignoreDirs: [],
        matches: () => true,
      })
    ).toEqual([]);
  });
});

describe("findAgentsFiles", () => {
  it("finds the root file first, then every workspace's, whatever its directory", () => {
    const root = tree({
      ".agents/skills/testing/SKILL.md": "",
      ".agents/templates/AGENTS.md": "",
      "AGENTS.md": "",
      "apps/web/AGENTS.md": "",
      "services/billing/api/AGENTS.md": "",
      "apps/web/node_modules/pkg/AGENTS.md": "",
      "apps/web/dist/AGENTS.md": "",
    });
    const layout = {
      mode: "installed" as const,
      repoRoot: root,
      agentsDir: join(root, ".agents"),
    };

    expect(findAgentsFiles({ layout, ignoreDirs: ["dist"] })).toEqual([
      join(root, "AGENTS.md"),
      join(root, "apps/web/AGENTS.md"),
      join(root, "services/billing/api/AGENTS.md"),
    ]);
  });

  it("counts only the root file on the skills repo itself", () => {
    const root = tree({
      "skills/testing/SKILL.md": "",
      "templates/AGENTS.md": "",
    });
    const layout = {
      mode: "standalone" as const,
      repoRoot: root,
      agentsDir: root,
    };

    expect(findAgentsFiles({ layout, ignoreDirs: [] })).toEqual([]);

    writeFileSync(join(root, "AGENTS.md"), "");

    expect(findAgentsFiles({ layout, ignoreDirs: [] })).toEqual([
      join(root, "AGENTS.md"),
    ]);
  });
});
