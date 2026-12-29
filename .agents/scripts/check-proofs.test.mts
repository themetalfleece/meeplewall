import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  citationsOf,
  collectCitations,
  listTestFiles,
  securityModelCitations,
  specCitations,
  staleCitations,
  titleMatches,
  titlesOf,
} from "./check-proofs.mts";

describe("specCitations", () => {
  it("ties each title in a Proved by row to the test file before it, and reads no other section", () => {
    const content = [
      "## Behaviour",
      '1. When "quoted" in prose, nothing is read.',
      "## Proved by",
      "",
      '| 1 | `a/one.test.ts`: "first", "second"; `b/two.spec.ts`: "third" (`helper.ts`) |',
      "## Rules",
      '| `c/three.test.ts`: "outside" |',
    ].join("\n");

    expect(
      specCitations({ content, file: "docs/specs/area.md" }).map(
        ({ title, file, source }) => ({ title, file, source })
      )
    ).toEqual([
      { title: "first", file: "a/one.test.ts", source: "docs/specs/area.md:5" },
      {
        title: "second",
        file: "a/one.test.ts",
        source: "docs/specs/area.md:5",
      },
      { title: "third", file: "b/two.spec.ts", source: "docs/specs/area.md:5" },
    ]);
  });
});

describe("securityModelCitations", () => {
  it("ties a title to the test file after it, up to the end of the sentence", () => {
    const content =
      'Locked; proved by "refuses the rest" in `signUp.integration.test.ts`. Later "not a title" in `other.test.ts`.';

    expect(
      securityModelCitations({ content, file: "SECURITY_MODEL.md" }).map(
        ({ title, file }) => ({ title, file })
      )
    ).toEqual([
      { title: "refuses the rest", file: "signUp.integration.test.ts" },
    ]);
  });

  it("reads a clause that opens with a file as a spec row, past its semicolons", () => {
    const content =
      'Proved by `a/one.spec.ts`: "first"; `b/two.test.ts`: "second"; `c/three.test.ts`: "third". Then "prose".';

    expect(
      securityModelCitations({ content, file: "SECURITY_MODEL.md" }).map(
        ({ title, file }) => ({ title, file })
      )
    ).toEqual([
      { title: "first", file: "a/one.spec.ts" },
      { title: "second", file: "b/two.test.ts" },
      { title: "third", file: "c/three.test.ts" },
    ]);
  });

  it("reads past an abbreviation and a semicolon to the real sentence end", () => {
    const content =
      'Covered; proved by the cases, e.g. "first" in `a/one.test.ts`; and "second" in `b/two.test.ts`. Then "prose" in `c/three.test.ts`.';

    expect(
      securityModelCitations({ content, file: "SECURITY_MODEL.md" }).map(
        ({ title, file }) => ({ title, file })
      )
    ).toEqual([
      { title: "first", file: "a/one.test.ts" },
      { title: "second", file: "b/two.test.ts" },
    ]);
  });

  it("reads a proved in clause, file before title", () => {
    const content =
      'Refused; proved in `webConfig.test.ts` ("parseWebConfig in production") and `workerConfig.test.ts` ("parseWorkerConfig in production").';

    expect(
      securityModelCitations({ content, file: "SECURITY_MODEL.md" }).map(
        ({ title, file }) => ({ title, file })
      )
    ).toEqual([
      { title: "parseWebConfig in production", file: "webConfig.test.ts" },
      {
        title: "parseWorkerConfig in production",
        file: "workerConfig.test.ts",
      },
    ]);
  });

  it("keeps a title whose clause names no test file, tied to none", () => {
    const content = 'Checked; proved by "refuses it" in the same file. Next.';

    expect(
      securityModelCitations({ content, file: "SECURITY_MODEL.md" }).map(
        ({ title, file }) => ({ title, file })
      )
    ).toEqual([{ title: "refuses it", file: undefined }]);
  });
});

describe("citationsOf", () => {
  it("keeps a quoted string no test file is near, tied to none", () => {
    expect(
      citationsOf({ text: '| 1 | "alone" |', source: "x:1", order: "before" })
    ).toEqual([
      { source: "x:1", title: "alone", file: undefined, nearbyFiles: [] },
    ]);
  });
});

