import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIRECTORY = new URL(".", import.meta.url);

function read(name: string): string {
  return readFileSync(new URL(name, DIRECTORY), "utf8");
}

/** The class names a stylesheet defines a rule for, comments left out. */
function definedClasses(css: string): Set<string> {
  const uncommented = css.replaceAll(/\/\*[\s\S]*?\*\//g, "");
  return new Set(
    [...uncommented.matchAll(/\.([A-Za-z][\w-]*)/g)].flatMap((match) =>
      match[1] === undefined ? [] : [match[1]]
    )
  );
}

describe("CollectionViews.module.css", () => {
  // Vitest serves CSS modules as a proxy that answers any name, so a class with no rule passes
  // every component test while the build's class map has no entry for it.
  it("defines a rule for every class the views' components use", () => {
    const defined = definedClasses(read("CollectionViews.module.css"));
    const used = readdirSync(DIRECTORY)
      .filter((name) => name.endsWith(".component.tsx"))
      .flatMap((name) =>
        [...read(name).matchAll(/\bstyles\.(\w+)/g)].flatMap((match) =>
          match[1] === undefined ? [] : [match[1]]
        )
      );

    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((name) => !defined.has(name))).toEqual([]);
  });
});
