import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  defaultConfig,
  DEFAULT_NESTED_BUDGET_BYTES as NESTED_BUDGET_BYTES,
  DEFAULT_ROOT_BUDGET_BYTES as ROOT_BUDGET_BYTES,
  resolveLayout,
} from "./agents-layout.mts";
import {
  catalogueEntries,
  checkAgentsFile,
  checkCataloguedPackages,
  checkNoJavaScript,
  checkPackageCatalogue,
  checkPaidSkillsUntracked,
  checkReservedName,
  checkRuleFile,
  checkRuleIndex,
  checkScriptReferences,
  checkSkillFrontmatter,
  checkSkillLock,
  checkSkillReferences,
  checkTableOfContents,
  listedRuleIds,
  readFrontmatter,
  referencedSkills,
  validateTree,
} from "./validate-agent-docs.mts";

const VALID_DESCRIPTION =
  "A description long enough for an agent to route a load decision on it.";

function skillMarkdown({
  name = "testing",
  description = VALID_DESCRIPTION,
  body = "# Testing\n",
} = {}) {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}`;
}

describe("readFrontmatter", () => {
  it("returns null when the file has no frontmatter block", () => {
    expect(readFrontmatter("# Just a heading\n")).toBeNull();
  });

  it("returns null when the opening delimiter is never closed", () => {
    expect(readFrontmatter("---\nname: testing\n")).toBeNull();
  });

  it("reads simple key/value pairs", () => {
    expect(readFrontmatter(skillMarkdown())).toMatchObject({
      name: "testing",
      description: VALID_DESCRIPTION,
    });
  });

  it("folds indented continuation lines into the key above them", () => {
    const markdown =
      "---\nname: analytics\ndescription: >-\n  First line.\n  Second line.\n---\n";

    expect(readFrontmatter(markdown)?.description).toBe(
      ">- First line. Second line."
    );
  });

  it("ignores an empty body", () => {
    expect(readFrontmatter("---\n\n---\n")).toEqual({});
  });
});

describe("checkSkillFrontmatter", () => {
  it("passes a well-formed skill", () => {
    expect(
      checkSkillFrontmatter({ skill: "testing", markdown: skillMarkdown() })
    ).toEqual([]);
  });

  it("flags a missing frontmatter block", () => {
    const errors = checkSkillFrontmatter({
      skill: "testing",
      markdown: "# Testing\n",
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("no frontmatter block");
  });

  it("flags a name that does not match the directory", () => {
    const errors = checkSkillFrontmatter({
      skill: "testing",
      markdown: skillMarkdown({ name: "tests" }),
    });

    expect(errors.join(" ")).toContain(
      'frontmatter name is "tests", expected "testing"'
    );
  });

  it("flags a missing name", () => {
    const errors = checkSkillFrontmatter({
      skill: "testing",
      markdown: `---\ndescription: ${VALID_DESCRIPTION}\n---\n`,
    });

    expect(errors.join(" ")).toContain("(missing)");
  });

  it("flags a description too short to route on", () => {
    const errors = checkSkillFrontmatter({
      skill: "testing",
      markdown: skillMarkdown({ description: "Tests." }),
    });

    expect(errors.join(" ")).toContain("too short to route on");
  });

  it("measures a folded description without its block-scalar marker", () => {
    const markdown = `---\nname: testing\ndescription: >-\n  ${VALID_DESCRIPTION}\n---\n`;

    expect(checkSkillFrontmatter({ skill: "testing", markdown })).toEqual([]);
  });

  it("measures against the configured minimum", () => {
    const errors = checkSkillFrontmatter({
      skill: "testing",
      markdown: skillMarkdown(),
      minDescriptionLength: 200,
    });

    expect(errors.join(" ")).toContain("need 200+");
  });
});

describe("checkReservedName", () => {
  const reservedSkillNames = ["runtime-memory"];

  it("allows a name the runtime does not supply", () => {
    expect(
      checkReservedName({ skill: "agent-memory", reservedSkillNames })
    ).toEqual([]);
  });

  it("reserves nothing by default", () => {
    expect(
      checkReservedName({ skill: "runtime-memory", reservedSkillNames: [] })
    ).toEqual([]);
  });

  it("flags a name the runtime already supplies", () => {
    expect(
      checkReservedName({ skill: "runtime-memory", reservedSkillNames }).join(
        " "
      )
    ).toContain("collides with a runtime-supplied skill");
  });
});

describe("listedRuleIds", () => {
  it("collects ids from bulleted backtick entries", () => {
    const markdown =
      "- `no-switch` - do not\n- `object-params` - use one object\n";

    expect([...listedRuleIds(markdown)]).toEqual([
      "no-switch",
      "object-params",
    ]);
  });

  it("ignores single-word backticks, which are not rule ids", () => {
    expect([
      ...listedRuleIds("- `switch` - a keyword, not a rule id\n"),
    ]).toEqual([]);
  });

  it("ignores backticks that are not the start of a list item", () => {
    expect([...listedRuleIds("See `no-switch` for detail.\n")]).toEqual([]);
  });
});

describe("checkRuleIndex", () => {
  const markdown =
    "- `no-switch` - do not\n- `object-params` - use one object\n";

  it("passes when the index and the rule files agree", () => {
    expect(
      checkRuleIndex({
        skill: "typescript-style",
        markdown,
        ruleFiles: ["no-switch", "object-params"],
      })
    ).toEqual([]);
  });

  it("skips a skill with no rules directory", () => {
    expect(
      checkRuleIndex({
        skill: "testing",
        markdown: "# no rules\n",
        ruleFiles: [],
      })
    ).toEqual([]);
  });

  it("flags a rule file the index does not list", () => {
    const errors = checkRuleIndex({
      skill: "typescript-style",
      markdown,
      ruleFiles: ["no-switch", "object-params", "orphan-rule"],
    });

    expect(errors.join(" ")).toContain(
      "rules/orphan-rule.md exists but SKILL.md does not list"
    );
  });

  it("flags an index entry with no rule file", () => {
    const errors = checkRuleIndex({
      skill: "typescript-style",
      markdown,
      ruleFiles: ["no-switch"],
    });

    expect(errors.join(" ")).toContain(
      "lists `object-params` but rules/object-params.md does not exist"
    );
  });
});

describe("checkRuleFile", () => {
  const markdown =
    "---\ntitle: No switch\ntags: control-flow\n---\n\n## Rule\n";

  it("passes a rule with a two-word id, a title and tags", () => {
    expect(
      checkRuleFile({ skill: "typescript-style", id: "no-switch", markdown })
    ).toEqual([]);
  });

  it("flags a one-word id, which an index cannot list", () => {
    const errors = checkRuleFile({
      skill: "typescript-style",
      id: "switch",
      markdown,
    });

    expect(errors.join(" ")).toContain("rules/switch.md is not a rule id");
  });

  it("flags a rule with no frontmatter", () => {
    const errors = checkRuleFile({
      skill: "typescript-style",
      id: "no-switch",
      markdown: "## Rule\n",
    });

    expect(errors).toEqual([
      "typescript-style: rules/no-switch.md has no frontmatter block.",
    ]);
  });

  it("flags each missing frontmatter field", () => {
    const errors = checkRuleFile({
      skill: "typescript-style",
      id: "no-switch",
      markdown: "---\nimpact: HIGH\n---\n",
    });

    expect(errors).toHaveLength(2);
    expect(errors.join(" ")).toContain('no "title"');
    expect(errors.join(" ")).toContain('no "tags"');
  });
});

describe("referencedSkills", () => {
  it("extracts skill names from table-of-contents paths", () => {
    const markdown =
      "Read `.agents/skills/analytics/SKILL.md` and `.agents/skills/agent-git-policy/SKILL.md`.";

    expect([...referencedSkills(markdown)].sort()).toEqual([
      "agent-git-policy",
      "analytics",
    ]);
  });

  it("returns nothing when no skill is referenced", () => {
    expect([...referencedSkills("# The app\n")]).toEqual([]);
  });
});

describe("checkTableOfContents", () => {
  it("passes when both directions agree", () => {
    const markdown = ".agents/skills/testing/ and .agents/skills/analytics/";

    expect(
      checkTableOfContents({ markdown, skills: ["analytics", "testing"] })
    ).toEqual([]);
  });

  it("flags a skill missing from the table of contents", () => {
    const errors = checkTableOfContents({
      markdown: ".agents/skills/testing/",
      skills: ["analytics", "testing"],
    });

    expect(errors).toEqual([
      "AGENTS.md does not reference .agents/skills/analytics/.",
    ]);
  });

  it("names the configured file", () => {
    const errors = checkTableOfContents({
      markdown: "",
      skills: ["testing"],
      file: "templates/AGENTS.md",
    });

    expect(errors).toEqual([
      "templates/AGENTS.md does not reference .agents/skills/testing/.",
    ]);
  });

  it("leaves a dangling reference to checkSkillReferences", () => {
    const errors = checkTableOfContents({
      markdown: ".agents/skills/removed-skill/ and .agents/skills/testing/",
      skills: ["testing"],
    });

    expect(errors).toEqual([]);
  });

  it("exempts a skill the project marks unused", () => {
    const errors = checkTableOfContents({
      markdown: ".agents/skills/testing/",
      skills: ["analytics", "database", "testing"],
      unusedSkills: ["database"],
    });

    expect(errors).toEqual([
      "AGENTS.md does not reference .agents/skills/analytics/.",
    ]);
  });

  it("flags a skill that is both listed and marked unused", () => {
    const errors = checkTableOfContents({
      markdown: ".agents/skills/testing/ and .agents/skills/database/",
      skills: ["database", "testing"],
      unusedSkills: ["database"],
    });

    expect(errors).toEqual([
      "AGENTS.md references .agents/skills/database/, which unusedSkills says this project does not use. Remove one of the two.",
    ]);
  });

  it("flags an unused entry that names no skill", () => {
    const errors = checkTableOfContents({
      markdown: ".agents/skills/testing/",
      skills: ["testing"],
      unusedSkills: ["databse"],
    });

    expect(errors).toEqual([
      "unusedSkills names databse, which is not a skill.",
    ]);
  });
});

describe("checkScriptReferences", () => {
  it("passes when every referenced script exists", () => {
    const errors = checkScriptReferences({
      file: "README.md",
      markdown:
        "Run `node .agents/scripts/tree-status.mts` or .agents/scripts/e2e.sh.",
      scripts: ["tree-status.mts", "e2e.sh"],
    });

    expect(errors).toEqual([]);
  });

  it("flags a script that is gone, naming the file that points at it", () => {
    const errors = checkScriptReferences({
      file: "skills/agent-tree-sync/SKILL.md",
      markdown: "Run `node .agents/scripts/old-name.mts`.",
      scripts: ["tree-status.mts"],
    });

    expect(errors).toEqual([
      "skills/agent-tree-sync/SKILL.md references .agents/scripts/old-name.mts, which does not exist.",
    ]);
  });
});

describe("checkPaidSkillsUntracked", () => {
  it("names each tracked paid skill once and passes the tree's own", () => {
    const errors = checkPaidSkillsUntracked([
      ".agents/skills/emil-animate/SKILL.md",
      ".agents/skills/emil-animate/more.md",
      ".agents/skills/ui-emil/SKILL.md",
      "docs/emil-notes/a.md",
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("skills/emil-animate/");
  });
});

describe("checkNoJavaScript", () => {
  it("flags JavaScript source and leaves TypeScript and data alone", () => {
    const errors = checkNoJavaScript([
      "scripts/build.mts",
      "templates/eslint.config.base.mjs",
      "templates/turbo.json",
      "scripts/legacy.js",
    ]);

    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("templates/eslint.config.base.mjs");
  });
});

describe("checkSkillReferences", () => {
  it("passes when every reference resolves", () => {
    const errors = checkSkillReferences({
      file: ".agents/README.md",
      markdown: ".agents/skills/testing/SKILL.md and .agents/skills/analytics/",
      skills: ["analytics", "testing"],
    });

    expect(errors).toEqual([]);
  });

  it("flags a reference that resolves to nothing, naming the file", () => {
    const errors = checkSkillReferences({
      file: "packages/ui/AGENTS.md",
      markdown: "See `.agents/skills/removed-skill/SKILL.md`.",
      skills: ["testing"],
    });

    expect(errors).toEqual([
      "packages/ui/AGENTS.md references .agents/skills/removed-skill/, which does not exist.",
    ]);
  });

  it("catches a dangling reference outside the root table of contents", () => {
    const errors = checkSkillReferences({
      file: ".agents/skills/agent-review-loop/SKILL.md",
      markdown: "How to review is in `.agents/skills/agent-code-review/`.",
      skills: ["agent-review-loop"],
    });

    expect(errors).toHaveLength(1);
  });

  it("does not treat a placeholder path as a skill", () => {
    const errors = checkSkillReferences({
      file: ".agents/README.md",
      markdown: "Add a row referencing `.agents/skills/<name>/`.",
      skills: [],
    });

    expect(errors).toEqual([]);
  });
});

describe("checkAgentsFile", () => {
  const base = {
    path: "AGENTS.md",
    sizeBytes: 100,
    budgetBytes: ROOT_BUDGET_BYTES,
    claudeLink: "AGENTS.md",
  };

  it("passes a small file with a correct sibling link", () => {
    expect(checkAgentsFile(base)).toEqual([]);
  });

  it("flags a file over its budget", () => {
    const errors = checkAgentsFile({
      ...base,
      sizeBytes: ROOT_BUDGET_BYTES + 1,
    });

    expect(errors.join(" ")).toContain(
      `over its ${ROOT_BUDGET_BYTES} B budget`
    );
  });

  it("applies the tighter nested budget to a nested file", () => {
    const errors = checkAgentsFile({
      path: "apps/web/AGENTS.md",
      sizeBytes: NESTED_BUDGET_BYTES + 1,
      budgetBytes: NESTED_BUDGET_BYTES,
      claudeLink: "AGENTS.md",
    });

    expect(errors.join(" ")).toContain(
      `over its ${NESTED_BUDGET_BYTES} B budget`
    );
  });

  it("accepts a file exactly at its budget", () => {
    expect(checkAgentsFile({ ...base, sizeBytes: ROOT_BUDGET_BYTES })).toEqual(
      []
    );
  });

  it("flags a missing sibling CLAUDE.md", () => {
    const errors = checkAgentsFile({ ...base, claudeLink: null });

    expect(errors.join(" ")).toContain("has no sibling CLAUDE.md");
  });

  it("flags a sibling CLAUDE.md that is a regular file", () => {
    const errors = checkAgentsFile({ ...base, claudeLink: false });

    expect(errors.join(" ")).toContain("is a regular file");
  });

  it("flags a sibling CLAUDE.md pointing somewhere else", () => {
    const errors = checkAgentsFile({ ...base, claudeLink: "../AGENTS.md" });

    expect(errors.join(" ")).toContain(
      "points at ../AGENTS.md, expected AGENTS.md"
    );
  });

  it("skips the link when the project does not link CLAUDE.md", () => {
    expect(
      checkAgentsFile({ ...base, claudeLink: null, requireClaudeLink: false })
    ).toEqual([]);
  });

  it("reports both the budget and the link when both are wrong", () => {
    const errors = checkAgentsFile({
      ...base,
      sizeBytes: ROOT_BUDGET_BYTES + 1,
      claudeLink: null,
    });

    expect(errors).toHaveLength(2);
  });
});

describe("checkSkillLock", () => {
  const entry = {
    changes: ["Scoped to code comments as well as prose."],
    forkedAt: "2026-01-15",
    license: "MIT",
    source: "example/agent-skills",
    sourcePath: "skills/writing/SKILL.md",
    sourceRef: "0417d27",
    sourceRefRepo: "https://github.com/example/agent-skills",
    sourceUrl: "https://github.com/example/agent-skills",
  };
  const lockOf = (skills: Record<string, unknown>) => ({
    note: "Provenance for forked skills.",
    skills,
    version: 1,
  });

  it("passes a complete entry for a real skill", () => {
    expect(
      checkSkillLock({
        lock: lockOf({ "writing-style": entry }),
        skills: ["writing-style"],
      })
    ).toEqual([]);
  });

  it("passes a lock with no forked skills", () => {
    expect(
      checkSkillLock({ lock: lockOf({}), skills: ["writing-style"] })
    ).toEqual([]);
  });

  it("flags a lock that is not an object", () => {
    expect(checkSkillLock({ lock: [], skills: [] })).toEqual([
      "skill-lock.json must hold a JSON object.",
    ]);
  });

  it("flags each missing top-level field", () => {
    const errors = checkSkillLock({ lock: {}, skills: [] });

    expect(errors).toHaveLength(3);
    expect(errors.join(" ")).toContain('"note"');
    expect(errors.join(" ")).toContain('"version"');
    expect(errors.join(" ")).toContain('"skills"');
  });

  it("flags an entry for a skill that does not exist", () => {
    const errors = checkSkillLock({
      lock: lockOf({ removed: entry }),
      skills: [],
    });

    expect(errors.join(" ")).toContain(
      'entry for "removed", which is not a skill'
    );
  });

  it("flags every missing provenance field", () => {
    const errors = checkSkillLock({
      lock: lockOf({ "writing-style": { source: "x", changes: ["y"] } }),
      skills: ["writing-style"],
    });

    expect(errors).toHaveLength(6);
    expect(errors.join(" ")).toContain("sourceUrl");
    expect(errors.join(" ")).toContain("sourceRef");
    expect(errors.join(" ")).toContain("sourceRefRepo");
    expect(errors.join(" ")).toContain("sourcePath");
    expect(errors.join(" ")).toContain("license");
    expect(errors.join(" ")).toContain("forkedAt");
  });

  it("flags a fork date that is not a date", () => {
    const errors = checkSkillLock({
      lock: lockOf({ "writing-style": { ...entry, forkedAt: "last spring" } }),
      skills: ["writing-style"],
    });

    expect(errors).toEqual([
      'skill-lock.json entry "writing-style": "forkedAt" must be a YYYY-MM-DD date.',
    ]);
  });

  it.each([undefined, [], "one change", [""]])(
    "flags changes that are %j",
    (changes) => {
      const errors = checkSkillLock({
        lock: lockOf({ "writing-style": { ...entry, changes } }),
        skills: ["writing-style"],
      });

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('needs "changes"');
    }
  );

  it("flags a skill that declares an upstream but has no entry", () => {
    const errors = checkSkillLock({
      lock: lockOf({ "writing-style": entry }),
      skills: ["find-docs", "writing-style"],
      upstreams: {
        "find-docs": "upstash/context7",
        "writing-style": entry.source,
      },
    });

    expect(errors).toEqual([
      'find-docs: declares "upstream" in its frontmatter but has no skill-lock.json entry.',
    ]);
  });

  it("flags an entry whose skill declares no upstream, or a different one", () => {
    const lock = lockOf({ "find-docs": entry, "writing-style": entry });
    const errors = checkSkillLock({
      lock,
      skills: ["find-docs", "writing-style"],
      upstreams: { "writing-style": "someone/else" },
    });

    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("find-docs");
    expect(errors[0]).toContain("found none");
    expect(errors[1]).toContain('found "someone/else"');
  });
});

describe("catalogueEntries", () => {
  it("reads every backticked name a bullet opens with, dropping a trailing slash", () => {
    const markdown = [
      "## Catalogue",
      "",
      "- `Money/`: value object.",
      "- `http`, `retry`: request helpers.",
    ].join("\n");

    expect(catalogueEntries({ markdown })).toEqual(
      new Set(["Money", "http", "retry"])
    );
  });

  it("keeps a nested heading inside the section and stops at a sibling", () => {
    const markdown = [
      "### Catalogue",
      "- `hooks/`: the hooks below.",
      "#### Hooks",
      "- `useStaleGuard`: most recent action wins.",
      "### `sessionStore`",
      "- `activate`: not a catalogue entry.",
    ].join("\n");

    expect(catalogueEntries({ markdown })).toEqual(
      new Set(["hooks", "useStaleGuard"])
    );
  });

  it("ignores bullets outside the section and prose inside it", () => {
    const markdown = [
      "- `outside`: before the section.",
      "## Catalogue",
      "Check `mentioned` before writing one.",
      "- plain bullet with no name",
    ].join("\n");

    expect(catalogueEntries({ markdown })).toEqual(new Set());
  });

  it("reads only the named section when a skill catalogues two packages", () => {
    const markdown = [
      "### Catalogue",
      "- `Money/`: value object.",
      "## `@scope/react`",
      "### React catalogue",
      "- `useNowMs/`: a live clock.",
    ].join("\n");

    expect(catalogueEntries({ markdown })).toEqual(new Set(["Money"]));
    expect(catalogueEntries({ markdown, heading: "React catalogue" })).toEqual(
      new Set(["useNowMs"])
    );
  });

  it("returns null when the skill has no Catalogue section", () => {
    expect(
      catalogueEntries({ markdown: "## Rules\n- `Box`: layout." })
    ).toBeNull();
  });
});

describe("checkPackageCatalogue", () => {
  const markdown = [
    "## Catalogue",
    "- `Money/`: value object.",
    "- `Box`: layout.",
  ].join("\n");

  function check(options: { markdown?: string; subpaths?: string[] }) {
    return checkPackageCatalogue({
      packageName: "@scope/core",
      skill: "shared-libraries",
      markdown: options.markdown ?? markdown,
      subpaths: options.subpaths ?? ["./Money", "./Box"],
    });
  }

  it("passes when the catalogue and the exports match exactly", () => {
    expect(check({})).toEqual([]);
  });

  it("ignores the package root export", () => {
    expect(check({ subpaths: [".", "./Money", "./Box"] })).toEqual([]);
  });

  it("flags an export with no entry, naming the skill and the import path", () => {
    expect(check({ subpaths: ["./Money", "./Box", "./promise"] })).toEqual([
      "shared-libraries does not list @scope/core/promise; add an entry to its catalogue.",
    ]);
  });

  it("flags an entry whose export was removed", () => {
    expect(check({ subpaths: ["./Money"] })).toEqual([
      "shared-libraries lists Box, which @scope/core no longer exports; update or remove its catalogue entry.",
    ]);
  });

  it("flags both halves of a rename", () => {
    expect(check({ subpaths: ["./Money", "./Layout"] })).toEqual([
      "shared-libraries does not list @scope/core/Layout; add an entry to its catalogue.",
      "shared-libraries lists Box, which @scope/core no longer exports; update or remove its catalogue entry.",
    ]);
  });

  it("does not count a mention in prose as an entry", () => {
    const prose = "## Catalogue\nCheck `promise/` first.";

    expect(check({ markdown: prose, subpaths: ["./promise"] })).toEqual([
      "shared-libraries does not list @scope/core/promise; add an entry to its catalogue.",
    ]);
  });

  it("flags a skill with no Catalogue section", () => {
    expect(check({ markdown: "## Rules" })).toEqual([
      "shared-libraries has no Catalogue section for @scope/core.",
    ]);
  });

  it("names the missing section when the package has its own heading", () => {
    expect(
      checkPackageCatalogue({
        packageName: "@scope/react",
        skill: "shared-libraries",
        markdown,
        subpaths: ["./useNowMs"],
        heading: "React catalogue",
      })
    ).toEqual([
      "shared-libraries has no React catalogue section for @scope/react.",
    ]);
  });
});

describe("checkCataloguedPackages", () => {
  const core = {
    directory: "packages/core",
    name: "@scope/core",
    subpaths: ["./http"],
  };

  it("passes a registered package, however its directory is written", () => {
    expect(
      checkCataloguedPackages({
        packages: [core],
        catalogued: ["./packages/core/"],
      })
    ).toEqual([]);
  });

  it("flags a package with a subpath export that no catalogue lists", () => {
    expect(
      checkCataloguedPackages({ packages: [core], catalogued: [] })
    ).toEqual([
      "@scope/core (packages/core) exports subpaths that no catalogue lists; register it under packageCatalogues in agents.config.json and list its exports in the skill that owns it.",
    ]);
  });

  it("ignores a package that exports only its root, its manifest or conditions", () => {
    expect(
      checkCataloguedPackages({
        packages: [
          {
            directory: "packages/a",
            name: "@scope/a",
            subpaths: [".", "./package.json"],
          },
          {
            directory: "packages/b",
            name: "@scope/b",
            subpaths: ["import", "default"],
          },
        ],
        catalogued: [],
      })
    ).toEqual([]);
  });
});

describe("validateTree", () => {
  const directories: string[] = [];

  afterEach(() => {
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  /** Writes files, given relative to a fresh directory, and returns it. */
  function tree(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), "validate-agent-docs-"));
    directories.push(root);

    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }

    return root;
  }

  function validate(root: string, overrides = {}) {
    const layout = resolveLayout(root);
    if (layout === null) throw new Error("no layout");

    return validateTree({
      layout,
      config: { ...defaultConfig(layout.mode), ...overrides },
    });
  }

  const LOCK = JSON.stringify({ note: "Provenance.", skills: {}, version: 1 });
  const RULE = "---\ntitle: No switch\ntags: control-flow\n---\n";

  it("passes the skills repo layout with no root AGENTS.md", () => {
    const root = tree({
      "skills/testing/SKILL.md": skillMarkdown(),
      "skills/typescript-style/SKILL.md": skillMarkdown({
        name: "typescript-style",
        body: "- `no-switch` - see `.agents/skills/testing/SKILL.md`\n",
      }),
      "skills/typescript-style/rules/no-switch.md": RULE,
      "wrappers/claude/agents/reviewer.md":
        "Read `.agents/skills/testing/SKILL.md`.",
      "templates/AGENTS.md": "x".repeat(ROOT_BUDGET_BYTES * 2),
      "skill-lock.json": LOCK,
    });

    const result = validate(root);

    expect(result.errors).toEqual([]);
    expect(result.skills).toEqual(["testing", "typescript-style"]);
    expect(result.agentsFiles).toEqual([]);
    expect(result.docFiles).toHaveLength(5);
  });

  it("finds a dangling reference in any markdown file of the skills repo", () => {
    const root = tree({
      "skills/testing/SKILL.md": skillMarkdown(),
      "templates/agents/web.md": "See `.agents/skills/renamed-skill/SKILL.md`.",
      "node_modules/pkg/README.md": "`.agents/skills/not-ours/SKILL.md`",
      "skill-lock.json": LOCK,
    });

    expect(validate(root).errors).toEqual([
      "templates/agents/web.md references .agents/skills/renamed-skill/, which does not exist.",
    ]);
  });

  it("flags a missing lock, an unlisted rule and a skill with no SKILL.md", () => {
    const root = tree({
      "skills/testing/rules/orphan-rule.md": RULE,
      "skills/typescript-style/SKILL.md": skillMarkdown({
        name: "typescript-style",
      }),
      "skills/typescript-style/rules/no-switch.md": RULE,
    });

    expect(validate(root).errors).toEqual([
      "testing: no SKILL.md.",
      "typescript-style: rules/no-switch.md exists but SKILL.md does not list `no-switch`.",
      "skill-lock.json does not exist.",
    ]);
  });

  it("requires a lock entry for a skill that declares an upstream", () => {
    const root = tree({
      "skills/testing/SKILL.md": `---\nname: testing\ndescription: ${VALID_DESCRIPTION}\nupstream: https://example.com/skills\n---\n`,
      "skill-lock.json": LOCK,
    });

    expect(validate(root).errors).toEqual([
      'testing: declares "upstream" in its frontmatter but has no skill-lock.json entry.',
    ]);
  });

  it("checks the table of contents the config names", () => {
    const root = tree({
      "skills/testing/SKILL.md": skillMarkdown(),
      "templates/AGENTS.md": "No skills listed.",
      "skill-lock.json": LOCK,
    });

    expect(
      validate(root, { tableOfContents: "templates/AGENTS.md" }).errors
    ).toEqual([
      "templates/AGENTS.md does not reference .agents/skills/testing/.",
    ]);
  });

  /** A consuming project: the tree at `.agents/`, workspaces wherever they are. */
  function installed(files: Record<string, string> = {}): string {
    const root = tree({
      ".agents/skills/testing/SKILL.md": skillMarkdown(),
      ".agents/skill-lock.json": LOCK,
      "AGENTS.md": "Read `.agents/skills/testing/SKILL.md`.",
      "services/api/AGENTS.md": "Workspace rules.",
      ...files,
    });

    symlinkSync("AGENTS.md", join(root, "CLAUDE.md"));
    symlinkSync("AGENTS.md", join(root, "services/api/CLAUDE.md"));

    return root;
  }

  it("passes an installed tree and finds workspaces under any directory", () => {
    const root = installed();
    const result = validate(root);

    expect(result.errors).toEqual([]);
    expect(result.agentsFiles).toEqual([
      join(root, "AGENTS.md"),
      join(root, "services/api/AGENTS.md"),
    ]);
  });

  it("resolves the same tree from the scripts folder inside .agents", () => {
    const root = installed();
    const layout = resolveLayout(join(root, ".agents"));

    expect(layout).toEqual({
      mode: "installed",
      repoRoot: root,
      agentsDir: join(root, ".agents"),
    });
  });

  it("requires the root table of contents and the CLAUDE.md links when installed", () => {
    const root = installed({
      ".agents/skills/analytics/SKILL.md": skillMarkdown({ name: "analytics" }),
      "apps/web/AGENTS.md": "x".repeat(NESTED_BUDGET_BYTES + 1),
    });

    expect(validate(root).errors).toEqual([
      "AGENTS.md does not reference .agents/skills/analytics/.",
      `apps/web/AGENTS.md is ${NESTED_BUDGET_BYTES + 1} B, over its ${NESTED_BUDGET_BYTES} B budget. Move the long-form content into a skill.`,
      "apps/web/AGENTS.md has no sibling CLAUDE.md. Run `pnpm agents:link`.",
    ]);
  });

  it("lets an installed project leave an unused skill out of its root index", () => {
    const root = installed({
      ".agents/skills/database/SKILL.md": skillMarkdown({ name: "database" }),
    });

    expect(validate(root).errors).toEqual([
      "AGENTS.md does not reference .agents/skills/database/.",
    ]);
    expect(validate(root, { unusedSkills: ["database"] }).errors).toEqual([]);
  });

  it("does not budget a template inside the installed tree", () => {
    const root = installed({
      ".agents/templates/AGENTS.md": "x".repeat(ROOT_BUDGET_BYTES * 2),
    });

    expect(validate(root).errors).toEqual([]);
  });

  it("checks references in the configured doc roots", () => {
    const root = installed({
      "docs/guide.md": "See `.agents/skills/removed-skill/SKILL.md`.",
    });

    expect(validate(root).errors).toEqual([]);
    expect(validate(root, { docRoots: ["docs"] }).errors).toEqual([
      "docs/guide.md references .agents/skills/removed-skill/, which does not exist.",
    ]);
  });

  it("checks a catalogue against the package the config names", () => {
    const root = installed({
      ".agents/skills/testing/SKILL.md": skillMarkdown({
        body: "## Catalogue\n- `Money/`: value object.\n",
      }),
      "packages/core/package.json": JSON.stringify({
        name: "@scope/core",
        exports: { "./Money": "./src/Money.ts", "./retry": "./src/retry.ts" },
      }),
    });
    const packageCatalogues = [{ package: "packages/core", skill: "testing" }];

    expect(validate(root, { packageCatalogues }).errors).toEqual([
      "testing does not list @scope/core/retry; add an entry to its catalogue.",
    ]);
    expect(
      validate(root, {
        packageCatalogues: [{ package: "packages/gone", skill: "testing" }],
      }).errors
    ).toEqual([
      "packageCatalogues names packages/gone, which has no package.json.",
    ]);
  });

  it("requires every package under a catalogue root to be registered", () => {
    const root = installed({
      "packages/ui/package.json": JSON.stringify({
        name: "@scope/ui",
        exports: { "./Button": "./src/Button.ts" },
      }),
      "packages/config/package.json": JSON.stringify({
        name: "@scope/config",
        exports: { ".": "./src/index.ts" },
      }),
      "features/search/package.json": JSON.stringify({
        name: "@scope/feature-search",
        exports: { "./SearchBox": "./src/SearchBox.ts" },
      }),
    });

    expect(validate(root).errors).toEqual([]);
    expect(validate(root, { catalogueRoots: ["packages"] }).errors).toEqual([
      "@scope/ui (packages/ui) exports subpaths that no catalogue lists; register it under packageCatalogues in agents.config.json and list its exports in the skill that owns it.",
    ]);
  });

  it("reports a package.json that is not JSON instead of throwing", () => {
    const root = installed({ "packages/broken/package.json": "{ not json" });

    expect(validate(root, { catalogueRoots: ["packages"] }).errors).toEqual([
      "packages/broken/package.json is not valid JSON.",
    ]);
  });

  it("flags a skill the runtime reserves", () => {
    expect(
      validate(installed(), { reservedSkillNames: ["testing"] }).errors
    ).toEqual([
      "testing: collides with a runtime-supplied skill of the same name (reservedSkillNames).",
    ]);
  });
});
