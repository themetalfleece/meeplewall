// @vitest-environment jsdom

import { renderToString } from "react-dom/server";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawnTextsOf } from "@/test/drawn-texts";
import { FLAT_LINES } from "./GameBoxViewer.constants";
import { lineParts } from "./GameBoxViewer.data";
import styles from "./GameBoxViewer.module.css";
import { LineSizers } from "./LineSizers.component";

// jsdom's URL replaces Node's, so the path is joined rather than resolved from the module's URL.
const drawnTexts = drawnTextsOf({
  cssPath: join(import.meta.dirname, "GameBoxViewer.module.css"),
  styles,
});

function renderSizers(): HTMLElement[] {
  const rendered = document.createElement("div");
  rendered.innerHTML = renderToString(<LineSizers />);

  return [...rendered.querySelectorAll("span")];
}

describe("LineSizers", () => {
  it("lays out every line the box can show, in order and in the rows it shows in, drawn by the stylesheet", () => {
    const sizers = renderSizers();

    const drawn = sizers.map((sizer) =>
      [...sizer.classList]
        .map((className) => drawnTexts.get(className))
        .find((text) => text !== undefined)
    );
    expect(drawn).toEqual(FLAT_LINES.map((line) => lineParts(line).join("\n")));
    expect(FLAT_LINES).toHaveLength(8);
  });

  it("puts none of the lines in the page's text, nor any word at all, and hides each from assistive technology", () => {
    const sizers = renderSizers();

    expect(sizers).toHaveLength(FLAT_LINES.length);
    for (const sizer of sizers) {
      expect(sizer.textContent).toBe("");
      expect(sizer.className).toContain(styles.lineSizer);
      expect(sizer.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
