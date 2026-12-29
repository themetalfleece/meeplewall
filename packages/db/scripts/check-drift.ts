/**
 * Fails when the schema changed without a migration: a schema edit without its
 * generated migration would deploy code the database cannot serve. Runs
 * drizzle-kit's generator and checks that it changed no file under the
 * migrations folder, so a migration written but not yet committed counts as
 * written. When it fails, the migration it wrote is the one to review and keep.
 *
 * drizzle-kit exits 0 even when it cannot load a schema file, having written
 * nothing, so the check also fails unless the generator said it compared the
 * schema: "No schema changes" or the path of the migration it wrote.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MIGRATIONS = "src/migrations";

const COMPARED_MARKERS = ["No schema changes", "Your SQL migration file"];

/** Every file under the migrations folder with a hash of its content. */
function migrationFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const entry of readdirSync(MIGRATIONS, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) {
      continue;
    }
    const file = path.join(entry.parentPath, entry.name);
    files.set(
      file,
      createHash("sha256").update(readFileSync(file)).digest("hex")
    );
  }

  return files;
}

/** The files added, removed or changed between two listings. */
function changedFiles({
  before,
  after,
}: {
  before: Map<string, string>;
  after: Map<string, string>;
}): string[] {
  const names = new Set([...before.keys(), ...after.keys()]);

  return [...names]
    .filter((name) => before.get(name) !== after.get(name))
    .sort();
}

const before = migrationFiles();
const result = spawnSync(
  "pnpm",
  ["exec", "drizzle-kit", "generate", "--name", "schema_drift"],
  { encoding: "utf8" }
);
const output = `${result.stdout}${result.stderr}`;
if (
  result.status !== 0 ||
  !COMPARED_MARKERS.some((marker) => output.includes(marker))
) {
  process.stderr.write(output);
  process.stderr.write(
    `\ndrizzle-kit generate did not compare the schema (exit ${result.status}).\n`
  );
  process.exit(1);
}

const drift = changedFiles({ before, after: migrationFiles() });
if (drift.length > 0) {
  process.stderr.write(
    `${drift.join("\n")}\nThe schema changed without a migration. Run pnpm --filter @meeplewall/db generate.\n`
  );
  process.exit(1);
}