describe("titlesOf", () => {
  it("reads every quoting style and unescapes", () => {
    const source = [
      'describe("priceIssues", () => {',
      "  it('allows 80 and refuses 81', () => {});",
      '  it.each(["a", "b"])("refuses %s with 400", (value) => {});',
      "  test(`says \\`hi\\``, async () => {});",
      "});",
    ].join("\n");

    expect(titlesOf(source)).toEqual({
      describes: ["priceIssues"],
      tests: ["allows 80 and refuses 81", "refuses %s with 400", "says `hi`"],
    });
  });
});

describe("titlesOf, comments", () => {
  it("does not collect a commented-out test, and keeps // inside a string", () => {
    const source = [
      '// it("was removed", () => {});',
      '/* test("was removed too", () => {}); */',
      'it("links https://example.com/a // b", () => {});',
      "it(`says /* not a comment */`, () => {});",
    ].join("\n");

    expect(titlesOf(source)).toEqual({
      describes: [],
      tests: ["links https://example.com/a // b", "says /* not a comment */"],
    });
  });
});

describe("titlesOf, test calls only", () => {
  it("does not collect a string that is not a test or describe title", () => {
    const source = [
      // A template string of placeholders alone, as in a URL helper.
      `const url = new URL(\`$\{SITE_URL}$\{path}\`, base);`,
      'expect(value, "a message").toBe(1);',
      'signedInTest.describe("signed in", () => {',
      '  signedInTest("saves", async () => {});',
      '  describe.each([["GET", "/x"]])("$route", () => {});',
      '  await test.step("opens the sheet", async () => {});',
      "});",
    ].join("\n");

    expect(titlesOf(source)).toEqual({
      describes: ["signed in", "$route"],
      tests: ["saves"],
    });
  });
});

describe("titleMatches, all-parameter titles", () => {
  const titles = { describes: ["$route"], tests: ["answers 429"] };

  it("never lets an all-parameter title stand as the whole cited title", () => {
    expect(titleMatches({ cited: "anything at all", titles })).toBe(false);
    expect(
      titleMatches({
        cited: "anything",
        titles: { describes: [], tests: ["$value"] },
      })
    ).toBe(false);
  });

  it("allows an all-parameter title as a leading describe segment", () => {
    expect(titleMatches({ cited: "GET /x answers 429", titles })).toBe(true);
  });

  it("refuses a 40-word near miss in well under 100 ms", () => {
    const words = Array.from({ length: 40 }, (_unused, index) => `w${index}`);
    const started = performance.now();
    const matched = titleMatches({
      cited: `${words.join(" ")} answers 430`,
      titles: {
        describes: ["$route", "$method $path", "for a visitor"],
        tests: ["answers 429", "answers %s with 400"],
      },
    });

    expect(matched).toBe(false);
    expect(performance.now() - started).toBeLessThan(100);
  });
});

describe("titleMatches, a describe block as the proof", () => {
  const titles = {
    describes: ["parseWebConfig", "in production", "$route"],
    tests: ["refuses a missing secret"],
  };

  it("passes a cited title that is a whole describe title, after its leading describes", () => {
    expect(
      titleMatches({ cited: "parseWebConfig in production", titles })
    ).toBe(true);
    expect(titleMatches({ cited: "in production", titles })).toBe(true);
  });

  it("fails a renamed describe", () => {
    expect(titleMatches({ cited: "parseWebConfig in staging", titles })).toBe(
      false
    );
  });

  it("never lets an all-parameter describe stand as the whole proof", () => {
    expect(titleMatches({ cited: "anything", titles })).toBe(false);
  });
});

