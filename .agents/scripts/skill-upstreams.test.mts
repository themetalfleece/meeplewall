import { describe, expect, it } from "vitest";
import {
  formatReports,
  type GitHubReader,
  lockEntries,
  reportUpstreams,
  upstreamState,
} from "./skill-upstreams.mts";

const ENTRY = {
  source: "owner/repo",
  sourcePath: "skills/a b/SKILL.md",
  sourceRef: "aaa",
};

/**
 * A reader that answers from a table keyed by the start of the API path. A
 * `null` entry is a 404, the string `"fail"` is a failed call, and a path with
 * no entry is a failed call too.
 */
function reader(answers: Record<string, unknown>): GitHubReader {
  return async ({ path }) => {
    const key = Object.keys(answers)
      .sort((left, right) => right.length - left.length)
      .find((prefix) => path.startsWith(prefix));

    if (key === undefined) return { state: "failed", reason: "no answer" };

    const body = answers[key];

    if (body === null) return { state: "missing" };
    if (body === "fail") return { state: "failed", reason: "rate limited" };

    return { state: "ok", body };
  };
}

const LIVE = {
  "repos/owner/repo": { archived: false },
  "repos/owner/repo/commits": [{ sha: "bbb" }],
  "repos/owner/repo/contents/": "abc123",
};

describe("upstreamState", () => {
  const facts = {
    archived: false,
    pathExists: true,
    latestPathCommit: "bbb",
    compareStatus: "ahead",
  };

  it("is current when the newest path commit is at or before the fork", () => {
    expect(upstreamState({ ...facts, compareStatus: "identical" })).toBe(
      "current"
    );
    expect(upstreamState({ ...facts, compareStatus: "behind" })).toBe(
      "current"
    );
  });

  it("is changed when the path has a commit the fork never saw", () => {
    expect(upstreamState(facts)).toBe("changed");
    expect(upstreamState({ ...facts, compareStatus: "diverged" })).toBe(
      "changed"
    );
  });

  it("puts an archived repository and a missing path ahead of drift", () => {
    expect(upstreamState({ ...facts, archived: true })).toBe("archived");
    expect(upstreamState({ ...facts, pathExists: false })).toBe("path-gone");
  });

  it("is unreadable when a call failed", () => {
    expect(upstreamState({ ...facts, archived: null })).toBe("unreadable");
    expect(upstreamState({ ...facts, compareStatus: null })).toBe("unreadable");
  });
});

describe("lockEntries", () => {
  it("keeps well-formed entries and skips the rest", () => {
    expect(
      lockEntries({ skills: { good: ENTRY, bad: { source: "owner/repo" } } })
    ).toEqual({ good: ENTRY });
    expect(lockEntries(null)).toEqual({});
  });
});

describe("reportUpstreams", () => {
  it("links the comparison for a changed upstream", async () => {
    const reports = await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: reader({
        ...LIVE,
        "repos/owner/repo/compare/aaa...bbb": "ahead",
      }),
    });

    expect(reports).toEqual([
      {
        skill: "nextjs",
        state: "changed",
        source: "owner/repo",
        sourcePath: "skills/a b/SKILL.md",
        compareUrl: "https://github.com/owner/repo/compare/aaa...bbb",
        historyUrl:
          "https://github.com/owner/repo/commits/bbb/skills/a b/SKILL.md",
      },
    ]);
  });

  it("encodes the path in the calls it makes", async () => {
    const paths: string[] = [];

    await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: (request) => {
        paths.push(request.path);
        return reader(LIVE)(request);
      },
    });

    expect(paths).toContain(
      "repos/owner/repo/commits?path=skills%2Fa%20b%2FSKILL.md&per_page=1"
    );
    expect(paths).toContain("repos/owner/repo/contents/skills/a%20b/SKILL.md");
  });

  it("reports a repository it cannot read without asking further", async () => {
    const paths: string[] = [];
    const reports = await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: async ({ path }) => {
        paths.push(path);
        return { state: "failed", reason: "no gh" };
      },
    });

    expect(reports[0].state).toBe("unreadable");
    expect(paths).toEqual(["repos/owner/repo"]);
  });

  it("reports a deleted source file", async () => {
    const reports = await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: reader({ ...LIVE, "repos/owner/repo/contents/": null }),
    });

    expect(reports[0].state).toBe("path-gone");
  });

  it("never reads a failed contents call as a deleted file", async () => {
    const reports = await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: reader({ ...LIVE, "repos/owner/repo/contents/": "fail" }),
    });

    expect(reports[0].state).toBe("unreadable");
  });

  it("is unreadable when the fork's ref is unknown upstream", async () => {
    const reports = await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: reader({ ...LIVE, "repos/owner/repo/compare/": null }),
    });

    expect(reports[0].state).toBe("unreadable");
  });

  it("is unreadable when the path has no commits to compare", async () => {
    const reports = await reportUpstreams({
      lock: { skills: { nextjs: ENTRY } },
      read: reader({ ...LIVE, "repos/owner/repo/commits": [] }),
    });

    expect(reports[0].state).toBe("unreadable");
  });

  it("keeps lock order and asks about no more than eight skills at once", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `skill-${index}`);
    let active = 0;
    let mostActive = 0;
    const reports = await reportUpstreams({
      lock: { skills: Object.fromEntries(names.map((name) => [name, ENTRY])) },
      read: async () => {
        active += 1;
        mostActive = Math.max(mostActive, active);
        await new Promise((resolve) => setTimeout(resolve, active % 3));
        active -= 1;
        return { state: "failed", reason: "no gh" };
      },
    });

    expect(reports.map((report) => report.skill)).toEqual(names);
    expect(mostActive).toBe(8);
  });
});

describe("formatReports", () => {
  it("aligns the skills and puts the link under a changed one", () => {
    expect(
      formatReports([
        { skill: "a", state: "current", source: "o/r", sourcePath: "x.md" },
        {
          skill: "longer",
          state: "changed",
          source: "o/r",
          sourcePath: "y.md",
          compareUrl: "https://example.test/compare",
        },
      ])
    ).toBe(
      "a       current     o/r:x.md\nlonger  changed     o/r:y.md\n  https://example.test/compare\n"
    );
  });

  it("says so when nothing is forked", () => {
    expect(formatReports([])).toBe("No forked skills in skill-lock.json.\n");
  });
});
