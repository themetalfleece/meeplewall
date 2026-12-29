import { describe, expect, it } from "vitest";
import {
  blobId,
  changedSinceLogged,
  compareTrees,
  fileState,
  formatStatus,
  isInstalled,
  parseTreeListing,
  parseUpstreamRecord,
  unexplainedChanges,
} from "./tree-status.mts";

describe("fileState", () => {
  it("is same when the project's copy matches upstream now", () => {
    expect(fileState({ base: "a", head: "a", local: "a" })).toBe("same");
    expect(fileState({ base: "a", head: "b", local: "b" })).toBe("same");
    expect(fileState({ base: "a" })).toBe("same");
  });

  it("names what only this project did", () => {
    expect(fileState({ local: "x" })).toBe("added-here");
    expect(fileState({ base: "a", head: "a", local: "x" })).toBe(
      "changed-here"
    );
    expect(fileState({ base: "a", head: "a" })).toBe("deleted-here");
  });

  it("names what only upstream did", () => {
    expect(fileState({ head: "b" })).toBe("new-upstream");
    expect(fileState({ base: "a", head: "b", local: "a" })).toBe(
      "changed-upstream"
    );
    expect(fileState({ base: "a", local: "a" })).toBe("removed-upstream");
  });

  it("is changed-both when the two sides ended up different", () => {
    expect(fileState({ base: "a", head: "b", local: "c" })).toBe(
      "changed-both"
    );
    expect(fileState({ head: "b", local: "c" })).toBe("changed-both");
    expect(fileState({ base: "a", head: "b" })).toBe("changed-both");
    expect(fileState({ base: "a", local: "c" })).toBe("changed-both");
  });
});

describe("blobId", () => {
  it("matches git's id for the same bytes", () => {
    expect(blobId(Buffer.from("hello\n"))).toBe(
      "ce013625030ba8dba906f756967f9e9ca394464a"
    );
  });
});

describe("parseTreeListing", () => {
  it("maps each blob path to its id and skips other lines", () => {
    expect(
      parseTreeListing(
        "100644 blob aaa\tskills/a/SKILL.md\n160000 commit bbb\tvendor\n100755 blob ccc\tscripts/with space.mts\n"
      )
    ).toEqual({ "skills/a/SKILL.md": "aaa", "scripts/with space.mts": "ccc" });
  });
});

describe("compareTrees", () => {
  it("leaves out matching files, hidden paths and the fork's own records", () => {
    const entries = compareTrees({
      base: { "skills/a/SKILL.md": "1", ".gitignore": "1", "README.md": "1" },
      head: { "skills/a/SKILL.md": "2", ".gitignore": "2", "README.md": "1" },
      local: {
        "skills/a/SKILL.md": "1",
        "README.md": "1",
        "UPSTREAM.json": "9",
        "LOCAL.md": "9",
        "skills/vendor-stripe/SKILL.md": "7",
      },
    });

    expect(entries).toEqual([
      { path: "skills/a/SKILL.md", state: "changed-upstream" },
      { path: "skills/vendor-stripe/SKILL.md", state: "added-here" },
    ]);
  });
});

describe("unexplainedChanges", () => {
  const entries = [
    { path: "skills/vendor-stripe/SKILL.md", state: "added-here" as const },
    { path: "skills/nextjs/SKILL.md", state: "changed-here" as const },
    { path: "skills/seo/SKILL.md", state: "changed-upstream" as const },
  ];

  it("lists the local changes the log does not name", () => {
    expect(
      unexplainedChanges({
        entries,
        localLog: "- `skills/vendor-stripe/SKILL.md`: project only.",
      })
    ).toEqual(["skills/nextjs/SKILL.md"]);
  });

  it("takes a directory for its files, and no path inside a longer one", () => {
    const names = (localLog: string) =>
      unexplainedChanges({
        entries: [{ path: "skills/seo/SKILL.md", state: "changed-here" }],
        localLog,
      });

    expect(names("`skills/seo/`")).toEqual([]);
    expect(names("`skills/`")).toHaveLength(1);
    expect(names("`templates/skills/seo/SKILL.md`")).toHaveLength(1);
  });

  it("never asks the log to explain an upstream change", () => {
    expect(
      unexplainedChanges({
        entries,
        localLog:
          "`skills/vendor-stripe/SKILL.md` `.agents/skills/nextjs/SKILL.md`",
      })
    ).toEqual([]);
  });
});

describe("changedSinceLogged", () => {
  it("finds an edit made after logging, and a deletion undone", () => {
    const entries = [
      { path: "a.md", state: "changed-here" as const },
      { path: "b.md", state: "changed-here" as const },
      { path: "c.md", state: "deleted-here" as const },
    ];

    expect(
      changedSinceLogged({
        entries,
        local: { "a.md": "1", "b.md": "3" },
        logged: { "a.md": "1", "b.md": "2", "c.md": null },
      })
    ).toEqual(["b.md"]);
  });
});

describe("isInstalled", () => {
  it("expects docs only in a copy that carries them, and no root dot file", () => {
    const local = { "docs/intent.md": "1" };

    expect(isInstalled({ path: "docs/a.md", local })).toBe(true);
    expect(isInstalled({ path: "docs/a.md", local: {} })).toBe(false);
    expect(isInstalled({ path: ".nvmrc", local })).toBe(false);
    expect(isInstalled({ path: "skills/.gitignore", local: {} })).toBe(true);
  });
});

describe("formatStatus", () => {
  it("groups by what to do and drops empty groups", () => {
    const text = formatStatus([
      { path: "skills/a/SKILL.md", state: "changed-upstream" },
      { path: "skills/b/SKILL.md", state: "added-here" },
    ]);

    expect(text).toContain("Only here.");
    expect(text).toContain("Only upstream.");
    expect(text).not.toContain("Changed in both");
    expect(text.indexOf("Only here.")).toBeLessThan(
      text.indexOf("Only upstream.")
    );
  });

  it("says so when nothing differs", () => {
    expect(formatStatus([])).toBe("The tree matches upstream.\n");
  });
});

describe("parseUpstreamRecord", () => {
  it("reads a well-formed record", () => {
    expect(
      parseUpstreamRecord(
        '{"source":"git@example.test:me/skills.git","ref":"abc","syncedAt":"2026-11-21"}'
      )
    ).toEqual({
      source: "git@example.test:me/skills.git",
      path: undefined,
      ref: "abc",
      syncedAt: "2026-11-21",
    });
  });

  it("is null for a record with no ref, and for text that is not JSON", () => {
    expect(parseUpstreamRecord('{"source":"x"}')).toBeNull();
    expect(parseUpstreamRecord("not json")).toBeNull();
  });
});
