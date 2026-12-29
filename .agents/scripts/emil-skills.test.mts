import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  dependsOnNative,
  ensureIgnoreRule,
  listPaidSkills,
  parseToken,
  redact,
  removePaidSkills,
  replacePaidSkills,
  selectSkills,
} from "./emil-skills.mts";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

/** Writes files, given relative to a fresh directory, and returns it. */
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "emil-skills-test-"));
  directories.push(root);

  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  return root;
}

describe("listPaidSkills", () => {
  it("lists the paid skills and never the tree's own", () => {
    const root = tree({
      "emil-b/SKILL.md": "",
      "emil-a/SKILL.md": "",
      "ui-emil/SKILL.md": "",
      "emil-file": "",
    });

    expect(listPaidSkills(root)).toEqual(["emil-a", "emil-b"]);
  });

  it("is empty for a directory that does not exist", () => {
    expect(listPaidSkills("/nonexistent-root")).toEqual([]);
  });
});

describe("selectSkills", () => {
  const available = [
    "emil-animate",
    "emil-animate-expo",
    "emil-new-one",
    "emil-unslop-writing",
  ];

  it("leaves out the duplicate and the native skill, and keeps unknown ones", () => {
    expect(selectSkills({ available, usesNative: false })).toEqual([
      "emil-animate",
      "emil-new-one",
    ]);
  });

  it("keeps the native skill in a React Native project", () => {
    expect(selectSkills({ available, usesNative: true })).toEqual([
      "emil-animate",
      "emil-animate-expo",
      "emil-new-one",
    ]);
  });
});

describe("dependsOnNative", () => {
  it("reads both dependency groups", () => {
    expect(dependsOnNative({ dependencies: { expo: "1" } })).toBe(true);
    expect(dependsOnNative({ devDependencies: { "react-native": "1" } })).toBe(
      true
    );
    expect(dependsOnNative({ dependencies: { react: "1" } })).toBe(false);
    expect(dependsOnNative(null)).toBe(false);
  });
});

describe("parseToken", () => {
  it.each([
    ["a bare token", " abc-123 "],
    ["the whole command", "npx @aiforui/install@latest --token=abc-123"],
    ["a flag after it", "npx @aiforui/install@latest --token=abc-123 -y"],
    ["a space for the equals sign", "npx @aiforui/install --token abc-123"],
    ["double quotes", 'npx @aiforui/install --token="abc-123"'],
    ["single quotes", "npx @aiforui/install --token='abc-123'"],
    ["the flag alone", "--token=abc-123"],
  ])("reads the token from %s", (_name, answer) => {
    expect(parseToken(answer)).toBe("abc-123");
  });

  it("keeps an equals sign that is part of the token", () => {
    expect(parseToken("npx x --token=abc==")).toBe("abc==");
    expect(parseToken("abc==")).toBe("abc==");
  });

  it("returns an empty string when nothing was typed", () => {
    expect(parseToken("  ")).toBe("");
  });

  it.each([
    "npx @aiforui/install@latest",
    "npx @aiforui/install@latest --token=",
    'npx @aiforui/install@latest --token=""',
    "--token=",
    "@aiforui/install@latest",
  ])("finds no token in %s", (answer) => {
    expect(parseToken(answer)).toBeNull();
  });
});

describe("redact", () => {
  it("removes the token as typed and as it appears in a URL", () => {
    expect(
      redact({ text: "a s3/cret b ?token=s3%2Fcret", token: "s3/cret" })
    ).toBe("a [token] b ?token=[token]");
  });
});

describe("ensureIgnoreRule", () => {
  it("adds the rule once and keeps what was there", () => {
    const root = tree({ ".gitignore": "other" });

    ensureIgnoreRule(root);
    ensureIgnoreRule(root);

    expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(
      "other\nemil-*\n"
    );
  });
});

describe("replacePaidSkills, when something is off", () => {
  it("leaves the skills alone when both directories are the same one", () => {
    const main = tree({ "emil-ask-emil/SKILL.md": "paid" });
    const worktree = tree({ "a.md": "" });
    const linked = join(worktree, "skills");
    symlinkSync(main, linked);

    replacePaidSkills({
      source: main,
      target: linked,
      names: ["emil-ask-emil"],
    });

    expect(listPaidSkills(main)).toEqual(["emil-ask-emil"]);
  });

  it("keeps the old set when a copy fails", () => {
    const source = tree({ "emil-new/SKILL.md": "new" });
    const target = tree({ "emil-old/SKILL.md": "old" });

    expect(() =>
      replacePaidSkills({ source, target, names: ["emil-new", "emil-gone"] })
    ).toThrow();
    expect(listPaidSkills(target)).toEqual(["emil-old"]);
    expect(existsSync(join(target, ".emil-staging"))).toBe(false);
  });

  it("lists and removes a linked skill without touching its target", () => {
    const real = tree({ "SKILL.md": "x" });
    const target = tree({ "a.md": "" });
    symlinkSync(real, join(target, "emil-linked"));

    expect(listPaidSkills(target)).toEqual(["emil-linked"]);
    expect(removePaidSkills(target)).toEqual(["emil-linked"]);
    expect(listPaidSkills(target)).toEqual([]);
    expect(existsSync(join(real, "SKILL.md"))).toBe(true);
  });
});

describe("replacePaidSkills and removePaidSkills", () => {
  it("swaps the paid skills, then removes them, and leaves the rest alone", () => {
    const source = tree({ "emil-new/SKILL.md": "new" });
    const target = tree({
      "emil-old/SKILL.md": "old",
      "ui-emil/SKILL.md": "free",
    });

    replacePaidSkills({ source, target, names: ["emil-new"] });

    expect(listPaidSkills(target)).toEqual(["emil-new"]);
    expect(existsSync(join(target, ".gitignore"))).toBe(true);
    expect(removePaidSkills(target)).toEqual(["emil-new"]);
    expect(existsSync(join(target, "ui-emil/SKILL.md"))).toBe(true);
  });
});
