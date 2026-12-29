import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("./GameDetail.module.css", import.meta.url),
  "utf8"
).replaceAll(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the rule for `selector` alone. */
function declarationsOf(selector: string): string {
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((match[1] ?? "").trim() === selector) {
      return match[2] ?? "";
    }
  }

  return "";
}

describe("the game's styles", () => {
  it("hyphenates a title word too long for the line before breaking it anywhere", () => {
    const title = declarationsOf(".title");

    expect(title).toContain("hyphens: auto;");
    expect(title).toContain("overflow-wrap: break-word;");
  });

  it("puts the title beside the box in any phone sheet, alone there in a narrow one, the rest of the details under both", () => {
    expect(css).toMatch(
      /@media \(max-width: 820px\) \{\s*@container game-pane \(min-width: 0px\) \{\s*\.layout \{\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\);/
    );
    expect(css).toMatch(
      /@container game-pane \(max-width: 567\.98px\) \{\s*\.details \{\s*display: contents;/
    );
    expect(declarationsOf(".details > .title")).toContain("grid-area: 1 / 2;");
  });

  it("stands at least a window tall on its own page, as its skeleton does, so the footer stays out of sight as it streams in", () => {
    const skeleton = readFileSync(
      new URL("../GameSection/GameSection.module.css", import.meta.url),
      "utf8"
    );

    expect(declarationsOf(".layout")).toContain("min-block-size: 100svh;");
    expect(skeleton).toMatch(/\.skeleton \{[^}]*min-block-size: 100svh;/);
  });
});