describe("titleMatches", () => {
  const titles = {
    describes: ["priceIssues", "on the price"],
    tests: [
      "allows 80 and refuses 81",
      "refuses %s with 400",
      "/$locale: saves",
    ],
  };

  it("matches a title alone and after its describe titles", () => {
    expect(titleMatches({ cited: "allows 80 and refuses 81", titles })).toBe(
      true
    );
    expect(
      titleMatches({
        cited: "priceIssues on the price allows 80 and refuses 81",
        titles,
      })
    ).toBe(true);
  });

  it("treats a parametrised title as a pattern, cited as written or filled in", () => {
    expect(titleMatches({ cited: "refuses %s with 400", titles })).toBe(true);
    expect(titleMatches({ cited: "refuses no title with 400", titles })).toBe(
      true
    );
    expect(titleMatches({ cited: "/en: saves", titles })).toBe(true);
  });

  it("refuses a retitled test", () => {
    expect(titleMatches({ cited: "allows 81 and refuses 82", titles })).toBe(
      false
    );
    expect(
      titleMatches({ cited: "anything", titles: { describes: [], tests: [] } })
    ).toBe(false);
  });
});

describe("staleCitations", () => {
  const titles: Record<string, string[]> = {
    "a/one.test.ts": ["first"],
    "b/two.test.ts": ["second"],
  };
  const resolve = (file: string) => (file in titles ? [file] : []);
  const titlesIn = (path: string) => ({
    describes: [],
    tests: titles[path] ?? [],
  });

  it("passes a title found in its file or in another file of the same row", () => {
    expect(
      staleCitations({
        citations: [
          {
            source: "s:1",
            title: "second",
            file: "a/one.test.ts",
            nearbyFiles: ["a/one.test.ts", "b/two.test.ts"],
          },
        ],
        resolve,
        titlesIn,
      })
    ).toEqual([]);
  });

  it("names a missing title and a missing file", () => {
    expect(
      staleCitations({
        citations: [
          {
            source: "s:1",
            title: "gone",
            file: "a/one.test.ts",
            nearbyFiles: ["a/one.test.ts"],
          },
          {
            source: "s:2",
            title: "first",
            file: "c/missing.test.ts",
            nearbyFiles: [],
          },
        ],
        resolve,
        titlesIn,
      })
    ).toEqual([
      's:1: no test titled "gone" in a/one.test.ts',
      's:2: c/missing.test.ts does not exist (cited for "first")',
    ]);
  });

  it("reports a quoted string tied to no test file", () => {
    expect(
      staleCitations({
        citations: [
          { source: "s:3", title: "visitor", file: undefined, nearbyFiles: [] },
        ],
        resolve,
        titlesIn,
      })
    ).toEqual(['s:3: "visitor" is tied to no test file']);
  });
});

describe("listTestFiles", () => {
  it("lists an untracked test file beside the tracked ones, and none git ignores", () => {
    const directory = mkdtempSync(join(tmpdir(), "check-proofs-"));

    try {
      const git = (...args: string[]) =>
        spawnSync("git", args, { cwd: directory, encoding: "utf8" });

      git("init", "--quiet");
      mkdirSync(join(directory, "src"));
      writeFileSync(join(directory, ".gitignore"), "ignored/\n");
      writeFileSync(join(directory, "src", "tracked.test.ts"), "");
      git("add", "src/tracked.test.ts");
      writeFileSync(join(directory, "src", "new.test.ts"), "");
      mkdirSync(join(directory, "ignored"));
      writeFileSync(join(directory, "ignored", "built.test.ts"), "");

      expect(listTestFiles(directory).sort()).toEqual([
        "src/new.test.ts",
        "src/tracked.test.ts",
      ]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("collectCitations", () => {
  it("reads every spec and the security model, and skips either when absent", () => {
    const root = mkdtempSync(join(tmpdir(), "check-proofs-"));

    try {
      expect(collectCitations(root)).toEqual([]);

      mkdirSync(join(root, "docs", "specs"), { recursive: true });
      writeFileSync(
        join(root, "docs", "specs", "area.md"),
        '## Proved by\n\n| 1 | `a/one.test.ts`: "first" |\n'
      );
      writeFileSync(
        join(root, "docs", "specs", "notes.txt"),
        '## Proved by\n`a/one.test.ts`: "ignored"\n'
      );
      writeFileSync(
        join(root, "SECURITY_MODEL.md"),
        'Proved by "second" in `b/two.test.ts`.\n'
      );

      expect(
        collectCitations(root).map(({ title, source }) => ({ title, source }))
      ).toEqual([
        { title: "first", source: "docs/specs/area.md:3" },
        { title: "second", source: "SECURITY_MODEL.md:1" },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
