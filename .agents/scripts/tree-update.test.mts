import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gitEnv } from "./agents-layout.mts";
import { newUpgradeNotes, parseMergeOutput } from "./tree-update.mts";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8", env: gitEnv() });

  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
  };
}

/** A git repository whose files a test writes, removes, moves and commits. */
function repository() {
  const root = mkdtempSync(join(tmpdir(), "tree-update-test-"));
  const git = (...args: string[]) =>
    run("git", [
      "-C",
      root,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.test",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ]);

  roots.push(root);
  git("init", "-q");

  return {
    root,
    git,
    write: (files: Record<string, string>) => {
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
    },
    commit: () => {
      git("add", "-A");
      git("commit", "-qm", "change", "--allow-empty");

      return git("rev-parse", "HEAD").output.trim();
    },
    read: (path: string) => readFileSync(join(root, path), "utf8"),
    has: (path: string) => existsSync(join(root, path)),
  };
}

const lines = (name: string) =>
  Array.from({ length: 12 }, (_, index) => `${name} line ${index + 1}`);
const text = (name: string, edits: Record<number, string> = {}) =>
  `${lines(name)
    .map((line, index) => edits[index + 1] ?? line)
    .join("\n")}\n`;

const TREE = {
  "docs/intent.md": "intent\n",
  "UPGRADING.md": "# Upgrading\n\n## 0.1.0\n\nFirst.\n",
  "skills/merge/SKILL.md": text("merge"),
  "skills/clash/SKILL.md": text("clash"),
  "skills/old-name/SKILL.md": text("moved"),
  "skills/dropped/SKILL.md": text("dropped"),
  "skills/unwanted/SKILL.md": text("unwanted"),
};

/** An upstream, and a project that installed it and made its own changes. */
function installed() {
  const upstream = repository();

  upstream.write(TREE);

  const ref = upstream.commit();
  const project = repository();
  const files = Object.entries(TREE)
    .filter(([path]) => !path.startsWith("docs/"))
    .map(([path, content]) => [`.agents/${path}`, content]);

  project.write({
    ...Object.fromEntries(files),
    "AGENTS.md": "Read `old-name`.\n",
    ".agents/skills/merge/SKILL.md": text("merge", { 2: "ours" }),
    ".agents/skills/clash/SKILL.md": text("clash", { 5: "ours" }),
    ".agents/skills/old-name/SKILL.md": text("moved", { 2: "ours" }),
    ".agents/skills/dropped/SKILL.md": text("dropped", { 2: "ours" }),
    ".agents/skills/own/SKILL.md": "own\n",
    ".agents/UPSTREAM.json": JSON.stringify({
      ref,
      source: "skills",
      syncedAt: "2026-01-01",
    }),
    ".agents/LOCAL.md":
      "`skills/merge/` `skills/clash/` `skills/old-name/` `skills/dropped/` `skills/own/` `skills/unwanted/`\n",
  });
  rmSync(join(project.root, ".agents/skills/unwanted"), { recursive: true });
  project.commit();

  return { upstream, project };
}

/** The upstream's next version, touching every file the project touched. */
function release(upstream: ReturnType<typeof repository>) {
  upstream.git("mv", "skills/old-name", "skills/new-name");
  rmSync(join(upstream.root, "skills/dropped"), { recursive: true });
  upstream.write({
    "UPGRADING.md":
      "# Upgrading\n\n## 0.2.0\n\nRenamed.\n\n## 0.1.0\n\nFirst.\n",
    "docs/intent.md": "intent changed\n",
    "skills/merge/SKILL.md": text("merge", { 11: "theirs" }),
    "skills/clash/SKILL.md": text("clash", { 5: "theirs" }),
    "skills/new-name/SKILL.md": text("moved", { 11: "theirs" }),
    "skills/unwanted/SKILL.md": text("unwanted", { 3: "theirs" }),
    "skills/unwanted/rules/new-rule.md": "new\n",
  });

  return upstream.commit();
}

const script = (name: string) => join(import.meta.dirname, name);

function update(
  { upstream, project }: ReturnType<typeof installed>,
  ...args: string[]
) {
  return run(process.execPath, [
    script("tree-update.mts"),
    "--root",
    project.root,
    "--upstream",
    upstream.root,
    ...args,
  ]);
}

const check = (project: ReturnType<typeof repository>, flag = "--check") =>
  run(process.execPath, [
    script("tree-status.mts"),
    "--root",
    project.root,
    flag,
  ]);

describe("tree-update", () => {
  it("keeps every local change and lists what needs a decision", () => {
    const pair = installed();
    const { project } = pair;
    const ref = release(pair.upstream);
    const result = update(pair);

    expect(result.output).toContain("1 with conflicts");
    expect(result.status).toBe(0);

    // Both edits, in the same file and across the rename.
    expect(project.read(".agents/skills/merge/SKILL.md")).toBe(
      text("merge", { 2: "ours", 11: "theirs" })
    );
    expect(project.read(".agents/skills/new-name/SKILL.md")).toBe(
      text("moved", { 2: "ours", 11: "theirs" })
    );
    expect(project.has(".agents/skills/old-name")).toBe(false);

    const clash = project.read(".agents/skills/clash/SKILL.md");
    expect(clash).toContain("<<<<<<< this-project\nours");
    expect(clash).toContain("theirs\n>>>>>>> upstream");

    // Kept, kept deleted, never installed.
    expect(project.read(".agents/skills/dropped/SKILL.md")).toContain("ours");
    expect(project.read(".agents/skills/own/SKILL.md")).toBe("own\n");
    expect(project.has(".agents/skills/unwanted")).toBe(false);
    expect(project.has(".agents/docs")).toBe(false);

    const report = project.read(".agents/UPDATE.md");
    expect(report).toContain("### 0.2.0\n\nRenamed.");
    expect(report).not.toContain("First.");
    expect(report).toContain("- [ ] `skills/clash/SKILL.md`");
    expect(report).toContain("- [ ] `skills/dropped/SKILL.md`");
    expect(report).toContain("- [ ] `skills/unwanted/SKILL.md`");
    expect(report).toContain("- [ ] `skills/new-name/SKILL.md`");
    expect(report).toContain("- [ ] `old-name`: AGENTS.md");
    expect(JSON.parse(project.read(".agents/UPSTREAM.json"))).toMatchObject({
      ref,
      source: "skills",
    });
  });

  it("fails the check until the update is settled and logged", () => {
    const pair = installed();
    const { project } = pair;

    release(pair.upstream);
    update(pair);
    expect(check(project).output).toContain("An update is unfinished");

    rmSync(join(project.root, ".agents/UPDATE.md"));
    expect(check(project).output).toContain("conflict markers");

    project.write({
      ".agents/skills/clash/SKILL.md": text("clash", { 5: "ours" }),
      ".agents/LOCAL.md": `${project.read(".agents/LOCAL.md")}\`skills/new-name/\`\n`,
    });
    expect(check(project, "--log").status).toBe(0);
    expect(check(project).status).toBe(0);

    // A file that only quotes a marker, as this test does, is no conflict.
    project.write({
      ".agents/skills/own/SKILL.md": 'edited later, "<<<<<<< this-project"\n',
    });
    expect(check(project).output).not.toContain("conflict markers");
    expect(check(project).output).toContain("edited after they were logged");
  });

  it("does not ask again about a declined change in the next update", () => {
    const pair = installed();
    const { project } = pair;

    release(pair.upstream);
    update(pair);
    rmSync(join(project.root, ".agents/UPDATE.md"));
    project.write({
      ".agents/skills/clash/SKILL.md": text("clash", { 5: "ours" }),
    });
    project.commit();
    pair.upstream.write({ "skills/extra/SKILL.md": "extra\n" });
    pair.upstream.commit();

    expect(update(pair).output).toContain("0 with conflicts");
    expect(project.read(".agents/skills/clash/SKILL.md")).toBe(
      text("clash", { 5: "ours" })
    );
    expect(project.has(".agents/skills/unwanted")).toBe(false);
    expect(project.read(".agents/UPDATE.md")).not.toContain("unwanted");
  });

  it("writes nothing on a dry run, or over uncommitted work", () => {
    const pair = installed();
    const { project } = pair;

    release(pair.upstream);
    expect(update(pair, "--dry-run").output).toContain("Nothing was written");
    expect(project.git("status", "--porcelain").output).toBe("");

    project.write({ ".agents/skills/own/SKILL.md": "in progress\n" });
    expect(update(pair).status).toBe(1);
    expect(project.read(".agents/skills/own/SKILL.md")).toBe("in progress\n");
    expect(project.has(".agents/UPDATE.md")).toBe(false);
  });
});

// An installed copy has no package.json of the skills repository.
const TREE_PACKAGE = join(import.meta.dirname, "..", "package.json");

describe.skipIf(!existsSync(TREE_PACKAGE))("UPGRADING.md", () => {
  it("starts with the version in package.json", () => {
    const read = (name: string) =>
      readFileSync(join(import.meta.dirname, "..", name), "utf8");
    const { version } = JSON.parse(read("package.json")) as { version: string };

    expect(/^## (\S+)/m.exec(read("UPGRADING.md"))?.[1]).toBe(version);
  });
});

describe("parseMergeOutput", () => {
  it("reads the tree and the messages, with and without conflicts", () => {
    expect(
      parseMergeOutput(
        [
          "abc",
          "100644 aaa 2\ta.md",
          "",
          "1",
          "a.md",
          "CONFLICT (contents)",
          "CONFLICT in a.md\n",
          "",
        ].join("\0")
      )
    ).toEqual({
      tree: "abc",
      messages: [{ paths: ["a.md"], type: "CONFLICT (contents)" }],
    });
    expect(parseMergeOutput("abc\0")).toEqual({ tree: "abc", messages: [] });
  });
});

describe("newUpgradeNotes", () => {
  it("returns only the versions the project does not have", () => {
    expect(
      newUpgradeNotes({
        before: "# U\n\n## 1\n\na\n",
        after: "# U\n\n## 3\n\nc\n\n## 2\n\nb\n\n## 1\n\na\n",
      })
    ).toBe("## 3\n\nc\n\n## 2\n\nb");
  });
});
