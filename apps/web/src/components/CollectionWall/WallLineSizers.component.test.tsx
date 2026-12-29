// @vitest-environment jsdom

import { renderToString } from "react-dom/server";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawnTextsOf } from "@/test/drawn-texts";
import { WALL_LINE_SIZERS } from "./CollectionWall.data";
import styles from "./CollectionWall.module.css";
import { WallLineSizers } from "./WallLineSizers.component";

// jsdom's URL replaces Node's, so the path is joined rather than resolved from the module's URL.
const drawnTexts = drawnTextsOf({
  cssPath: join(import.meta.dirname, "CollectionWall.module.css"),
  styles,
});

function renderSizers(): HTMLElement[] {
  const rendered = document.createElement("div");
  rendered.innerHTML = renderToString(<WallLineSizers />);

  return [...rendered.querySelectorAll("span")];
}

describe("WallLineSizers", () => {
  it("lays out every line a view that can still turn 3D may come to show, in order, drawn by the stylesheet", () => {
    const sizers = renderSizers();

    const drawn = sizers.map((sizer) =>
      [...sizer.classList]
        .map((className) => drawnTexts.get(className))
        .find((text) => text !== undefined)
    );
    expect(drawn).toEqual(WALL_LINE_SIZERS);
    expect(WALL_LINE_SIZERS).toHaveLength(4);
  });

  it("puts none of the lines in the page's text, nor any word at all, and hides each from assistive technology", () => {
    const sizers = renderSizers();

    expect(sizers).toHaveLength(WALL_LINE_SIZERS.length);
    for (const sizer of sizers) {
      expect(sizer.textContent).toBe("");
      expect(sizer.className).toContain(styles.lineSizer);
      expect(sizer.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
