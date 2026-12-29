import { describe, expect, it } from "vitest";
import {
  findMarkers,
  formatFindings,
  isChecked,
  issueKeyPattern,
} from "./check-source-markers.mts";

describe("issueKeyPattern", () => {
  it("is null with no prefixes, so the bare shape is never banned", () => {
    expect(issueKeyPattern([])).toBeNull();
  });

  it("drops a prefix that is not a tracker key", () => {
    expect(issueKeyPattern(["a|b", "(x)"])).toBeNull();
    expect(issueKeyPattern(["ABC", ".*"])?.test("see ABC-12")).toBe(true);
  });
});

describe("findMarkers", () => {
  const issueKeys = issueKeyPattern(["ABC"]);

  it("finds a marker in a comment and a key in a string, with line numbers", () => {
    const findings = findMarkers({
      file: "src/a.ts",
      text: 'const a = 1;\n// TODO: tidy\nconst b = "see ABC-123";\n',
      issueKeys,
    });

    expect(findings).toEqual([
      { file: "src/a.ts", line: 2, kind: "marker", text: "TODO" },
      { file: "src/a.ts", line: 3, kind: "issue-key", text: "ABC-123" },
    ]);
  });

  it("leaves lower-case words and lookalike keys alone", () => {
    const findings = findMarkers({
      file: "src/a.ts",
      text: "const todo = list.todo;\nconst hash = 'SHA-256 UTF-8 XYZ-9';\nconst hackathon = 1;\n",
      issueKeys,
    });

    expect(findings).toEqual([]);
  });
});

describe("isChecked", () => {
  it("reads source and docs, and skips the agents tree and the lockfile", () => {
    expect(isChecked("apps/web/app/page.tsx")).toBe(true);
    expect(isChecked("docs/specs/checkout.md")).toBe(true);
    expect(isChecked(".agents/skills/writing-style/SKILL.md")).toBe(false);
    expect(isChecked("pnpm-lock.yaml")).toBe(false);
    expect(isChecked("public/logo.png")).toBe(false);
  });
});

describe("formatFindings", () => {
  it("gives the location, the text and what to do", () => {
    expect(
      formatFindings([{ file: "a.ts", line: 4, kind: "marker", text: "FIXME" }])
    ).toBe(
      "a.ts:4 FIXME. Do the work, state the constraint as a fact about the code, or open an issue."
    );
  });
});
