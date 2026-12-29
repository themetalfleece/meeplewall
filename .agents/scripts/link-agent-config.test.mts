import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defaultConfig, resolveLayout } from "./agents-layout.mts";
import {
  claudeMdLinks,
  inspect,
  linksByTool,
  relativeTarget,
  syncLinks,
} from "./link-agent-config.mts";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

/** Writes files, given relative to a fresh directory, and returns it. */
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "link-agent-config-"));
  directories.push(root);

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  return root;
}

const INSTALLED = {
  ".agents/skills/testing/SKILL.md": "",
  ".agents/wrappers/claude/settings.json": "{}",
  ".agents/wrappers/claude/agents/reviewer.md": "",
  ".agents/wrappers/claude/agents/lens-reviewer.md": "",
  ".agents/wrappers/claude/agents/app-inspector.md": "",
  ".agents/wrappers/claude/agents/implementer.md": "",
  ".agents/wrappers/cursor/BUGBOT.md": "",
  "AGENTS.md": "",
  "services/api/AGENTS.md": "",
};

function sync(
  root: string,
  options: { tools?: string[]; check?: boolean; override?: boolean } = {},
  links = {}
) {
  const layout = resolveLayout(root);
  if (layout === null) throw new Error("no layout");

  return syncLinks({
    layout,
    config: { ...defaultConfig(layout.mode), links },
    tools: options.tools ?? [],
    check: options.check ?? false,
    override: options.override ?? false,
  });
}

describe("relativeTarget", () => {
  it("is relative to the link's own directory", () => {
    expect(relativeTarget({ link: "CLAUDE.md", target: "AGENTS.md" })).toBe(
      "AGENTS.md"
    );
    expect(
      relativeTarget({ link: ".claude/skills", target: ".agents/skills" })
    ).toBe("../.agents/skills");
    expect(relativeTarget({ link: ".claude/skills", target: "skills" })).toBe(
      "../skills"
    );
    expect(
      relativeTarget({
        link: ".claude/agents/reviewer.md",
        target: ".agents/wrappers/claude/agents/reviewer.md",
      })
    ).toBe("../../.agents/wrappers/claude/agents/reviewer.md");
  });
});

describe("claudeMdLinks", () => {
  it("puts a CLAUDE.md beside each AGENTS.md", () => {
    expect(claudeMdLinks(["AGENTS.md", "apps/web/AGENTS.md"])).toEqual([
      { link: "CLAUDE.md", target: "AGENTS.md" },
      { link: "apps/web/CLAUDE.md", target: "apps/web/AGENTS.md" },
    ]);
  });
});

describe("linksByTool", () => {
  it("points the tools at the installed tree", () => {
    const links = linksByTool({
      agentsPath: ".agents",
      agentsFiles: ["AGENTS.md"],
      extraLinks: {},
    });

    expect(links).toEqual({
      claude: [
        { link: "CLAUDE.md", target: "AGENTS.md" },
        { link: ".claude/skills", target: ".agents/skills" },
        {
          link: ".claude/settings.json",
          target: ".agents/wrappers/claude/settings.json",
        },
        {
          link: ".claude/agents/reviewer.md",
          target: ".agents/wrappers/claude/agents/reviewer.md",
        },
        {
          link: ".claude/agents/lens-reviewer.md",
          target: ".agents/wrappers/claude/agents/lens-reviewer.md",
        },
        {
          link: ".claude/agents/app-inspector.md",
          target: ".agents/wrappers/claude/agents/app-inspector.md",
        },
        {
          link: ".claude/agents/implementer.md",
          target: ".agents/wrappers/claude/agents/implementer.md",
        },
      ],
      cursor: [
        {
          link: ".cursor/BUGBOT.md",
          target: ".agents/wrappers/cursor/BUGBOT.md",
        },
      ],
    });
  });

  it("points the tools at the repo root on the skills repo itself", () => {
    const links = linksByTool({
      agentsPath: "",
      agentsFiles: [],
      extraLinks: {},
    });

    expect(links.claude[0]).toEqual({
      link: ".claude/skills",
      target: "skills",
    });
    expect(links.claude[2]).toEqual({
      link: ".claude/agents/reviewer.md",
      target: "wrappers/claude/agents/reviewer.md",
    });
    expect(links.cursor[0].target).toBe("wrappers/cursor/BUGBOT.md");
  });

  it("adds the config's links to a known tool and under a new one", () => {
    const links = linksByTool({
      agentsPath: ".agents",
      agentsFiles: [],
      extraLinks: {
        cursor: [{ link: ".cursor/rules.md", target: "AGENTS.md" }],
        mytool: [{ link: ".mytool/rules.md", target: "AGENTS.md" }],
      },
    });

    expect(links.cursor).toHaveLength(2);
    expect(links.mytool).toEqual([
      { link: ".mytool/rules.md", target: "AGENTS.md" },
    ]);
  });
});

