#!/usr/bin/env node
/**
 * Fails on what VS Code warns of in a stylesheet and Biome does not know, such
 * as a prefixed property without its standard one. It runs the editor's own
 * checker.
 *
 * Usage:
 *   node lint/check-styles.mts
 *   --root <dir> names the repository. Exits 1 when anything is found.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import languages from "vscode-css-languageservice";

/** What the editor warns of in a stylesheet, a line for each. */
export function findStyleProblems({
  file,
  css,
}: {
  file: string;
  css: string;
}): string[] {
  const service = languages.getCSSLanguageService();
  service.configure({
    validate: true,
    // CSS Modules has it, and the editor does not know it.
    lint: { validProperties: ["composes"] },
  });
  const document = languages.TextDocument.create(file, "css", 1, css);
  return service
    .doValidation(document, service.parseStylesheet(document))
    .map(({ range, message }) => `${file}:${range.start.line + 1} ${message}`);
}

function listStyles(root: string): string[] {
  const { status, stdout, stderr } = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "*.css"],
    { cwd: root, encoding: "utf8" }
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
  const findings = listStyles(values.root).flatMap((file) =>
    findStyleProblems({
      file,
      css: readFileSync(join(values.root, file), "utf8"),
    })
  );

  for (const finding of findings) {
    console.error(finding);
  }
  if (findings.length > 0) {
    process.exitCode = 1;
  }
}
