import { describe, expect, it } from "vitest";
import { findLooseModules, MAX_LOOSE_MODULES } from "./check-folders.mts";

function modulesIn({ source, count }: { source: string; count: number }) {
  return Array.from(
    { length: count },
    (_, index) => `${source}/module-${index}.ts`
  );
}

describe("findLooseModules", () => {
  it("reports every file directly in an app's lib, its tests too", () => {
    const findings = findLooseModules([
      "apps/web/src/lib/sample.ts",
      "apps/web/src/lib/sample.test.ts",
      "apps/web/src/lib/samples/sample.ts",
    ]);

    expect(findings).toHaveLength(2);
    expect(findings[1]).toContain("apps/web/src/lib/sample.ts");
  });

  it("reports a source folder past the limit, and not one at it", () => {
    const atLimit = modulesIn({
      source: "packages/jobs/src",
      count: MAX_LOOSE_MODULES,
    });
    expect(findLooseModules(atLimit)).toEqual([]);

    const past = modulesIn({
      source: "apps/sync-worker/src",
      count: MAX_LOOSE_MODULES + 1,
    });
    expect(findLooseModules([...atLimit, ...past])).toEqual([
      expect.stringContaining("apps/sync-worker/src holds 6 loose modules"),
    ]);
  });

  it("counts no test, type declaration, other file or file in a folder", () => {
    expect(
      findLooseModules([
        ...modulesIn({ source: "packages/db/src", count: MAX_LOOSE_MODULES }),
        "packages/db/src/database.test.ts",
        "packages/db/src/css-modules.d.ts",
        "packages/db/src/notes.md",
        "packages/db/src/schema/games.ts",
        "packages/db/scripts/check-drift.ts",
      ])
    ).toEqual([]);
  });
});
