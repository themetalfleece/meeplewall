#!/usr/bin/env node
/**
 * Audits production dependencies with `pnpm audit` and fails on a critical or
 * high advisory the head has and the base does not.
 *
 * With `--base <ref>`, the gate CI runs on every PR and merge group: the base
 * is `<ref>`, so it fails only on an advisory the change adds, or when a change
 * to the lockfile or workspace file could not be audited. A newly disclosed
 * advisory is on both sides, so it blocks nobody; accepting one goes through
 * `auditConfig.ignoreGhsas`. Without a dependency change the gate passes
 * without calling the advisory API.
 *
 * Without `--base`, the standing report for the scheduled run: the base is
 * empty, so it fails on any critical or high advisory.
 *
 * Both write the full report and `pnpm peers check` to the job summary. Unmet
 * peers never fail a run: they often sit inside third-party dependency trees
 * the project does not control.
 *
 * `pnpm audit` reads the lockfile, so this needs no install and imports nothing
 * outside Node.
 *
 * Usage:
 *   node scripts/security-audit.mts [--base <ref>]
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

/**
 * The levels the verdict covers, most severe first. Moderate and low reach
 * production dependencies often enough that the headline would read the same
 * on every run, and a line that never changes is a line nobody reads. They
 * stay visible in the report itself.
 */
export const VERDICT_LEVELS = ["critical", "high"];

/** The summary keeps this many report lines; the job log keeps the rest. */
export const SUMMARY_MAX_LINES = 200;

/** The files whose change can move the audit result. */
export const DEPENDENCY_FILES = ["pnpm-lock.yaml", "pnpm-workspace.yaml"];

/**
 * What the audit of `<ref>` reads, copied out of git. `package.json` carries
 * `packageManager`, so the base is audited with its own pnpm.
 */
const BASE_AUDIT_FILES = [...DEPENDENCY_FILES, "package.json", ".npmrc"];

/** One advisory the production audit reports. */
export type Advisory = {
  id: string;
  packageName: string;
  severity: string;
  title: string;
  url: string;
};

/** Every advisory the production audit reports, or why there is no report. */
export type ProductionAdvisories =
  | { status: "ran"; advisories: Advisory[] }
  | { status: "unavailable"; reason: string };

/**
 * Reads the output of `pnpm audit --prod --json` into its advisories.
 *
 * They come from the `advisories` map, which is the one part of the report that
 * honours `auditConfig.ignoreGhsas`; `metadata.vulnerabilities` counts the
 * ignored ones too. The exit status cannot answer either, because a registry
 * failure exits 1 exactly like a finding.
 */
export function parseProductionAdvisories(
  output: string
): ProductionAdvisories {
  let report: unknown;

  try {
    report = JSON.parse(output);
  } catch {
    return { status: "unavailable", reason: "pnpm audit printed no report" };
  }

  if (typeof report !== "object" || report === null) {
    return { status: "unavailable", reason: "pnpm audit printed no report" };
  }

  if ("error" in report) {
    const { error } = report as { error: { message?: string } | null };

    return {
      status: "unavailable",
      reason: error?.message ?? "pnpm audit failed",
    };
  }

  const isAdvisoryMap =
    "advisories" in report &&
    typeof report.advisories === "object" &&
    report.advisories !== null;

  if (!isAdvisoryMap) {
    return { status: "unavailable", reason: "the report has no advisories" };
  }

  const entries = Object.entries(
    (
      report as {
        advisories: Record<
          string,
          {
            severity: string;
            github_advisory_id?: string;
            module_name?: string;
            title?: string;
            url?: string;
          }
        >;
      }
    ).advisories
  );

  const advisories = entries.map(([key, advisory]) => ({
    id: advisory.github_advisory_id ?? key,
    packageName: advisory.module_name ?? "unknown",
    severity: advisory.severity,
    title: advisory.title ?? "",
    url: advisory.url ?? "",
  }));

  return { status: "ran", advisories };
}

