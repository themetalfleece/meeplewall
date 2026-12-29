#!/usr/bin/env node
/**
 * Fails when source files lie loose where folders named for a concern belong:
 *
 * - directly in an app's `src/lib/`, where every module goes in a folder;
 * - directly in the `src/` of an app or a package, past `MAX_LOOSE_MODULES`.
 *
 * Only modules count toward that limit: a test sits beside what it tests, and
 * a `.d.ts` file describes a build. In `lib/` nothing may lie loose. The rule and how to pick a folder are in the
 * component-structure skill, "Folders by concern".
 *
 * Usage:
 *   node lint/check-folders.mts
 *   --root <dir> names the repository. Exits 1 when anything is found.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

/** How many modules a workspace's `src/` may hold itself before they are sorted into folders. */
export const MAX_LOOSE_MODULES = 5;

const MODULE = /\.(?:ts|tsx|mts)$/;
const UNCOUNTED = /(?:\.test\.(?:ts|tsx|mts)|\.d\.ts)$/;
const LOOSE_IN_LIB = /^apps\/[^/]+\/src\/lib\/[^/]+$/;
const LOOSE_IN_SOURCE = /^((?:apps|packages)\/[^/]+\/src)\/[^/]+$/;

/** One line for each place with loose modules, naming them. */
export function findLooseModules(files: string[]): string[] {
  const findings: string[] = [];
  const looseBySource = new Map<string, string[]>();

  for (const file of files.toSorted()) {
    if (LOOSE_IN_LIB.test(file) && MODULE.test(file)) {
      findings.push(
        `${file} lies loose in lib. Move it into the folder of its concern.`
      );
      continue;
    }
    const source = LOOSE_IN_SOURCE.exec(file)?.[1];
    if (source === undefined || !MODULE.test(file) || UNCOUNTED.test(file)) {
      continue;
    }
    looseBySource.set(source, [...(looseBySource.get(source) ?? []), file]);
  }

  for (const [source, loose] of looseBySource) {
    if (loose.length > MAX_LOOSE_MODULES) {
      findings.push(
        `${source} holds ${loose.length} loose modules, over ${MAX_LOOSE_MODULES}. Sort them into folders by concern.`
      );
    }
  }

  return findings;
}

function listFiles(root: string): string[] {
  const { status, stdout, stderr } = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
  if (status !== 0) {
    throw new Error(`git ls-files failed: ${stderr}`);
  }

  // A file deleted and not yet staged is still listed.
  return stdout
    .split("\0")
    .filter((file) => file !== "" && existsSync(join(root, file)));
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { root: { type: "string", default: process.cwd() } },
  });
  const findings = findLooseModules(listFiles(values.root));

  for (const finding of findings) {
    console.error(finding);
  }
  if (findings.length > 0) {
    process.exitCode = 1;
  }
}
