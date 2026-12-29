import { describe, expect, it } from "vitest";
import {
  type Advisory,
  auditedBase,
  formatGateVerdict,
  formatSummary,
  gateResult,
  introducedAdvisories,
  isGateFailing,
  parseProductionAdvisories,
} from "./security-audit.mts";

describe("auditedBase", () => {
  it("takes a commit, and neither an empty base nor a first push's zeros", () => {
    expect(auditedBase("HEAD^1")).toBe("HEAD^1");
    expect(auditedBase("")).toBeUndefined();
    expect(auditedBase("0".repeat(40))).toBeUndefined();
  });
});

describe("formatSummary", () => {
  it("leads with the verdict and fences the report", () => {
    const summary = formatSummary({ verdict: "Clean.", report: "a\nb\n" });

    expect(summary).toBe("### pnpm audit\n\nClean.\n\n```\na\nb\n```\n");
  });

  it("truncates a long report and says so", () => {
    const summary = formatSummary({
      verdict: "Clean.",
      report: "1\n2\n3\n4",
      maxLines: 2,
    });

    expect(summary).toContain("```\n1\n2\n```\n");
    expect(summary).not.toContain("3");
    expect(summary).toMatch(/Truncated\. Full report in the job log\.\n$/);
  });

  it("appends the peers report in its own fenced section", () => {
    const summary = formatSummary({
      verdict: "Clean.",
      report: "a",
      peersReport: "unmet peer react",
    });

    expect(summary).toMatch(
      /```\n\n### pnpm peers check\n\n```\nunmet peer react\n```\n$/
    );
  });

  it("does not claim truncation at exactly the limit", () => {
    const summary = formatSummary({
      verdict: "Clean.",
      report: "1\n2",
      maxLines: 2,
    });

    expect(summary).not.toContain("Truncated");
  });
});

function advisory(overrides: Partial<Advisory>): Advisory {
  return {
    id: "GHSA-aaaa-bbbb-cccc",
    packageName: "lodash",
    severity: "high",
    title: "Prototype pollution",
    url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
    ...overrides,
  };
}

describe("parseProductionAdvisories", () => {
  it("reads each advisory's GHSA, package and severity", () => {
    const output = JSON.stringify({
      advisories: {
        "1100": {
          github_advisory_id: "GHSA-aaaa-bbbb-cccc",
          module_name: "lodash",
          severity: "high",
          title: "Prototype pollution",
          url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
        },
      },
    });

    expect(parseProductionAdvisories(output)).toEqual({
      status: "ran",
      advisories: [advisory({})],
    });
  });

  it("reports a null error or advisory map as unavailable", () => {
    expect(parseProductionAdvisories('{"error":null}')).toEqual({
      status: "unavailable",
      reason: "pnpm audit failed",
    });
    expect(parseProductionAdvisories('{"advisories":null}')).toEqual({
      status: "unavailable",
      reason: "the report has no advisories",
    });
  });

  it("falls back to the map key when the GHSA is missing", () => {
    const output = JSON.stringify({
      advisories: { "1100": { severity: "low" } },
    });
    const parsed = parseProductionAdvisories(output);

    expect(parsed.status === "ran" && parsed.advisories[0]?.id).toBe("1100");
  });

  it("reports a registry failure as unavailable", () => {
    const output = JSON.stringify({ error: { message: "fetch failed" } });

    expect(parseProductionAdvisories(output)).toEqual({
      status: "unavailable",
      reason: "fetch failed",
    });
  });

  it("ignores the metadata counts, which include ignored advisories", () => {
    const output = JSON.stringify({
      advisories: {},
      metadata: { vulnerabilities: { critical: 1, high: 2 } },
    });

    expect(parseProductionAdvisories(output)).toEqual({
      status: "ran",
      advisories: [],
    });
  });

  it.each([
    ["output that is not JSON", "[ERROR] fetch failed"],
    ["a report without advisories", "{}"],
  ])("reports %s as unavailable, not clean", (_case, output) => {
    expect(parseProductionAdvisories(output).status).toBe("unavailable");
  });
});

describe("introducedAdvisories", () => {
  it("returns a critical or high advisory the base does not have", () => {
    const added = advisory({ id: "GHSA-new", severity: "critical" });

    expect(introducedAdvisories({ base: [], head: [added] })).toEqual([added]);
  });

  it("ignores one the base already has, so a new disclosure blocks nobody", () => {
    const standing = advisory({});

    expect(
      introducedAdvisories({ base: [standing], head: [standing] })
    ).toEqual([]);
  });

  it("ignores one the base has at a lower severity", () => {
    expect(
      introducedAdvisories({
        base: [advisory({ severity: "moderate" })],
        head: [advisory({ severity: "high" })],
      })
    ).toEqual([]);
  });

  it("counts the same advisory in a newly affected package", () => {
    const spread = advisory({ packageName: "lodash-es" });

    expect(
      introducedAdvisories({ base: [advisory({})], head: [spread] })
    ).toEqual([spread]);
  });

  it("ignores moderate and low advisories", () => {
    expect(
      introducedAdvisories({
        base: [],
        head: [
          advisory({ severity: "moderate" }),
          advisory({ severity: "low" }),
        ],
      })
    ).toEqual([]);
  });
});

describe("gateResult and isGateFailing", () => {
  const clean = { status: "ran" as const, advisories: [] };
  const unavailable = {
    status: "unavailable" as const,
    reason: "fetch failed",
  };

  it("fails on an introduced advisory", () => {
    const result = gateResult({
      base: clean,
      head: { status: "ran", advisories: [advisory({})] },
    });

    expect(isGateFailing(result)).toBe(true);
  });

  it("passes when nothing is introduced", () => {
    expect(isGateFailing(gateResult({ base: clean, head: clean }))).toBe(false);
  });

  it.each([
    ["head", { base: clean, head: unavailable }],
    ["base", { base: unavailable, head: clean }],
  ])("fails when the %s audit did not run", (side, audits) => {
    const result = gateResult(audits);

    expect(result).toEqual({
      status: "unavailable",
      reason: `${side}: fetch failed`,
    });
    expect(isGateFailing(result)).toBe(true);
  });

  it("passes without a dependency change", () => {
    expect(isGateFailing({ status: "unchanged" })).toBe(false);
  });
});

describe("formatGateVerdict", () => {
  const introduced = { status: "ran" as const, introduced: [advisory({})] };
  const clean = { status: "ran" as const, introduced: [] };

  it("lists each advisory a change adds", () => {
    const verdict = formatGateVerdict({
      result: introduced,
      isStanding: false,
    });

    expect(verdict).toMatch(/^This change adds critical or high advisories/);
    expect(verdict).toContain("auditConfig.ignoreGhsas");
    expect(verdict).toContain(
      "- **high** lodash: Prototype pollution (GHSA-aaaa-bbbb-cccc)"
    );
  });

  it("lists each standing advisory without blaming a change", () => {
    const verdict = formatGateVerdict({ result: introduced, isStanding: true });

    expect(verdict).toMatch(/^Critical or high advisories reach production/);
    expect(verdict).toContain("- **high** lodash");
  });

  it("reads clean in each mode's own words", () => {
    expect(formatGateVerdict({ result: clean, isStanding: false })).toBe(
      "This change adds no critical or high advisory to production dependencies."
    );
    expect(formatGateVerdict({ result: clean, isStanding: true })).toBe(
      "No critical or high advisory reaches production dependencies."
    );
  });

  it("never reads clean when the audit did not run", () => {
    expect(
      formatGateVerdict({
        result: { status: "unavailable", reason: "base: fetch failed" },
        isStanding: false,
      })
    ).toMatch(/^Audit unavailable \(base: fetch failed\)/);
  });
});