/**
 * The critical and high advisories `head` has and `base` does not, matched by
 * advisory and package. One already in `base` at any severity is not new, so a
 * re-rated advisory blocks nobody either.
 */
export function introducedAdvisories({
  base,
  head,
}: {
  base: Advisory[];
  head: Advisory[];
}): Advisory[] {
  const baseKeys = new Set(
    base.map((advisory) => `${advisory.id} ${advisory.packageName}`)
  );

  return head.filter(
    (advisory) =>
      VERDICT_LEVELS.includes(advisory.severity) &&
      !baseKeys.has(`${advisory.id} ${advisory.packageName}`)
  );
}

/** The gate's outcome. */
export type GateResult =
  | { status: "unchanged" }
  | { status: "unavailable"; reason: string }
  | { status: "ran"; introduced: Advisory[] };

/** The gate's outcome from both audits. Either missing means unavailable. */
export function gateResult({
  base,
  head,
}: {
  base: ProductionAdvisories;
  head: ProductionAdvisories;
}): GateResult {
  if (head.status === "unavailable") {
    return { status: "unavailable", reason: `head: ${head.reason}` };
  }

  if (base.status === "unavailable") {
    return { status: "unavailable", reason: `base: ${base.reason}` };
  }

  return {
    status: "ran",
    introduced: introducedAdvisories({
      base: base.advisories,
      head: head.advisories,
    }),
  };
}

/** Whether the gate fails: an introduced advisory, or no audit at all. */
export function isGateFailing(result: GateResult): boolean {
  if (result.status === "unchanged") return false;
  if (result.status === "unavailable") return true;

  return result.introduced.length > 0;
}

/**
 * The headline, with one line per introduced advisory. A standing report has
 * no base, so it speaks of what reaches production rather than what a change
 * adds.
 */
export function formatGateVerdict({
  result,
  isStanding,
}: {
  result: GateResult;
  isStanding: boolean;
}): string {
  if (result.status === "unchanged") {
    return "No change to the lockfile or pnpm-workspace.yaml, so no dependency to audit.";
  }

  if (result.status === "unavailable") {
    return `Audit unavailable (${result.reason}). Nothing was checked, so rerun the job.`;
  }

  const clean = isStanding
    ? "No critical or high advisory reaches production dependencies."
    : "This change adds no critical or high advisory to production dependencies.";
  const found = isStanding
    ? "Critical or high advisories reach production dependencies."
    : "This change adds critical or high advisories to production dependencies.";

  if (result.introduced.length === 0) return clean;

  const lines = result.introduced.map(
    (advisory) =>
      `- **${advisory.severity}** ${advisory.packageName}: ${advisory.title} (${advisory.id}) ${advisory.url}`
  );

  return [
    `${found} Move to a fixed version, or, if the advisory does not apply, add it to \`auditConfig.ignoreGhsas\` in pnpm-workspace.yaml with the reason.`,
    "",
    ...lines,
  ].join("\n");
}

/** The markdown written to the job summary: verdict, then the head of the report. */
export function formatSummary({
  verdict,
  report,
  peersReport,
  maxLines = SUMMARY_MAX_LINES,
}: {
  verdict: string;
  report: string;
  peersReport?: string;
  maxLines?: number;
}): string {
  const lines = report.trimEnd().split("\n");
  const shown = lines.slice(0, maxLines).join("\n");
  const truncation =
    lines.length > maxLines ? "Truncated. Full report in the job log.\n" : "";

  const peersSection = peersReport
    ? `\n### pnpm peers check\n\n\`\`\`\n${peersReport}\n\`\`\`\n`
    : "";

  return `### pnpm audit\n\n${verdict}\n\n\`\`\`\n${shown}\n\`\`\`\n${truncation}${peersSection}`;
}

/**
 * Room for the lockfile `git show` prints and for the audit report. Node's
 * 1 MB default kills the child once either outgrows it.
 */
const MAX_BUFFER = 64 * 1024 * 1024;

