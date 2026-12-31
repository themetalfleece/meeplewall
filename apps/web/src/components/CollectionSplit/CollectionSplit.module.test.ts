import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("./CollectionSplit.module.css", import.meta.url),
  "utf8"
).replaceAll(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list holds `selector`. */
function declarationsOf({ selector }: { selector: string }): string {
  const declarations: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map((part) => part.trim());
    if (selectors.includes(selector)) {
      declarations.push(match[2] ?? "");
    }
  }

  return declarations.join("");
}

describe("CollectionSplit's styles", () => {
  it("takes a closing pane and its divider away at once, the split laid out for the collection alone, except a sheet still sliding out", () => {
    for (const selector of [
      ".pane[data-game-closing]:not([data-sheet-closing])",
      ".split:has(> .pane[data-game-closing]) > .divider",
    ]) {
      expect(declarationsOf({ selector })).toContain("display: none;");
    }
    expect(
      declarationsOf({
        selector: ".split:has(> .pane[data-open]:not([data-game-closing]))",
      })
    ).toContain("display: grid;");
    expect(
      declarationsOf({
        selector:
          ":global(body):has(.pane[data-open]:not([data-game-closing]))",
      })
    ).toContain("--ds-frame-max-inline-size: 1600px;");
  });

  it("dims what a pane holds while the next game loads, and never the pane or its first part, the sheet's bar, which cover what is behind them", () => {
    const dimmed = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((match) => /opacity: 0\.7;/.test(match[2] ?? ""))
      .flatMap((match) =>
        (match[1] ?? "").split(",").map((selector) => selector.trim())
      );

    expect(dimmed).toEqual([
      ".pane[data-game-navigating] > :not(:first-child)",
      ".collection [data-game-loading]",
    ]);
  });

  it("gives the open split room to hold the pane at the window's top, the pane and the divider as tall as the window, however short the collection", () => {
    expect(
      declarationsOf({
        selector: ".split:has(> .pane[data-open]:not([data-game-closing]))",
      })
    ).toContain("min-block-size: 100svh;");
    for (const selector of [".pane", ".divider"]) {
      expect(declarationsOf({ selector })).toMatch(
        /position: sticky;[\s\S]*inset-block-start: 0;[\s\S]*block-size: 100svh;/
      );
    }
  });

  it("keeps the sheet's background off what scrolls in it by a see-through top edge, so its corners are never black", () => {
    const declarations = declarationsOf({ selector: ".pane" });

    expect(declarations).toContain("background: var(--ds-page);");
    expect(declarations).toContain(
      "border-block-start: 1px solid transparent;"
    );
  });
});
