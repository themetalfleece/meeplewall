// @vitest-environment jsdom

import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GamePageSkeleton } from "./GamePageSkeleton.component";
import styles from "./GameSection.module.css";

describe("GamePageSkeleton", () => {
  it("says without JavaScript that the game needs it, hiding the skeleton there", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GamePageSkeleton />);

    const [line, skeleton] = rendered.children;
    expect(line?.tagName).toBe("NOSCRIPT");
    expect(line?.innerHTML).toContain("Showing this game needs JavaScript.");
    expect(rendered.childElementCount).toBe(2);
    expect(skeleton?.classList.contains(styles.skeleton ?? "")).toBe(true);
    const css = readFileSync(
      join(import.meta.dirname, "GameSection.module.css"),
      "utf8"
    );
    expect(css).toMatch(
      /@media \(scripting: none\) \{\s*\.skeleton \{\s*display: none;/
    );
  });
});