function runAudit({ args, cwd }: { args: string[]; cwd?: string }) {
  // No --ignore-registry-errors: it turns an advisory API outage into exit 0
  // with no findings, which would read as a clean run. Entries in
  // auditConfig.ignoreGhsas (pnpm-workspace.yaml) are excluded from every run.
  return spawnSync("pnpm", ["audit", ...args], {
    encoding: "utf8",
    cwd,
    maxBuffer: MAX_BUFFER,
  });
}

function runGit(args: string[]) {
  return spawnSync("git", args, { encoding: "utf8", maxBuffer: MAX_BUFFER });
}

/** Whether the lockfile or workspace file differs between `base` and HEAD. */
function dependencyFilesChanged(base: string): boolean {
  const result = runGit([
    "diff",
    "--quiet",
    base,
    "HEAD",
    "--",
    ...DEPENDENCY_FILES,
  ]);

  if (result.status === 0) return false;
  if (result.status === 1) return true;

  throw new Error(`git diff against ${base} failed: ${result.stderr}`);
}

/** Copies what the audit reads at `base` into a fresh directory. */
function checkoutBaseAuditFiles(base: string): string {
  const directory = mkdtempSync(path.join(tmpdir(), "security-audit-base-"));

  for (const file of BASE_AUDIT_FILES) {
    const result = runGit(["show", `${base}:${file}`]);

    if (result.status !== 0 && file === ".npmrc") continue;

    if (result.status !== 0) {
      throw new Error(`git show ${base}:${file} failed: ${result.stderr}`);
    }

    writeFileSync(path.join(directory, file), result.stdout);
  }

  return directory;
}

/** The peers report, or `undefined` when it printed nothing. */
function peersCheck(): string | undefined {
  // Without `--lockfile-only` the checker prefers node_modules, which this job
  // never installs.
  const result = spawnSync("pnpm", ["peers", "check", "--lockfile-only"], {
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
  });
  const report = (result.stdout + result.stderr).trim();

  return report || undefined;
}

/** Writes the summary to the job summary, or the log outside Actions. */
function writeSummary(summary: string) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;

  if (summaryPath) appendFileSync(summaryPath, summary);
  else console.log(summary);
}

function fullReport(): string {
  const full = runAudit({ args: [] });

  return `${full.stdout}${full.stderr}`;
}

/**
 * The base to compare with, or none for a full report. The first push of a
 * branch names a base of zeros, which is no commit.
 */
export function auditedBase(base: string | undefined): string | undefined {
  return base && !/^0+$/.test(base) ? base : undefined;
}

function auditProduction(directory?: string): ProductionAdvisories {
  const result = runAudit({ args: ["--prod", "--json"], cwd: directory });

  return parseProductionAdvisories(result.stdout);
}

/** The base's advisories, or none for a standing report, which has no base. */
function auditBase(base: string | undefined): ProductionAdvisories {
  if (base === undefined) return { status: "ran", advisories: [] };

  return auditProduction(checkoutBaseAuditFiles(base));
}

function main() {
  const { values } = parseArgs({ options: { base: { type: "string" } } });
  const base = auditedBase(values.base);
  const isStanding = base === undefined;

  if (base !== undefined && !dependencyFilesChanged(base)) {
    const verdict = formatGateVerdict({
      result: { status: "unchanged" },
      isStanding,
    });

    writeSummary(`### pnpm audit\n\n${verdict}\n`);
    console.log(verdict);

    return;
  }

  const result = gateResult({ base: auditBase(base), head: auditProduction() });
  const verdict = formatGateVerdict({ result, isStanding });
  const report = fullReport();
  const peersReport = peersCheck();

  writeSummary(formatSummary({ verdict, report, peersReport }));

  console.log(verdict);
  console.log(report);
  if (peersReport) console.log(`\npnpm peers check:\n${peersReport}`);

  if (isGateFailing(result)) process.exitCode = 1;
}

if (import.meta.main) main();
