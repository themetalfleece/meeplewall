import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("./GameBoxViewer.module.css", import.meta.url),
  "utf8"
).replaceAll(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list holds `selector`. */
function declarationsOf(selector: string): string {
  const declarations: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map((part) => part.trim());
    if (selectors.includes(selector)) {
      declarations.push(match[2] ?? "");
    }
  }

  return declarations.join("");
}

/** The first block of rules for a window of 820 px or less, the row of icons'. */
function phoneRules(): string {
  const start = css.indexOf("@media (max-width: 820px)");
  return css.slice(start, css.indexOf("\n}\n", start));
}

describe("the box viewer's styles", () => {
  // The raised fill is 1.08:1 against the page, so the edge alone shows where a button is; the
  // theme's contrast test holds `--ds-control-edge` to 3:1 against every background.
  it("edges each turn button in the control edge, which shows against the page, and not a transparent border", () => {
    const turn = declarationsOf(".turn");

    expect(turn).toContain("border: 1px solid var(--ds-control-edge);");
    expect(turn).not.toContain("transparent");
  });

  it("lays the switch and the turn buttons out as one row of round buttons on a phone, 24 px or more a side and 44 px tall to a press", () => {
    const row = phoneRules();

    expect(row).toMatch(/\.controls \{[^}]*flex-wrap: nowrap;/);
    expect(row).toMatch(/\.turns \{[^}]*flex-wrap: nowrap;/);
    expect(row).toContain(
      "--turn-size: clamp(24px, (100cqi - 3 * var(--ds-space-1)) / 4, 44px);"
    );
    expect(row).toMatch(
      /\.switch::after,\s*\.turn::after \{[^}]*inset-block: min\(0px, \(var\(--turn-size\) - 44px\) \/ 2\);/
    );
    // The label stays in the page as the button's name.
    expect(row).toMatch(/\.switchLabel \{[^}]*clip-path: inset\(50%\);/);
    expect(row).not.toMatch(/\.switchLabel \{[^}]*display: none;/);
  });

  it("holds no room for a switch or a line under forced colours, where the box stays flat, so no white band shows under it", () => {
    expect(css).toMatch(
      /@media \(forced-colors: active\) \{\s*\.controls,\s*\.lineRoom \{\s*display: none;/
    );
  });
});