describe("syncLinks", () => {
  it("links every tool and every workspace, then finds nothing to do", () => {
    const root = tree(INSTALLED);
    const first = sync(root);

    expect(first.problems).toEqual([]);
    expect(first.created).toEqual([
      "CLAUDE.md -> AGENTS.md",
      "services/api/CLAUDE.md -> AGENTS.md",
      ".claude/skills -> ../.agents/skills",
      ".claude/settings.json -> ../.agents/wrappers/claude/settings.json",
      ".claude/agents/reviewer.md -> ../../.agents/wrappers/claude/agents/reviewer.md",
      ".claude/agents/lens-reviewer.md -> ../../.agents/wrappers/claude/agents/lens-reviewer.md",
      ".claude/agents/app-inspector.md -> ../../.agents/wrappers/claude/agents/app-inspector.md",
      ".claude/agents/implementer.md -> ../../.agents/wrappers/claude/agents/implementer.md",
      ".cursor/BUGBOT.md -> ../.agents/wrappers/cursor/BUGBOT.md",
    ]);
    expect(readlinkSync(join(root, ".claude/skills"))).toBe(
      "../.agents/skills"
    );
    expect(lstatSync(join(root, ".claude/agents")).isSymbolicLink()).toBe(
      false
    );
    expect(statSync(join(root, ".claude/agents/reviewer.md")).isFile()).toBe(
      true
    );
    expect(lstatSync(join(root, ".claude/skills/testing")).isDirectory()).toBe(
      true
    );

    expect(sync(root)).toEqual({ total: 9, created: [], problems: [] });
    expect(sync(root, { check: true }).problems).toEqual([]);
  });

  it("links the skills repo itself to its own root directories", () => {
    const root = tree({
      "skills/testing/SKILL.md": "",
      "wrappers/claude/settings.json": "{}",
      "wrappers/claude/agents/reviewer.md": "",
    });

    expect(sync(root).created).toEqual([
      ".claude/skills -> ../skills",
      ".claude/settings.json -> ../wrappers/claude/settings.json",
      ".claude/agents/reviewer.md -> ../../wrappers/claude/agents/reviewer.md",
    ]);
  });

  it("leaves out a link whose target does not exist", () => {
    const root = tree({ ".agents/skills/testing/SKILL.md": "" });

    expect(sync(root)).toEqual({
      total: 1,
      created: [".claude/skills -> ../.agents/skills"],
      problems: [],
    });
  });

  it("limits the run to the named tool", () => {
    const root = tree(INSTALLED);

    expect(sync(root, { tools: ["cursor"] }).created).toEqual([
      ".cursor/BUGBOT.md -> ../.agents/wrappers/cursor/BUGBOT.md",
    ]);
  });

  it("throws on a tool nobody defined", () => {
    expect(() => sync(tree(INSTALLED), { tools: ["emacs"] })).toThrow(
      "Unknown tool(s): emacs. Known: claude, cursor"
    );
  });

  it("writes the config's own links", () => {
    const root = tree(INSTALLED);
    const links = {
      mytool: [{ link: ".mytool/rules.md", target: "AGENTS.md" }],
    };

    expect(sync(root, { tools: ["mytool"] }, links).created).toEqual([
      ".mytool/rules.md -> ../AGENTS.md",
    ]);
  });

  it("reports a missing link under --check and writes nothing", () => {
    const root = tree(INSTALLED);
    const run = sync(root, { check: true });

    expect(run.created).toEqual([]);
    expect(run.problems).toHaveLength(9);
    expect(run.problems[0]).toBe(
      "CLAUDE.md is missing (expected a link to AGENTS.md)."
    );
    expect(
      inspect({
        repoRoot: root,
        entry: { link: "CLAUDE.md", target: "AGENTS.md" },
      }).state
    ).toBe("missing");
  });

  it("refuses to replace a regular file or a wrong link without --override", () => {
    const root = tree({ ...INSTALLED, "CLAUDE.md": "hand-written" });
    mkdirSync(join(root, ".claude"));
    symlinkSync("../elsewhere", join(root, ".claude/skills"));

    const run = sync(root);

    expect(run.problems).toEqual([
      "CLAUDE.md is a regular file, not a link to AGENTS.md. Move what the project needs from it into AGENTS.md, then rerun with --override to replace it.",
      ".claude/skills points at ../elsewhere, expected ../.agents/skills. Rerun with --override to fix it.",
    ]);
    expect(lstatSync(join(root, "CLAUDE.md")).isSymbolicLink()).toBe(false);
  });

  it("replaces both with --override", () => {
    const root = tree({ ...INSTALLED, "CLAUDE.md": "hand-written" });
    mkdirSync(join(root, ".claude"));
    symlinkSync("../elsewhere", join(root, ".claude/skills"));

    expect(sync(root, { override: true }).problems).toEqual([]);
    expect(readlinkSync(join(root, "CLAUDE.md"))).toBe("AGENTS.md");
    expect(readlinkSync(join(root, ".claude/skills"))).toBe(
      "../.agents/skills"
    );
  });
});
